import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createOAuthState, setOAuthCookie } from "@/lib/direct-auth";
import { getEnv } from "@/lib/env";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const next = requestUrl.searchParams.get("next")?.startsWith("/") ? requestUrl.searchParams.get("next")! : "/dashboard";
  const reconnect = requestUrl.searchParams.get("reconnect") === "1";
  const { state, verifier, token } = createOAuthState(next);
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const env = getEnv();
  const redirectUri = new URL("/api/auth/google/callback", requestUrl.origin).toString();
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned",
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: reconnect ? "consent" : "select_account",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const response = NextResponse.redirect(google);
  setOAuthCookie(response, token);
  return response;
}
