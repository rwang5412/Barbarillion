import type { Game } from "../useGame";
import { useCountUp } from "../useCountUp";
import { totalFeet } from "../height";

/**
 * The strip under the header during a run: one pip per prompt, colored by the
 * tier it earned, and the score so far.
 *
 * After a reload the browser no longer knows how earlier prompts went (only
 * the server does, and it reports them in the summary). Those pips show as
 * plain "done" and the score is hidden rather than shown wrong.
 */
export function Hud({ game }: { game: Game }) {
  const active = game.phase === "prompt" ? game.prompt : game.phase === "result" ? game.result : null;
  const points = Object.values(game.history).reduce((sum, r) => sum + r.points, 0);
  const shown = useCountUp(points, 600, 450, points);
  if (!active) return <span />; // keeps the header's three columns

  const { position, total } = active;
  const pips = Array.from({ length: total }, (_, i) => {
    const n = i + 1;
    const round = game.history[n];
    if (round) return round.tier ?? "miss";
    if (n < position) return "done";
    return n === position ? "current" : "todo";
  });
  const scoreKnown = pips.every((p) => p !== "done");

  const feet = Math.round(totalFeet(Object.values(game.history)));
  return (
    <div className="hud">
      <p className="stat" aria-hidden="true">
        <span>Height</span>
        <strong>{scoreKnown ? `${feet} ft` : "–"}</strong>
      </p>
      <div className="hud__mid">
        <ol className="hud__pips" aria-hidden="true">
          {pips.map((state, i) => (
            <li key={i} className={`pip pip--${state}`} />
          ))}
        </ol>
        <p className="hud__label">
          Prompt {position} of {total}
        </p>
      </div>
      <p className="stat stat--score" aria-label={scoreKnown ? `Score so far: ${points}` : undefined}>
        <span aria-hidden="true">Score</span>
        <strong aria-hidden="true">{scoreKnown ? shown : "–"}</strong>
      </p>
    </div>
  );
}
