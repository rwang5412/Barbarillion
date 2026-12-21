import { useRef } from "react";
import { MAX_DAILY_SCORE, PROMPT_SECONDS, PROMPTS_PER_DAY, TIERS } from "@barbarillion/rules";
import { sound } from "../sound";
import { useMuted } from "../useSound";
import type { Game } from "../useGame";
import { Hud } from "./Hud";

function percent(share: number): string {
  return `${Number((share * 100).toFixed(1))}%`;
}

function tierRange(index: number): string {
  const tier = TIERS[index]!;
  const above = TIERS[index - 1];
  if (!above) return `${percent(tier.minShare)} or more`;
  if (tier.minShare === 0) return `Under ${percent(above.minShare)}`;
  return `${percent(tier.minShare)} to under ${percent(above.minShare)}`;
}

export function Header({ game }: { game: Game }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [muted, setMuted] = useMuted();

  function toggleSound() {
    setMuted(!muted);
    if (muted) sound.play("copy"); // turning sound on confirms itself
  }

  return (
    <header className="topbar">
      <button type="button" className="chip chip--icon" aria-label="How to play" onClick={() => dialog.current?.showModal()}>
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <path d="M4 6h12M4 10h12M4 14h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      <Hud game={game} />

      <button
        type="button"
        className="chip chip--icon"
        aria-label="Sound"
        aria-pressed={!muted}
        title={muted ? "Sound is off" : "Sound is on"}
        onClick={toggleSound}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8h2.8L10 5v10l-3.7-3H3.5z" fill="currentColor" />
          {muted ? <path d="M13 8l4 4M17 8l-4 4" /> : <path d="M13 7.5a3.5 3.5 0 010 5M15 5.5a6.5 6.5 0 010 9" />}
        </svg>
      </button>

      <dialog ref={dialog} className="sheet" aria-labelledby="how-title">
        <h2 id="how-title">How to play</h2>
        <p className="sheet__lede">
          {PROMPTS_PER_DAY} prompts a day, {PROMPT_SECONDS} seconds each. Every prompt has many right answers. Type
          one. The fewer players who would say it, the more it scores. A perfect day is {MAX_DAILY_SCORE}.
        </p>
        <table className="tiers">
          <thead>
            <tr>
              <th scope="col">Tier</th>
              <th scope="col">Share of answers</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {TIERS.map((tier, i) => (
              <tr key={tier.key}>
                <th scope="row">
                  <span className={`dot tier--${tier.key}`} aria-hidden="true" />
                  {tier.name}
                </th>
                <td>{tierRange(i)}</td>
                <td>{tier.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form method="dialog" className="sheet__actions">
          <button className="btn" autoFocus>
            Got it
          </button>
        </form>
      </dialog>
    </header>
  );
}
