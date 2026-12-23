import { useEffect, useRef, useState } from "react";
import { PixelIcon } from "./PixelIcon";
import { api, type BoardPeriod, type Leaderboard as Board } from "../api";

const REFRESH_MS = 30_000; // L6

function useLeaderboard(period: BoardPeriod): Board | "loading" | "unavailable" {
  const [board, setBoard] = useState<Board | "loading" | "unavailable">("loading");
  useEffect(() => {
    let alive = true;
    setBoard("loading");
    const load = () =>
      api.leaderboard(period).then(
        (next) => alive && setBoard(next),
        () => alive && setBoard((prev) => (prev === "loading" ? "unavailable" : prev)),
      );
    void load();
    const id = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [period]);
  return board;
}

function Rows({ rows }: { rows: Board["top"] }) {
  return (
    <ol className="board__rows">
      {rows.map((row) => (
        <li key={row.rank + row.displayName}>
          <span className="board__rank">{row.rank}.</span>
          <span className="board__name">{row.displayName}</span>
          <span className="board__pts">{row.points} pts</span>
        </li>
      ))}
    </ol>
  );
}

const PERIODS: { key: BoardPeriod; label: string }[] = [
  { key: "day", label: "Today" },
  { key: "all", label: "All time" },
];

/** The ranked boards: today's, and every ranked day added up. Nothing is shown that the server did not send. */
export function Leaderboard() {
  const [period, setPeriod] = useState<BoardPeriod>("day");
  const board = useLeaderboard(period);
  const dialog = useRef<HTMLDialogElement>(null);
  if (board === "unavailable") return null;

  const loaded = board !== "loading";
  const rows = loaded ? board.top : [];
  const players = loaded ? board.players : 0;
  // The daily board waits for enough players; the server sends no rows until then.
  const waiting = loaded && !board.open;
  const empty =
    period === "all"
      ? "No ranked runs yet."
      : waiting
        ? `Today's ranking opens at ${board.minPlayers} players. ${players} so far.`
        : "No ranked runs yet today.";
  return (
    <aside className="board" aria-labelledby="board-title" data-empty={loaded && rows.length === 0 ? "" : undefined}>
      <div className="board__title">
        <h2 id="board-title">Ranked</h2>
        <div className="board__tabs" role="tablist" aria-label="Ranking period">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" role="tab" aria-selected={p.key === period} onClick={() => setPeriod(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="board__body">
        {!loaded ? <p className="board__empty">Loading scores.</p> : rows.length === 0 ? <p className="board__empty">{empty}</p> : <Rows rows={rows.slice(0, 5)} />}
      </div>
      <button type="button" className="board__foot" disabled={rows.length === 0} onClick={() => dialog.current?.showModal()}>
        <PixelIcon name="players" />
        <span>
          {players} {players === 1 ? "player" : "players"} {period === "all" ? "ranked" : "today"}
        </span>
      </button>

      <dialog ref={dialog} className="sheet" aria-labelledby="board-full-title">
        <h2 id="board-full-title">{period === "all" ? "All-time top 100" : "Today\u2019s top 100"}</h2>
        <p className="sheet__lede">
          {period === "all" ? "Ranked by points across every day a player finished." : "Players who finished today, ranked by points."}
        </p>
        <Rows rows={rows} />
        <form method="dialog" className="sheet__actions">
          <button className="btn" autoFocus>
            Close
          </button>
        </form>
      </dialog>
    </aside>
  );
}
