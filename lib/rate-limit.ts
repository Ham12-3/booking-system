type Entry = { count: number; resetAt: number };
const buckets = new Map<string, Entry>();

export function allowPublicBooking(identity: string, limit = 8, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const current = buckets.get(identity);
  if (!current || current.resetAt <= now) {
    buckets.set(identity, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}
