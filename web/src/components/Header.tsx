import { useRef } from "react";
import { MAX_DAILY_SCORE, PROMPT_SECONDS, PROMPTS_PER_DAY, TIERS } from "@barbarillion/rules";
import { sound } from "../sound";
import { useMuted } from "../useSound";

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

export function Header() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [muted, setMuted] = useMuted();

  function toggleSound() {
    setMuted(!muted);
    if (muted) sound.play("copy"); // turning sound on confirms itself
  }

  return (
    <header className="topbar">
      <button
        type="button"
        className="icon-btn icon-btn--solid"
        aria-label="How to play"
        onClick={() => dialog.current?.showModal()}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
          <path d="M2 3h12v2H2zM2 7h12v2H2zM2 11h12v2H2z" fill="currentColor" />
        </svg>
      </button>

      {/* Display and Feedback are shown in the mockups and not wired up yet. */}
      <div className="topbar__group">
        <button type="button" className="icon-btn" aria-label="Display (coming soon)" disabled>
          <svg viewBox="0 0 16 16" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M6 6h4v4H6zM7 1h2v3H7zM7 12h2v3H7zM1 7h3v2H1zM12 7h3v2h-3zM3 3h2v2H3zM11 3h2v2h-2zM3 11h2v2H3zM11 11h2v2h-2z" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className={muted ? "icon-btn icon-btn--off" : "icon-btn"}
          aria-label="Sound"
          aria-pressed={!muted}
          title={muted ? "Sound is off" : "Sound is on"}
          onClick={toggleSound}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M2 6h3v4H2zM5 5h2v6H5zM7 3h2v10H7z" fill="currentColor" />
            {muted ? (
              <path d="M11 6h1v1h-1zM12 7h1v2h-1zM13 6h1v1h-1zM11 9h1v1h-1zM13 9h1v1h-1z" fill="currentColor" />
            ) : (
              <path d="M11 6h1v4h-1zM13 4h1v8h-1z" fill="currentColor" />
            )}
          </svg>
        </button>
        <button type="button" className="icon-btn icon-btn--text" disabled>
          Feedback
        </button>
      </div>

      <dialog ref={dialog} className="sheet" aria-labelledby="how-title">
        <h2 id="how-title">How to play</h2>
        <p>
          {PROMPTS_PER_DAY} prompts a day, {PROMPT_SECONDS} seconds each. Every prompt has many right
          answers. Type one.
        </p>
        <p>The fewer players who would say it, the more it scores. A perfect day is {MAX_DAILY_SCORE}.</p>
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
                <th scope="row" className={`tier tier--${tier.key}`}>
                  {tier.name}
                </th>
                <td>{tierRange(i)}</td>
                <td>{tier.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form method="dialog">
          <button className="btn" autoFocus>
            Got it
          </button>
        </form>
      </dialog>
    </header>
  );
}
