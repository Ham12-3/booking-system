import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function GoogleLogin({ reconnect = false, next = "/dashboard" }: { reconnect?: boolean; next?: string }) {
  const safeNext = next.startsWith("/") ? next : "/dashboard";
  return <Link className="google-connect" href={`/api/auth/google?next=${encodeURIComponent(safeNext)}${reconnect ? "&reconnect=1" : ""}`}>{reconnect ? "Reconnect Google Calendar" : "Continue with Google"} <ArrowRight size={16} /></Link>;
}
