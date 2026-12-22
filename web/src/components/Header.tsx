import { sound } from "../sound";
import { PixelIcon } from "./PixelIcon";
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
            <PixelIcon name="home" />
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
          <PixelIcon name={muted ? "muted" : "sound"} />
        </button>
        <Settings />
      </nav>
    </header>
  );
}
