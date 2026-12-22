import { useEffect, useState, type CSSProperties } from "react";
import { MAX_DAILY_SCORE } from "@barbarillion/rules";
import { api, type Leaderboard } from "../api";
import type { World } from "../world";

/** Fewer ranked players than this and a spread of depths says nothing yet. */
const MIN_PLAYERS = 10;
/** One band per 100 points: a thousand feet of water. */
const BAND_POINTS = 100;
const BANDS = Math.ceil(MAX_DAILY_SCORE / BAND_POINTS);

// Development only: `?demo-field` shows the spread with made-up counts, since
// the mock's board is empty. `import.meta.env.DEV` drops this from a build.
const DEMO: Leaderboard["totals"] | null =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has("demo-field")
    ? [640, 520, 470, 410, 380, 330, 300, 270, 240, 210, 180, 150, 120, 90, 60, 30].map((points, i) => ({ points, players: 1 + ((i * 7) % 5) }))
    : null;

/**
 * Where today's run sits among today's ranked players, as depth bands from the
 * surface down. It uses the leaderboard's own `totals`, so nothing is shown
 * that the server did not send, and it stays hidden until enough have played.
 */
export function Standing({ points, world }: { points: number; world: World }) {
  const [totals, setTotals] = useState<Leaderboard["totals"] | null>(DEMO);
  useEffect(() => {
    if (DEMO) return;
    let alive = true;
    api.leaderboard().then(
      (board) => alive && setTotals(board.totals),
      () => undefined, // the end screen is whole without it
    );
    return () => {
      alive = false;
    };
  }, []);

  const players = totals?.reduce((sum, t) => sum + t.players, 0) ?? 0;
  if (!totals || players < MIN_PLAYERS) return null;

  const band = (p: number) => Math.min(BANDS - 1, Math.floor(p / BAND_POINTS));
  const counts = Array.from({ length: BANDS }, () => 0);
  for (const t of totals) counts[band(t.points)]! += t.players;
  const most = Math.max(...counts);
  const mine = band(points);
  const below = totals.reduce((sum, t) => sum + (t.points < points ? t.players : 0), 0);
  const feet = (p: number) => (p * world.feetPerPoint).toLocaleString("en-US");

  return (
    <section className="standing" aria-labelledby="standing-title">
      <h3 id="standing-title" className="standing__title">
        Deeper than {below} of {players} ranked divers today
      </h3>
      <ol className="standing__bands">
        {counts.map((n, i) => (
          <li key={i} className="standing__band" data-mine={i === mine ? "" : undefined} aria-current={i === mine ? "true" : undefined}>
            <span className="standing__depth">
              {feet(i * BAND_POINTS)} ft{i === BANDS - 1 ? " +" : ""}
            </span>
            <span className="standing__bar" style={{ "--share": most ? n / most : 0 } as CSSProperties} />
            <span className="standing__n">
              {n}
              {i === mine && <em> · you</em>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
