import { redirect } from "next/navigation";
import { SiteNav } from "@/components/site-nav";
import { GoogleLogin } from "@/components/google-login";
import { getDirectUser } from "@/lib/direct-auth";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  "oauth-state": "The sign-in window expired. Start again to continue.",
  "google-consent": "Google could not complete sign-in. Try again.",
  "google-profile": "Google did not return an account profile.",
  "profile": "Tempo could not load your workspace profile.",
  "calendar": "Tempo could not save the calendar connection.",
  "calendar-consent": "Calendar access needs renewing. Reconnect once to restore booking availability.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const safeNext = next?.startsWith("/") ? next : "/dashboard";
  if (await getDirectUser()) redirect(safeNext);
  const reconnect = error === "calendar-consent";
  return <><SiteNav /><main className="connect-page"><section><p className="guest-kicker">Your Tempo workspace</p><h1>Make time<br />deliberate.</h1><p>Sign in with Google to return to your links and availability. Calendar permission is requested once and reused until Google asks you to reconnect.</p>{error && <p className="login-error" role="alert">{messages[error] || "Sign-in could not be completed."}</p>}<GoogleLogin reconnect={reconnect} next={safeNext} /><small>Your signed-in workspace stays available on this browser. Tempo only asks for calendar access again when the connection genuinely expires.</small></section><aside><p>Inside your workspace</p><ol><li><span>01</span>Edit booking links</li><li><span>02</span>Set recurring and one-off hours</li><li><span>03</span>Reschedule confirmed meetings</li></ol></aside></main></>;
}
