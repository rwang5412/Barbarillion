import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import {
  MAX_DAILY_SCORE,
  MAX_INPUT_LENGTH,
  PROMPT_SECONDS,
  PROMPTS_PER_DAY,
  TIERS,
  type TierKey,
} from "@barbarillion/rules";
import type { Summary } from "../api";
import type { DayTheme } from "../days/types";
import { shareText } from "../share";
import { sound, tickSound } from "../sound";
import { useCountUp } from "../useCountUp";
import type { ActivePrompt, Game, RoundResult } from "../useGame";
import { Burst, climbMs, Ladder } from "./Ladder";

function tierName(key: TierKey | null): string {
  return TIERS.find((t) => t.key === key)?.name ?? "";
}

function percent(share: number): string {
  const pct = share * 100;
  return `${pct < 1 ? pct.toFixed(1) : Math.round(pct)}%`;
}

function Key({ children }: { children: string }) {
  return (
    <span className="kbd" aria-hidden="true">
      {children}
    </span>
  );
}

export function StartScreen({ game, theme }: { game: Game; theme: DayTheme }) {
  return (
    <section className="start">
      <h1 className="wordmark">Barbarillion</h1>
      <svg className="wave" viewBox="0 0 200 10" aria-hidden="true">
        <path
          d="M2 5q8-6 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <p className="dayline">
        {theme.day} <span aria-hidden="true">•</span> {theme.place}
      </p>
      <p className="blurb">
        {PROMPTS_PER_DAY} prompts. {PROMPT_SECONDS} seconds each.
        <br />
        Find answers deeper than the surface.
      </p>
      <button type="button" className="btn btn--start" onClick={game.start} disabled={game.busy} autoFocus>
        <svg viewBox="0 0 10 12" width="10" height="12" aria-hidden="true">
          <path d="M0 0l10 6-10 6z" fill="currentColor" />
        </svg>
        Start today&rsquo;s climb
        <Key>Enter</Key>
      </button>
    </section>
  );
}

/** Display only. The server's clock decides the deadline (rule 1). */
function useRemainingMs(deadlineAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [deadlineAt]);
  return Math.max(0, deadlineAt - now);
}

export function PromptScreen({ game, prompt }: { game: Game; prompt: ActivePrompt }) {
  const [text, setText] = useState("");
  const remaining = useRemainingMs(prompt.deadlineAt);
  const expired = remaining === 0;
  const seconds = Math.ceil(remaining / 1000);
  const { expire } = game;

  useEffect(() => {
    if (expired) expire();
  }, [expired, expire]);

  // Ticks through the last five seconds. The low-time styling says the same.
  useEffect(() => {
    const tick = tickSound(seconds);
    if (tick) sound.play(tick);
  }, [seconds]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (text.trim() && !expired) game.submit(text);
  }

  return (
    <section className={game.busy ? "panel panel--locking" : "panel"} aria-labelledby="prompt-text">
      <div className="panel__meta">
        <span>
          Prompt {prompt.position} / {prompt.total}
        </span>
        <span
          key={seconds <= 5 ? seconds : "calm"} // remounting restarts the beat each second
          role="timer"
          aria-label={`${seconds} seconds left`}
          className={seconds <= 5 ? "clock clock--low" : "clock"}
        >
          {seconds}s
        </span>
      </div>
      <div className={seconds <= 5 ? "bar bar--low" : "bar"} aria-hidden="true">
        <div className="bar__fill" style={{ transform: `scaleX(${Math.min(1, remaining / (PROMPT_SECONDS * 1000))})` }} />
      </div>
      <h2 id="prompt-text" className="prompt">
        {prompt.text}
      </h2>
      <form className="answer" onSubmit={onSubmit}>
        <input
          className="field"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_INPUT_LENGTH}
          aria-labelledby="prompt-text"
          placeholder="Type one answer"
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          disabled={game.busy || expired}
        />
        <button className="btn" disabled={game.busy || expired || !text.trim()}>
          Lock in
          <Key>Enter</Key>
        </button>
      </form>
    </section>
  );
}

