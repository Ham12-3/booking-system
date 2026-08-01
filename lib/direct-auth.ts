import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/lib/env";

const SESSION_COOKIE = "tempo_session";
const OAUTH_COOKIE = "tempo_google_oauth";
const SESSION_MAX_AGE = 60 * 60 * 24 * 90;

type SessionPayload = { hostId: string; expiresAt: number };
type OAuthPayload = { state: string; verifier: string; next: string; expiresAt: number };

function signingKey() {
  return crypto.createHash("sha256").update(getEnv().TOKEN_ENCRYPTION_KEY).digest();
}

function sign(value: string) {
  return crypto.createHmac("sha256", signingKey()).update(value).digest("base64url");
}

function encode(payload: SessionPayload | OAuthPayload) {
  const value = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${value}.${sign(value)}`;
}

function decode<T extends { expiresAt: number }>(token: string | undefined): T | null {
  if (!token) return null;
  const [value, signature] = token.split(".");
  if (!value || !signature) return null;
  const expected = sign(value);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T;
    return payload.expiresAt > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

function cookieOptions(maxAge: number) {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge };
}

export function createOAuthState(next: string) {
  const state = crypto.randomBytes(32).toString("base64url");
  const verifier = crypto.randomBytes(48).toString("base64url");
  return { state, verifier, token: encode({ state, verifier, next, expiresAt: Date.now() + 10 * 60 * 1000 }) };
}

export function getOAuthState(token: string | undefined) {
  return decode<OAuthPayload>(token);
}

export function setOAuthCookie(response: NextResponse, token: string) {
  response.cookies.set(OAUTH_COOKIE, token, cookieOptions(10 * 60));
}

export function clearOAuthCookie(response: NextResponse) {
  response.cookies.set(OAUTH_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
}

export function getOAuthCookieName() {
  return OAUTH_COOKIE;
}

export function setSessionCookie(response: NextResponse, hostId: string) {
  response.cookies.set(SESSION_COOKIE, encode({ hostId, expiresAt: Date.now() + SESSION_MAX_AGE * 1000 }), cookieOptions(SESSION_MAX_AGE));
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
}

export async function getDirectUser() {
  const cookieStore = await cookies();
  return decode<SessionPayload>(cookieStore.get(SESSION_COOKIE)?.value)?.hostId ?? null;
}

export async function requireDirectUser(next = "/dashboard") {
  const hostId = await getDirectUser();
  if (!hostId) redirect(`/login?next=${encodeURIComponent(next.startsWith("/") ? next : "/dashboard")}`);
  return hostId;
}

export function refreshDirectSession(request: NextRequest) {
  const session = decode<SessionPayload>(request.cookies.get(SESSION_COOKIE)?.value);
  const response = NextResponse.next({ request });
  if (session) {
    setSessionCookie(response, session.hostId);
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}
