import { sound } from "../sound";
import { useMuted } from "../useSound";
import type { Game } from "../useGame";
import { Calendar } from "./Calendar";
import { Hud } from "./Hud";
import { Settings } from "./Settings";

export function Header({ game }: { game: Game }) {
  const [muted, setMuted] = useMuted();

  function toggleSound() {
    setMuted(!muted);
    if (muted) sound.play("copy"); // turning sound on confirms itself
  }

  return (
    <header className="topbar">
      {/* Keeps the stats centred now that nothing sits on the left. */}
      <span aria-hidden="true" />

      <Hud game={game} />

      <nav className="topbar__right" aria-label="Home, calendar, sound and settings">
        {/* Not while a prompt's clock is running: leaving would cost that prompt. */}
        {(game.phase === "result" || game.phase === "end") && (
          <button type="button" className="chip chip--icon" aria-label="Home" title="Home" onClick={game.home}>
            <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter">
              <path d="M3 9.5L10 3.5l7 6M5 8.5V16h3.6v-4h2.8v4H15V8.5" />
            </svg>
          </button>
        )}
        <Calendar game={game} />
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
        <Settings />
      </nav>
    </header>
  );
}