export function ResultScreen({ game, result }: { game: Game; result: RoundResult }) {
  const last = result.position >= result.total;
  const headline = result.missed ? "Out of time" : result.correct ? tierName(result.tier) : "Not on the list";
  // The verdict waits for the ladder to finish lighting.
  const reveal = climbMs(result.tier);
  const points = useCountUp(result.points, 500, reveal + 240);
  const kind = result.missed ? "missed" : result.correct ? "correct" : "wrong";
  return (
    <section
      className={`panel panel--result panel--${kind}`}
      style={{ "--reveal": `${reveal}ms` } as CSSProperties}
      aria-labelledby="result-title"
    >
      <div className="panel__meta">
        <span>
          Prompt {result.position} / {result.total}
        </span>
      </div>
      <div className="result">
        <Ladder tier={result.tier} />
        <div className="result__text">
          <h2 id="result-title" className={`verdict tier tier--${result.tier ?? "miss"}`}>
            {headline}
            {result.tier === "barbarillion" && <Burst />}
          </h2>
          {result.correct && result.share !== null ? (
            <p className="detail">
              <strong>{result.canonical}</strong>
              <br />
              {percent(result.share)} of answers
            </p>
          ) : (
            <p className="detail">{result.missed ? "The clock ran out on this one." : "That one isn't an accepted answer."}</p>
          )}
        </div>
      </div>
      <p className="points" aria-label={`${result.points} points`}>
        <span aria-hidden="true">+{points}</span>
      </p>
      <button type="button" className="btn" onClick={game.next} disabled={game.busy} autoFocus>
        {last ? "See results" : "Next prompt"}
        <Key>Enter</Key>
      </button>
    </section>
  );
}

export function EndScreen({ game, summary }: { game: Game; summary: Summary }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const total = useCountUp(summary.total, 900, 250);

  async function share() {
    try {
      await navigator.clipboard.writeText(shareText(summary));
      setCopied("done");
      sound.play("copy");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section className="panel panel--wide" aria-labelledby="end-title">
      <h2 id="end-title" className="panel__meta">
        Today&rsquo;s climb
      </h2>
      <p className="total" aria-label={`${summary.total} out of ${MAX_DAILY_SCORE}`}>
        <span className="total__n" aria-hidden="true">
          {total}
        </span>
        <span aria-hidden="true"> / {MAX_DAILY_SCORE}</span>
      </p>
      <ol className="rows">
        {summary.results.map((row) => (
          <li key={row.position} className="row" style={{ "--i": row.position - 1 } as CSSProperties}>
            <span className="row__n">{row.position}</span>
            <span className="row__body">
              <span className="row__prompt">{row.prompt}</span>
              <span className="row__answer">
                {row.correct && row.share !== null ? `${row.canonical} · ${percent(row.share)}` : "No points"}
              </span>
            </span>
            <span className={`row__tier tier tier--${row.tier ?? "miss"}`}>{row.correct ? tierName(row.tier) : "Miss"}</span>
            <span className="row__pts">{row.points}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn" onClick={share} autoFocus>
        Share result
      </button>
      <p className="note" role="status">
        {copied === "done" && "Copied. No spoilers in it."}
        {copied === "failed" && "Couldn't copy. Your browser blocked the clipboard."}
        {copied === "idle" && "New prompts at midnight Pacific."}
      </p>
      {import.meta.env.DEV && (
        <button type="button" className="link" onClick={game.devReset}>
          Reset run (dev only)
        </button>
      )}
    </section>
  );
}

export function ErrorScreen({ game }: { game: Game }) {
  const unreachable = game.error === "unreachable";
  return (
    <section className="panel" role="alert">
      <h2 className="verdict">{unreachable ? "Can't reach the game" : "Today's prompts aren't ready"}</h2>
      <p className="detail">
        {unreachable
          ? "Check your connection and try again. Your run is saved on the server."
          : "Something is wrong on our side. Try again in a few minutes."}
      </p>
      <button type="button" className="btn" onClick={game.retry} autoFocus>
        Try again
      </button>
    </section>
  );
}
