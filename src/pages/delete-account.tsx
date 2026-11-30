import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, Mail, Trash2 } from "lucide-react";
import logoPng from "@/assets/logo.png";
import { LLink, useT } from "@/lib/i18n";
import { SocialAuthButtons } from "@/components/SocialAuthButtons";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import {
  deleteAccountWithOAuth,
  deleteAccountWithPassword,
  lookupOAuthAccount,
} from "@/lib/delete-account.functions";

const FLOW_KEY = "lc_delete_flow";
const SUPPORT_EMAIL = "pahal.bhatti11@gmail.com";

type View =
  | { kind: "form" }
  | { kind: "checking" }
  | { kind: "confirm-oauth"; accessToken: string; username: string | null; provider: string | null }
  | { kind: "done"; hadProfile: boolean };

/** Server validation errors arrive as raw JSON; show a plain message instead. */
function friendlyMessage(message: unknown, t: (s: string) => string): string {
  const m = typeof message === "string" ? message : "";
  if (!m || m.trim().startsWith("[") || m.trim().startsWith("{")) return t("Something went wrong. Please try again.");
  return t(m);
}

function setFlag(on: boolean) {
  try {
    if (on) sessionStorage.setItem(FLOW_KEY, "1");
    else sessionStorage.removeItem(FLOW_KEY);
  } catch {
    /* ignore */
  }
}
function hasFlag() {
  try {
    return sessionStorage.getItem(FLOW_KEY) === "1";
  } catch {
    return false;
  }
}

