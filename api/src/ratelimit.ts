/**
 * Caps how many new player IDs one IP address can be given per hour. The
 * counters live in this instance's memory, so with two instances the true cap
 * is up to twice the configured number.
 */
export function newPlayerLimiter(perHour: number) {
  const WINDOW_MS = 60 * 60 * 1000;
  const counters = new Map<string, { count: number; resetAt: number }>();
  return (ip: string, now: Date): boolean => {
    const t = now.getTime();
    if (counters.size > 50_000) {
      for (const [key, c] of counters) if (c.resetAt <= t) counters.delete(key);
    }
    const c = counters.get(ip);
    if (!c || c.resetAt <= t) {
      counters.set(ip, { count: 1, resetAt: t + WINDOW_MS });
      return true;
    }
    if (c.count >= perHour) return false;
    c.count += 1;
    return true;
  };
}

/**
 * The caller's address from X-Forwarded-For.
 *
 * Each proxy appends the address it received the request from, so only the
 * last `trustedHops` entries were written by proxies we run behind; anything
 * further left came from the caller and can be forged. The caller is
 * therefore the entry `trustedHops` from the right. With no usable header,
 * or with trustedHops 0 (no proxy), the socket address is used.
 */
export function clientIpFrom(forwardedFor: string | undefined, trustedHops: number, socketAddress: string | undefined): string {
  const fallback = socketAddress || "unknown";
  if (trustedHops < 1 || !forwardedFor) return fallback;
  const chain = forwardedFor.split(",").map((part) => part.trim()).filter(Boolean);
  // A chain shorter than the proxies in front of us did not come through
  // them all; its leftmost entry is the closest thing to a caller we have.
  return chain[Math.max(0, chain.length - trustedHops)] || fallback;
}
