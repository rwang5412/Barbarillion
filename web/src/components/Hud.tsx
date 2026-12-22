import type { Game } from "../useGame";
import { useCountUp } from "../useCountUp";
import { totalFeet, useWorld } from "../world";

/**
 * The strip under the header during a run: one pip per prompt, colored by the
 * tier it earned, and the score so far.
 *
 * After a reload the browser no longer knows how earlier prompts went, only
 * what they earned in total (`game.carried`). Those pips show as plain "done";
 * the score and depth carry on from that total, and are hidden rather than
 * shown wrong if the server could not report it.
 */
export function Hud({ game }: { game: Game }) {
  const active = game.phase === "prompt" ? game.prompt : game.phase === "result" ? game.result : null;
  const rounds = [...Object.values(game.history), { points: game.carried ?? 0 }];
  const points = rounds.reduce((sum, r) => sum + r.points, 0);
  const shown = useCountUp(points, 600, 450, points);
  const w = useWorld();
  const feet = Math.round(totalFeet(rounds, w));
  const shownFeet = useCountUp(feet, 900, 500, feet);
  if (!active) return <span />; // keeps the header's three columns

  const { position, total } = active;
  const pips = Array.from({ length: total }, (_, i) => {
    const n = i + 1;
    const round = game.history[n];
    if (round) return round.tier ?? "miss";
    if (n < position) return "done";
    return n === position ? "current" : "todo";
  });
  const scoreKnown = game.carried !== null || pips.every((p) => p !== "done");

  return (
    <div className="hud">
      <p className="stat" aria-hidden="true">
        <span>{w.words.stat}</span>
        <strong>{scoreKnown ? `${shownFeet} ft` : "–"}</strong>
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