export function DeleteAccountPage() {
  const t = useT();
  const doLookup = useServerFn(lookupOAuthAccount);
  const doDeleteOAuth = useServerFn(deleteAccountWithOAuth);
  const doDeletePassword = useServerFn(deleteAccountWithPassword);

  const [view, setView] = useState<View>({ kind: "form" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [understand, setUnderstand] = useState(false);

  // Coming back from Google/Apple: only continue if the sign-in was started from THIS page.
  useEffect(() => {
    if (!hasFlag()) return;
    let cancelled = false;
    setView({ kind: "checking" });
    (async () => {
      try {
        const supabase = await getBrowserSupabase();
        const params = new URLSearchParams(window.location.search + window.location.hash.replace(/^#/, "&"));
        const oauthError = params.get("error_description");
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error(oauthError ?? "We couldn't complete the sign-in. Please try again.");
        const result = await doLookup({ data: { accessToken: token } });
        if (cancelled) return;
        window.history.replaceState(null, "", "/delete-account");
        setView({ kind: "confirm-oauth", accessToken: token, username: result.username, provider: result.provider });
      } catch (e: any) {
        if (cancelled) return;
        setFlag(false);
        setError(friendlyMessage(e?.message, t));
        setView({ kind: "form" });
        try {
          const supabase = await getBrowserSupabase();
          await supabase.auth.signOut();
        } catch {
          /* ignore */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await doDeletePassword({ data: { username, password, confirm: true } });
      setPassword("");
      setView({ kind: "done", hadProfile: true });
    } catch (err: any) {
      setError(friendlyMessage(err?.message, t));
    } finally {
      setBusy(false);
    }
  }

  async function onOAuthDelete() {
    if (view.kind !== "confirm-oauth") return;
    setError(null);
    setBusy(true);
    try {
      await doDeleteOAuth({ data: { accessToken: view.accessToken, confirm: true } });
      setFlag(false);
      try {
        const supabase = await getBrowserSupabase();
        await supabase.auth.signOut();
      } catch {
        /* ignore */
      }
      setView({ kind: "done", hadProfile: view.username !== null });
    } catch (err: any) {
      setError(friendlyMessage(err?.message, t));
    } finally {
      setBusy(false);
    }
  }

  async function cancelOAuth() {
    setFlag(false);
    setError(null);
    try {
      const supabase = await getBrowserSupabase();
      await supabase.auth.signOut();
    } catch {
      /* ignore */
    }
    setView({ kind: "form" });
  }

  const field =
    "w-full rounded-xl border border-cream/15 bg-cream/[0.06] px-4 py-3 text-cream placeholder-cream/40 outline-none transition focus:border-gold/60 focus:bg-cream/[0.09]";

  return (
    <div className="relative min-h-screen overflow-hidden bg-[color:var(--forest)] text-cream">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at top left, oklch(0.55 0.14 155 / 0.55), transparent 55%), radial-gradient(ellipse at bottom right, oklch(0.7 0.14 70 / 0.25), transparent 60%), linear-gradient(180deg, oklch(0.28 0.08 155), oklch(0.18 0.05 155))",
        }}
      />
      <div className="relative mx-auto max-w-xl px-6 py-12 sm:py-16">
        <a href="/" className="inline-flex items-center gap-3 text-cream/80 transition hover:text-cream">
          <img src={logoPng} alt="" className="h-9 w-9 rounded-xl" />
          <span className="inline-flex items-center gap-1.5 text-sm">
            <ArrowLeft className="h-4 w-4" /> {t("Back to Let's Connect")}
          </span>
        </a>

        {view.kind === "checking" && (
          <div className="mt-24 flex flex-col items-center gap-3 text-cream/80">
            <Loader2 className="h-7 w-7 animate-spin text-gold" />
            <p>{t("Confirming your sign-in…")}</p>
          </div>
        )}

        {view.kind === "done" && (
          <div className="mt-16 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-gold" />
            <h1 className="mt-5 font-display text-3xl sm:text-4xl">{t("Your account has been deleted")}</h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-cream/75">
              {view.hadProfile
                ? t("Your profile, progress, friends and everything linked to your username have been removed from Let's Connect. You can also delete the app from your phone.")
                : t("We found no Let's Connect profile on that sign-in, so we removed the sign-in record itself. Nothing else is stored about you.")}
            </p>
            <a href="/" className="mt-8 inline-flex rounded-full bg-gold px-6 py-3 text-sm font-semibold text-[color:var(--gold-foreground)] transition hover:brightness-105">
              {t("Back to the homepage")}
            </a>
          </div>
        )}

        {view.kind === "confirm-oauth" && (
          <div className="mt-12">
            <h1 className="font-display text-3xl sm:text-4xl">{t("Delete this account?")}</h1>
            <div className="mt-6 rounded-3xl border border-cream/10 bg-cream/[0.04] p-6 backdrop-blur-sm">
              {view.username ? (
                <p className="text-cream/85">
                  {t("You're signed in with")} {view.provider ? <span className="capitalize">{view.provider}</span> : t("your account")}.{" "}
                  {t("This will permanently delete the Let's Connect account")} <span className="font-semibold text-gold">{view.username}</span>.
                </p>
              ) : (
                <p className="text-cream/85">
                  {t("There's no Let's Connect profile on this sign-in. Continuing will just remove the sign-in record, so it isn't left behind.")}
                </p>
              )}
              <Warning t={t} />
              <label className="mt-5 flex items-start gap-3 text-sm text-cream/85">
                <input type="checkbox" checked={understand} onChange={(e) => setUnderstand(e.target.checked)} className="mt-1 h-4 w-4 accent-[#e6c35c]" />
                <span>{t("I understand this is permanent and can't be undone.")}</span>
              </label>
              {error && <ErrorBox>{error}</ErrorBox>}
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button type="button" onClick={onOAuthDelete} disabled={!understand || busy} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-red-500 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-red-400 disabled:opacity-50">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} {t("Permanently delete")}
                </button>
                <button type="button" onClick={cancelOAuth} disabled={busy} className="inline-flex flex-1 items-center justify-center rounded-full border border-cream/30 px-6 py-3.5 text-sm font-medium text-cream transition hover:bg-cream/10 disabled:opacity-50">
                  {t("Cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {view.kind === "form" && (
          <div className="mt-12">
            <h1 className="font-display text-3xl sm:text-4xl">{t("Delete your account")}</h1>
            <p className="mt-3 text-sm leading-relaxed text-cream/75">
              {t("Prove it's you, and we'll permanently delete your Let's Connect account and the data linked to it.")}
            </p>

            <div className="mt-6 rounded-3xl border border-cream/10 bg-cream/[0.04] p-6 text-sm text-cream/80 backdrop-blur-sm">
              <p className="font-medium text-cream">{t("What gets deleted")}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
                <li>{t("Your username, email and profile")}</li>
                <li>{t("Your progress, stages and settings")}</li>
                <li>{t("Friends you added, your notes and interaction history")}</li>
                <li>{t("Feedback, loneliness-test results, reward claims and verification records")}</li>
                <li>{t("Your Google or Apple sign-in record")}</li>
              </ul>
              <p className="mt-3 text-cream/65">
                {t("Deleting your account doesn't cancel or refund a paid plan by itself. If you paid, check our")}{" "}
                <LLink to="/refund" className="underline underline-offset-4 hover:text-cream">{t("Refund policy")}</LLink> {t("first.")}
              </p>
            </div>

            <div className="mt-8 rounded-3xl border border-cream/10 bg-cream/[0.04] p-6 backdrop-blur-sm">
              <p className="font-medium">{t("Signed up with Google or Apple?")}</p>
              <p className="mb-4 mt-1 text-sm text-cream/70">{t("Sign in again with the same account you use in the app.")}</p>
              <SocialAuthButtons redirectPath="/delete-account" onBeforeRedirect={() => setFlag(true)} />
            </div>

            <div className="my-6 flex items-center gap-4 text-xs uppercase tracking-[0.2em] text-cream/50" role="separator">
              <span className="h-px flex-1 bg-cream/15" /> {t("or")} <span className="h-px flex-1 bg-cream/15" />
            </div>

            <form onSubmit={onPasswordSubmit} className="space-y-4 rounded-3xl border border-cream/10 bg-cream/[0.04] p-6 backdrop-blur-sm">
              <p className="font-medium">{t("Username and password")}</p>
              <label className="block">
                <span className="mb-1.5 block text-xs uppercase tracking-widest text-cream/60">{t("Username")}</span>
                <input value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" autoCapitalize="none" spellCheck={false} className={field} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs uppercase tracking-widest text-cream/60">{t("Password")}</span>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" className={field} />
              </label>
              <label className="flex items-start gap-3 text-sm text-cream/85">
                <input type="checkbox" checked={understand} onChange={(e) => setUnderstand(e.target.checked)} className="mt-1 h-4 w-4 accent-[#e6c35c]" />
                <span>{t("I understand this is permanent and can't be undone.")}</span>
              </label>
              {error && <ErrorBox>{error}</ErrorBox>}
              <button type="submit" disabled={busy || !understand || !username.trim() || !password} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-500 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-red-400 disabled:opacity-50">
                {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {t("Deleting…")}</> : <><Trash2 className="h-4 w-4" /> {t("Delete my account")}</>}
              </button>
            </form>

            <div className="mt-8 flex items-start gap-3 rounded-2xl border border-gold/25 bg-gold/[0.06] p-5 text-sm text-cream/80">
              <Mail className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
              <p>
                {t("Can't sign in? Email")}{" "}
                <a href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20Let's%20Connect%20account`} className="font-medium text-gold underline underline-offset-4">{SUPPORT_EMAIL}</a>{" "}
                {t("from the email on your account with your username, and we'll delete it for you.")}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Warning({ t }: { t: (s: string) => string }) {
  return (
    <div className="mt-5 flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{t("Your progress, friends and notes will be erased immediately. This can't be undone.")}</p>
    </div>
  );
}

function ErrorBox({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="rounded-lg border border-red-400/40 bg-red-400/10 px-3 py-2 text-sm text-red-100">{children}</div>;
}
