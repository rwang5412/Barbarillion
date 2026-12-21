import { useEffect, useRef, useState } from "react";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Counts a displayed number up to `target`. Display only: the real value is
 * `target` from the first render, and a screen reader is given that, not the
 * numbers in between.
 */
export function useCountUp(target: number, ms = 600, delay = 0, initial = 0): number {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : initial));
  const shown = useRef(value);

  useEffect(() => {
    if (prefersReducedMotion() || shown.current === target) {
      shown.current = target;
      setValue(target);
      return;
    }
    const from = shown.current;
    const startAt = performance.now() + delay;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - startAt) / ms));
      const next = Math.round(from + (target - from) * (1 - (1 - t) ** 3));
      shown.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms, delay]);

  return value;
}
