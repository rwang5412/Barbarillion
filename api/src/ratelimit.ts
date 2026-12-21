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
