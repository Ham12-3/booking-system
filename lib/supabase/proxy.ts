import type { NextRequest } from "next/server";
import { refreshDirectSession } from "@/lib/direct-auth";

// Google OAuth sessions are verified by Tempo's server-only signed cookie.
// Supabase is used only as the database, so no Supabase session refresh is needed.
export async function updateSession(_request: NextRequest) {
  return refreshDirectSession(_request);
}
