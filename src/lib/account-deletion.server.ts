import { createHash, timingSafeEqual } from "node:crypto";

// Server-only helpers for the /delete-account page. Never import from client code.

/** Minimal shape of the Supabase client we use, so the logic can be tested with a fake. */
export interface DeletionClient {
  from(table: string): {
    delete(): { eq(column: string, value: string | number): PromiseLike<{ error: { message: string } | null }> };
  };
  auth: {
    admin: { deleteUser(id: string): PromiseLike<{ error: { message: string } | null }> };
  };
}

/**
 * Deletes everything we hold for one account. Order matters because of foreign keys
 * (friend_interactions -> friends -> users -> auth.users). Every step is idempotent and the
 * `users` row is removed late, so if anything fails the whole thing can simply be retried.
 */
export async function deleteAccountData(
  db: DeletionClient,
  target: { userId: string | number | null; username: string | null; authUid: string | null },
): Promise<void> {
  const fail = (step: string, message: string): never => {
    console.error(`account deletion failed at ${step}:`, message);
    throw new Error("We couldn't finish deleting your account. Please try again, or email us and we'll do it for you.");
  };

  if (target.username) {
    const u = target.username;
    const steps: Array<[string, string]> = [
      ["friend_interactions", "username"],
      ["friends", "username"],
      ["feedback", "username"],
      ["loneliness_results", "username"],
      ["reward_claims", "username"],
      ["verification_pairs", "user1"],
      ["verification_pairs", "user2"],
    ];
    for (const [table, column] of steps) {
      const { error } = await db.from(table).delete().eq(column, u);
      if (error) fail(`${table}.${column}`, error.message);
    }
    if (target.userId !== null) {
      const { error } = await db.from("users").delete().eq("id", target.userId);
      if (error) fail("users", error.message);
    }
  }

  if (target.authUid) {
    const { error } = await db.auth.admin.deleteUser(target.authUid);
    // "not found" means it is already gone, which is the outcome we want
    if (error && !/not found/i.test(error.message)) fail("auth.users", error.message);
  }
}

/** Constant-time string comparison (digests are hashed first so lengths always match). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Small in-memory failure limiter. Best effort per server instance; pair with a Cloudflare rate-limit rule. */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const failures = new Map<string, { count: number; resetAt: number }>();

export function isRateLimited(keys: string[]): boolean {
  const now = Date.now();
  return keys.some((k) => {
    const e = failures.get(k);
    return !!e && e.resetAt > now && e.count >= MAX_FAILURES;
  });
}

export function recordFailure(keys: string[]): void {
  const now = Date.now();
  if (failures.size > 5000) {
    for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  }
  for (const k of keys) {
    const e = failures.get(k);
    if (!e || e.resetAt <= now) failures.set(k, { count: 1, resetAt: now + WINDOW_MS });
    else e.count += 1;
  }
}

export function clearFailures(keys: string[]): void {
  for (const k of keys) failures.delete(k);
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The OAuth sign-in must be recent, so an old browser session can't be used to delete an account. */
export const MAX_SIGN_IN_AGE_MS = 10 * 60 * 1000;
