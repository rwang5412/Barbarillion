import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { AnswerBank } from "./AnswerBank";
import { ResetCountdown } from "./ResetCountdown";
import {
  MAX_DAILY_SCORE,
  MAX_INPUT_LENGTH,
  PROMPT_SECONDS,
  TIERS,
  type TierKey,
} from "@barbarillion/rules";
import type { Summary } from "../api";
import { settings } from "../settings";
import { shareText } from "../share";
import { sound, tickSound } from "../sound";
import { useCountUp } from "../useCountUp";
import type { ActivePrompt, Game, RoundResult } from "../useGame";
import { Burst, climbMs, Ladder } from "./Ladder";
import { Creature } from "./Creature";
import { useWorld } from "../world";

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
  const { expire, rejected, outOfTries } = game;
  const field = useRef<HTMLInputElement>(null);
  const { words } = useWorld();

  useEffect(() => {
    if (expired) expire();
  }, [expired, expire]);

  // The server turned the answer away: clear the field for another try.
  useEffect(() => {
    if (!rejected) return;
    setText("");
    sound.play("wrong");
    field.current?.focus();
  }, [rejected]);

  // Ticks through the last five seconds. The low-time styling says the same.
  useEffect(() => {
    const tick = tickSound(seconds);
    if (tick) sound.play(tick);
  }, [seconds]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (text.trim() && !expired && !outOfTries) game.submit(text);
  }

  const low = seconds <= 5;
  const left = Math.min(1, remaining / (PROMPT_SECONDS * 1000));
  return (
    <>
      <section className="panel panel--prompt" aria-labelledby="prompt-text">
        <p className="panel__label">
          Prompt {prompt.position} of {prompt.total}
        </p>
        <h2 id="prompt-text" className="prompt">
          {prompt.text}
        </h2>
        <p className="panel__hint">{words.rarer}</p>
      </section>

      <p className="notice" role="status" key={outOfTries ? "out" : rejected}>
        {outOfTries
          ? "No tries left on this one. The next prompt comes when the clock runs out."
          : rejected > 0 && "That's not one of today's answers. Try another."}
      </p>

      <form className={game.busy ? "dock dock--locking" : "dock"} onSubmit={onSubmit}>
        <div className={low ? "dial dial--low" : "dial"} role="timer" aria-label={`${seconds} seconds left`}>
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="27" className="dial__track" />
            <circle cx="32" cy="32" r="27" className="dial__left" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - left} />
          </svg>
          <span key={low ? seconds : "calm"} aria-hidden="true">
            {seconds}
          </span>
        </div>
        <div className="dock__field">
          <input
            ref={field}
            key={rejected}
            className={rejected ? "field field--rejected" : "field"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_INPUT_LENGTH}
            aria-labelledby="prompt-text"
            placeholder="Type one answer"
            name="answer"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            disabled={expired || outOfTries}
            readOnly={game.busy}
          />
          <div className={low ? "bar bar--low" : "bar"} aria-hidden="true">
            <div className="bar__fill" style={{ transform: `scaleX(${left})` }} />
          </div>
        </div>
        <button className="btn btn--go" disabled={game.busy || expired || outOfTries || !text.trim()}>
          {words.go}
        </button>
      </form>
    </>
  );
}

// The dive's one-line read on how common an answer was.
const FLAVOR: Record<TierKey, string> = {
  plankton: "everybody's first thought.",
  schooler: "a crowd favourite.",
  rare: "not many went there.",
  deepcut: "only the locals know it.",
  barbarillion: "almost nobody said it.",
};

// Wind streaks for a rare find: height on screen (%), delay and length.
const STREAKS = [
  [14, 0, 26], [27, 140, 18], [41, 60, 32], [58, 220, 22], [69, 30, 28], [83, 180, 16],
] as const;

