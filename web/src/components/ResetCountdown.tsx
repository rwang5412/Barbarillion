import { useEffect, useState } from "react";
import { addDays, playDate, startOfPlayDate } from "@barbarillion/rules";

/** Milliseconds until the next midnight Pacific, when the prompts change (rule 11). Display only. */
function msToReset(now: number): number {
  return startOfPlayDate(addDays(playDate(new Date(now)), 1)).getTime() - now;
}

function useMsToReset(): number {
  const [left, setLeft] = useState(() => msToReset(Date.now()));
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const ms = msToReset(Date.now());
      setLeft(ms);
      // Wake just after each whole second, so the digits change on the beat.
      timer = window.setTimeout(tick, (ms % 1000) + 20);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, []);
  return left;
}

const two = (n: number) => String(n).padStart(2, "0");

/**
 * "05:12:33" until the day's prompts change. With `reloadAtZero`, the page
 * loads the new day when the count runs out.
 */
export function ResetCountdown({ reloadAtZero = false }: { reloadAtZero?: boolean }) {
  const left = useMsToReset();
  const seconds = Math.max(0, Math.ceil(left / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);

  // Under a second past midnight the next day is already 24 hours away.
  const rolledOver = left > 24 * 3600 * 1000 - 1500;
  useEffect(() => {
    if (reloadAtZero && rolledOver) window.location.reload();
  }, [reloadAtZero, rolledOver]);

  return (
    <time
      className="countdown"
      role="timer"
      aria-label={`${h} hours ${m} minutes`}
      dateTime={`PT${h}H${m}M${seconds % 60}S`}
    >
      {two(h)}:{two(m)}:{two(seconds % 60)}
    </time>
  );
}
