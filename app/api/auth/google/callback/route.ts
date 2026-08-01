import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { clearOAuthCookie, getOAuthCookieName, getOAuthState, setSessionCookie } from "@/lib/direct-auth";
import { encrypt } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type TokenResponse = { access_token?: string; refresh_token?: string };
type GoogleUser = { sub?: string; email?: string; name?: string };

function handleFor(user: Required<Pick<GoogleUser, "sub">> & GoogleUser) {
  const local = (user.email?.split("@")[0] ?? "host").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "host";
  const suffix = crypto.createHash("sha256").update(user.sub).digest("hex").slice(0, 8);
  return `${local.slice(0, 31)}-${suffix}`;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const stored = getOAuthState(request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${getOAuthCookieName()}=([^;]*)`))?.[1]);
  if (!code || !state || !stored) return NextResponse.redirect(new URL("/login?error=oauth-state", requestUrl.origin));
  const returnedState = Buffer.from(state);
  const expectedState = Buffer.from(stored.state);
  if (returnedState.length !== expectedState.length || !crypto.timingSafeEqual(returnedState, expectedState)) return NextResponse.redirect(new URL("/login?error=oauth-state", requestUrl.origin));

  const env = getEnv();
  const redirectUri = new URL("/api/auth/google/callback", requestUrl.origin).toString();
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: stored.verifier }),
    cache: "no-store",
  });
  const tokens = await tokenResponse.json() as TokenResponse;
  if (!tokenResponse.ok || !tokens.access_token) return NextResponse.redirect(new URL("/login?error=google-consent", requestUrl.origin));

  const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" });
  const user = await userResponse.json() as GoogleUser;
  if (!userResponse.ok || !user.sub) return NextResponse.redirect(new URL("/login?error=google-profile", requestUrl.origin));

  const admin = createAdminClient();
  let { data: profile, error } = await admin.from("profiles").select("id").eq("google_subject", user.sub).maybeSingle();
  if (error) return NextResponse.redirect(new URL("/login?error=profile", requestUrl.origin));
  if (!profile) {
    const insert = await admin.from("profiles").insert({ id: crypto.randomUUID(), google_subject: user.sub, handle: handleFor(user as Required<Pick<GoogleUser, "sub">> & GoogleUser), full_name: user.name ?? "" }).select("id").single();
    profile = insert.data;
    error = insert.error;
  }
  if (error || !profile) return NextResponse.redirect(new URL("/login?error=profile", requestUrl.origin));
  const { data: existingConnection, error: connectionReadError } = await admin.from("calendar_connections").select("id,status").eq("user_id", profile.id).maybeSingle();
  if (connectionReadError) return NextResponse.redirect(new URL("/login?error=calendar", requestUrl.origin));
  if (tokens.refresh_token) {
    const connection = await admin.from("calendar_connections").upsert({ user_id: profile.id, provider: "google", calendar_id: "primary", encrypted_refresh_token: encrypt(tokens.refresh_token), status: "connected" }, { onConflict: "user_id" });
    if (connection.error) return NextResponse.redirect(new URL("/login?error=calendar", requestUrl.origin));
  } else if (!existingConnection || existingConnection.status !== "connected") {
    return NextResponse.redirect(new URL("/login?error=calendar-consent", requestUrl.origin));
  }

  const response = NextResponse.redirect(new URL(stored.next, requestUrl.origin));
  clearOAuthCookie(response);
  setSessionCookie(response, profile.id);
  return response;
}
