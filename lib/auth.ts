import { requireDirectUser } from "@/lib/direct-auth";

export async function requireUser(next?: string) {
  return requireDirectUser(next);
}