export function ResultScreen({ game, result }: { game: Game; result: RoundResult }) {
  const last = result.position >= result.total;
  const headline = result.missed ? "Out of time" : result.correct ? tierName(result.tier) : "Not on the list";
  // The verdict waits for the ladder to finish lighting.
  const w = useWorld();
  const { words } = w;
  const dive = w.key === "dive";
  const reveal = dive ? 120 : climbMs(result.tier);
  const points = useCountUp(result.points, 500, reveal + 240);
  const kind = result.missed ? "missed" : result.correct ? "correct" : "wrong";
  return (
    <>
    {dive ? (
      <section className={`verdictcard verdictcard--${kind} tier tier--${result.tier ?? "miss"}`} aria-labelledby="result-title">
        {result.tier && <Creature tier={result.tier} />}
        <h2 id="result-title" className="verdictcard__tier">
          {headline}
        </h2>
        {result.correct && result.share !== null ? (
          <>
            <p className="verdictcard__answer">
              &ldquo;{result.canonical}&rdquo;
              {result.corrected && <span> · spelling fixed</span>}
            </p>
            <p className="verdictcard__score" aria-label={`${result.points} points`}>
              <strong aria-hidden="true">+{points} pts</strong>
              <i aria-hidden="true">·</i>
              <span aria-hidden="true">{Math.round(result.points * w.feetPerPoint)} ft deeper</span>
            </p>
            <p className="verdictcard__note">
              {percent(result.share)} of answers · {result.tier && FLAVOR[result.tier]}
            </p>
          </>
        ) : (
          <>
            <p className="verdictcard__score" aria-label="0 points">
              <strong aria-hidden="true">+0 pts</strong>
              <i aria-hidden="true">·</i>
              <span aria-hidden="true">holding depth</span>
            </p>
            <p className="verdictcard__note">{result.missed ? "The clock ran out on this one." : "No accepted answer this time."}</p>
          </>
        )}
      </section>
    ) : (
    <section
      className={`panel panel--result panel--${kind}`}
      style={{ "--reveal": `${reveal}ms` } as CSSProperties}
      aria-labelledby="result-title"
    >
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
              {result.corrected && <span className="detail__fixed"> · spelling fixed</span>}
              <br />
              {percent(result.share)} of answers
            </p>
          ) : (
            <p className="detail">{result.missed ? "The clock ran out on this one." : "No accepted answer this time."}</p>
          )}
        </div>
      </div>
      <p className="points" aria-label={`${result.points} points`}>
        <span aria-hidden="true">+{points}</span>
      </p>
    </section>
    )}
    {(result.tier === "deepcut" || result.tier === "barbarillion") && (
      <div className={`flash flash--${result.tier}`} style={{ "--reveal": `${reveal}ms` } as CSSProperties} aria-hidden="true">
        {STREAKS.map(([top, delay, length]) => (
          <i key={top} style={{ "--at": `${top}%`, "--delay": `${delay}ms`, "--length": `${length}vw` } as CSSProperties} />
        ))}
      </div>
    )}
    <div className="dock dock--next" style={{ "--reveal": `${reveal}ms` } as CSSProperties}>
      <button type="button" className="btn btn--go" onClick={game.next} disabled={game.busy} autoFocus>
        {last ? "See results" : words.keepGoing}
        <Key>Enter</Key>
      </button>
    </div>
    </>
  );
}

export function EndScreen({ game, summary }: { game: Game; summary: Summary }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const total = useCountUp(summary.total, 900, 250);
  const [open, setOpen] = useState<number | null>(null);
  const { words } = useWorld();

  async function share() {
    try {
      await navigator.clipboard.writeText(shareText(summary, settings.get("shareLink") ? window.location.origin : undefined));
      setCopied("done");
      sound.play("copy");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section className="panel panel--wide" aria-labelledby="end-title">
      <h2 id="end-title" className="panel__title">
        {words.endTitle}
      </h2>
      <p className="total" aria-label={`${summary.total} out of ${MAX_DAILY_SCORE}`}>
        <span className="total__n" aria-hidden="true">
          {total}
        </span>
        <span aria-hidden="true"> / {MAX_DAILY_SCORE}</span>
      </p>
      <p className="rows__hint">Open a prompt to see every answer.</p>
      <ol className="rows">
        {summary.results.map((row) => (
          <li key={row.position} className="rows__item" style={{ "--i": row.position - 1 } as CSSProperties}>
            <button
              type="button"
              className="row"
              aria-expanded={open === row.position}
              aria-controls={`bank-${row.position}`}
              onClick={() => setOpen(open === row.position ? null : row.position)}
            >
              <span className="row__n">{row.position}</span>
              <span className="row__body">
                <span className="row__prompt">{row.prompt}</span>
                <span className="row__answer">
                  {row.correct ? row.canonical : "No points"}
                </span>
              </span>
              <span className={`row__tier tier tier--${row.tier ?? "miss"}`}>{row.correct ? tierName(row.tier) : "Miss"}</span>
              <span className="row__pts">{row.points}</span>
              <svg className="row__turn" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
              </svg>
            </button>
            <div id={`bank-${row.position}`} hidden={open !== row.position}>
              {open === row.position && <AnswerBank position={row.position} date={game.archive ?? undefined} mine={row.canonical} />}
            </div>
          </li>
        ))}
      </ol>
      <div className="end__actions">
        <button type="button" className="btn" onClick={share} autoFocus>
          Share result
        </button>
        <button type="button" className="btn btn--quiet" onClick={game.home}>
          Home
        </button>
      </div>
      <p className="note" role="status">
        {copied === "done" && "Copied. No spoilers in it."}
        {copied === "failed" && "Couldn't copy. Your browser blocked the clipboard."}
        {copied === "idle" && (
          <>
            New prompts in <ResetCountdown /> (midnight Pacific).
          </>
        )}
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
