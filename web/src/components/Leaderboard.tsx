import { useEffect, useRef, useState } from "react";
import { PixelIcon } from "./PixelIcon";
import { api, type Leaderboard as Board } from "../api";

const REFRESH_MS = 30_000; // L6

function useLeaderboard(): Board | "loading" | "unavailable" {
  const [board, setBoard] = useState<Board | "loading" | "unavailable">("loading");
  useEffect(() => {
    let alive = true;
    const load = () =>
      api.leaderboard().then(
        (next) => alive && setBoard(next),
        () => alive && setBoard((prev) => (prev === "loading" ? "unavailable" : prev)),
      );
    void load();
    const id = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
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

/** Today's ranked players. Nothing is shown that the server did not send. */
export function Leaderboard() {
  const board = useLeaderboard();
  const dialog = useRef<HTMLDialogElement>(null);
  if (board === "unavailable") return null;

  const rows = board === "loading" ? [] : board.top;
  const climbers = board === "loading" ? 0 : board.totals.reduce((sum, t) => sum + t.players, 0);
  return (
    <aside className="board" aria-labelledby="board-title" data-empty={board !== "loading" && rows.length === 0 ? "" : undefined}>
      <h2 id="board-title" className="board__title">
        Ranked <span aria-hidden="true">·</span> <em>Today</em>
      </h2>
      <div className="board__body">
        {board === "loading" ? (
          <p className="board__empty">Loading scores.</p>
        ) : rows.length === 0 ? (
          <p className="board__empty">No ranked runs yet today.</p>
        ) : (
          <Rows rows={rows.slice(0, 5)} />
        )}
      </div>
      <button type="button" className="board__foot" disabled={rows.length === 0} onClick={() => dialog.current?.showModal()}>
        <PixelIcon name="players" />
        <span>
          {climbers} {climbers === 1 ? "player" : "players"} today
        </span>
      </button>

      <dialog ref={dialog} className="sheet" aria-labelledby="board-full-title">
        <h2 id="board-full-title">Today&rsquo;s top 100</h2>
        <p className="sheet__lede">Named players who finished today, ranked by points.</p>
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
