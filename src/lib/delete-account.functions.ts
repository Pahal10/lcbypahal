import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const BAD_LOGIN = "Incorrect username or password.";
const TOO_MANY = "Too many attempts. Please wait 15 minutes and try again.";
const STALE_SIGN_IN = "For your security, please sign in again to confirm it's you.";
const EXPIRED = "Your sign-in session expired. Please try again.";

const passwordSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().trim().min(1).max(200),
  confirm: z.literal(true),
});

const tokenSchema = z.object({ accessToken: z.string().min(10).max(5000) });
const oauthDeleteSchema = tokenSchema.extend({ confirm: z.literal(true) });

async function clientKeys(username?: string): Promise<string[]> {
  const { getRequestHeader } = await import("@tanstack/react-start/server");
  const ip = getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for") ?? "unknown";
  return [`ip:${ip}`, ...(username ? [`user:${username.toLowerCase()}`] : [])];
}

/** Username + password accounts: verify the password server-side, then delete that account. */
export const deleteAccountWithPassword = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => passwordSchema.parse(input))
  .handler(async ({ data }) => {
    const { getAppSupabase } = await import("./app-supabase.server");
    const { deleteAccountData, safeEqual, isRateLimited, recordFailure, clearFailures, sleep } = await import(
      "./account-deletion.server"
    );
    const keys = await clientKeys(data.username);
    if (isRateLimited(keys)) throw new Error(TOO_MANY);

    const supabase = getAppSupabase();
    const { data: row, error } = await supabase
      .from("users")
      .select("id, username, password, auth_uid")
      .eq("username", data.username)
      .maybeSingle();
    if (error) {
      console.error("delete-account lookup failed", error.message);
      throw new Error("Something went wrong. Please try again.");
    }

    // Compare even when the user doesn't exist, so response time doesn't reveal which usernames are real.
    const stored = typeof row?.password === "string" && row.password.length > 0 ? (row.password as string) : "\u0000no-password";
    const ok = safeEqual(data.password, stored) && !!row && stored !== "\u0000no-password";
    if (!ok) {
      recordFailure(keys);
      await sleep(600);
      throw new Error(`${BAD_LOGIN} If you signed up with Google or Apple, use the buttons above instead.`);
    }

    clearFailures(keys);
    await deleteAccountData(supabase as any, {
      userId: row!.id as number,
      username: row!.username as string,
      authUid: (row!.auth_uid as string | null) ?? null,
    });
    return { ok: true as const };
  });

async function resolveFreshOAuthUser(accessToken: string) {
  const { getAppSupabase } = await import("./app-supabase.server");
  const { MAX_SIGN_IN_AGE_MS } = await import("./account-deletion.server");
  const supabase = getAppSupabase();

  const { data: authData, error } = await supabase.auth.getUser(accessToken);
  if (error || !authData.user) throw new Error(EXPIRED);
  const user = authData.user;

  const signedInAt = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : NaN;
  if (!Number.isFinite(signedInAt) || Date.now() - signedInAt > MAX_SIGN_IN_AGE_MS) throw new Error(STALE_SIGN_IN);

  const { data: row, error: rowError } = await supabase
    .from("users")
    .select("id, username")
    .eq("auth_uid", user.id)
    .maybeSingle();
  if (rowError) {
    console.error("delete-account oauth lookup failed", rowError.message);
    throw new Error("Something went wrong. Please try again.");
  }
  const provider = typeof user.app_metadata?.provider === "string" ? (user.app_metadata.provider as string) : null;
  return { supabase, user, row, provider };
}

/** Step 1 for Google/Apple accounts: confirm the fresh sign-in and say which account it would delete. */
export const lookupOAuthAccount = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const { row, provider } = await resolveFreshOAuthUser(data.accessToken);
    return { username: row ? (row.username as string) : null, provider };
  });

/** Step 2 for Google/Apple accounts: delete the account that the verified sign-in belongs to. */
export const deleteAccountWithOAuth = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => oauthDeleteSchema.parse(input))
  .handler(async ({ data }) => {
    const { deleteAccountData } = await import("./account-deletion.server");
    const { supabase, user, row } = await resolveFreshOAuthUser(data.accessToken);
    await deleteAccountData(supabase as any, {
      userId: row ? (row.id as number) : null,
      username: row ? (row.username as string) : null,
      authUid: user.id,
    });
    return { ok: true as const };
  });
