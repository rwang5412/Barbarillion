import { useRef, useState } from "react";
import { MAX_DAILY_SCORE } from "@barbarillion/rules";
import { api, type Calendar as CalendarData, type CalendarDay } from "../api";
import type { Game } from "../useGame";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/** "2026-12-22" as a short label. Dates are Pacific calendar days from the server; no clock is involved. */
export function dayLabel(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${MONTHS[month! - 1]!.slice(0, 3)} ${day}`;
}

const STATUS: Record<CalendarDay["run"], string> = {
  not_started: "not played",
  in_progress: "in progress",
  complete: "finished",
};

/**
 * The calendar chip and its sheet. Every day that has prompts, up to today,
 * can be opened and played; a day already played shows its score. Future
 * days are never offered: the server does not list them.
 */
export function Calendar({ game }: { game: Game }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<CalendarData | "loading" | "failed">("loading");
  const [month, setMonth] = useState(""); // "2026-12"
  const midRun = game.phase === "prompt" || game.phase === "result";

  function open() {
    setData("loading");
    dialog.current?.showModal();
    api.calendar().then(
      (next) => {
        setData(next);
        setMonth((game.archive ?? next.today).slice(0, 7));
      },
      () => setData("failed"),
    );
  }

  function pick(date: string, today: string) {
    dialog.current?.close();
    game.openDay(date === today ? null : date);
  }

  let body: React.ReactNode = <p className="sheet__lede">{data === "failed" ? "The calendar could not be loaded. Try again." : "Loading the calendar."}</p>;
  if (typeof data === "object" && month) {
    const byDate = new Map(data.days.map((d) => [d.date, d]));
    const months = [...new Set([...data.days.map((d) => d.date.slice(0, 7)), data.today.slice(0, 7)])].sort();
    const at = months.indexOf(month);
    const [year, monthNumber] = month.split("-").map(Number) as [number, number];
    const first = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
    const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const selected = game.archive ?? data.today;
    body = (
      <>
        <div className="cal__nav">
          <button type="button" className="cal__step" aria-label="Earlier month" disabled={at <= 0} onClick={() => setMonth(months[at - 1]!)}>
            ‹
          </button>
          <p className="cal__month" aria-live="polite">
            {MONTHS[monthNumber - 1]} {year}
          </p>
          <button type="button" className="cal__step" aria-label="Later month" disabled={at < 0 || at >= months.length - 1} onClick={() => setMonth(months[at + 1]!)}>
            ›
          </button>
        </div>
        <div className="cal__grid" role="grid" aria-label={`${MONTHS[monthNumber - 1]} ${year}`}>
          {WEEKDAYS.map((w, i) => (
            <span key={`w${i}`} className="cal__weekday" aria-hidden="true">
              {w}
            </span>
          ))}
          {Array.from({ length: first }, (_, i) => (
            <span key={`pad${i}`} />
          ))}
          {Array.from({ length }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, "0")}`;
            const day = byDate.get(date);
            if (!day) {
              return (
                <span key={date} className="cal__day cal__day--off">
                  {i + 1}
                </span>
              );
            }
            const score = day.run === "complete" ? `${day.points}` : day.run === "in_progress" ? "…" : "";
            return (
              <button
                key={date}
                type="button"
                className="cal__day"
                data-run={day.run}
                data-today={date === data.today || undefined}
                aria-current={date === selected ? "date" : undefined}
                aria-label={`${dayLabel(date)}${date === data.today ? ", today" : ""}, ${STATUS[day.run]}${day.run === "complete" ? `, ${day.points} of ${MAX_DAILY_SCORE} points` : ""}`}
                onClick={() => pick(date, data.today)}
              >
                <span>{i + 1}</span>
                <small aria-hidden="true">{score}</small>
              </button>
            );
          })}
        </div>
        <p className="cal__key">Pick any day to play it. Earlier days score the same way but are not ranked.</p>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className="chip chip--icon"
        aria-label={game.archive ? `Calendar, playing ${dayLabel(game.archive)}` : "Calendar"}
        title={midRun ? "Finish this prompt first" : "Play another day"}
        data-archive={game.archive ? "" : undefined}
        disabled={midRun}
        onClick={open}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4.500" width="14" height="12.500" rx="2" />
          <path d="M3 8.500h14M7 2.500v4M13 2.500v4" />
          <path d="M6.500 11.500h2M11.500 11.500h2M6.500 14.200h2" />
        </svg>
      </button>
      <dialog ref={dialog} className="sheet" aria-labelledby="cal-title">
        <h2 id="cal-title">Calendar</h2>
        {body}
        <form method="dialog" className="sheet__actions">
          {game.archive && typeof data === "object" && (
            <button type="button" className="btn btn--quiet" onClick={() => pick(data.today, data.today)}>
              Back to today
            </button>
          )}
          <button className="btn" autoFocus>
            Close
          </button>
        </form>
      </dialog>
    </>
  );
}
