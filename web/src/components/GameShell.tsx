import type { CSSProperties, ReactNode } from "react";
import { TIERS } from "@barbarillion/rules";
import type { DayTheme } from "../days/types";
import { Stars } from "../scenes/parts";
import type { Game } from "../useGame";
import { useGameSounds } from "../useSound";
import { Header } from "./Header";
import { Hud } from "./Hud";
import { EndScreen, ErrorScreen, PromptScreen, ResultScreen, StartScreen } from "./screens";

interface Props {
  game: Game;
  theme: DayTheme;
  scene: ReactNode;
}

/** What a screen reader hears when a result arrives (G11). */
function announcement(game: Game): string {
  const r = game.result;
  if (game.phase !== "result" || !r) return "";
  if (r.missed) return "Out of time. 0 points.";
  if (!r.correct) return "Not on the list. 0 points.";
  const tier = TIERS.find((t) => t.key === r.tier);
  return `Correct: ${r.canonical}. ${tier?.name ?? ""}. ${r.points} points.`;
}

/** The layout every day shares. A day supplies only its theme and its scene. */
export function GameShell({ game, theme, scene }: Props) {
  useGameSounds(game);
  // How far the camera has climbed: one step per prompt, one more at the end.
  const step =
    game.phase === "end"
      ? (game.summary?.results.length ?? 0) + 1
      : (game.prompt?.position ?? game.result?.position ?? 0);
  const vars = {
    "--step": step,
    "--sky": theme.sky,
    "--panel": theme.panel,
    "--accent": theme.accent,
  } as CSSProperties;

  return (
    <div className="shell" data-day={theme.day} style={vars}>
      <div className="backdrop">
        {theme.stars && <Stars />}
        {scene}
      </div>
      <Header />
      <Hud game={game} />
      <main className="stage">
        {game.phase === "start" && <StartScreen game={game} theme={theme} />}
        {game.phase === "prompt" && game.prompt && (
          <PromptScreen key={game.prompt.promptId} game={game} prompt={game.prompt} />
        )}
        {game.phase === "result" && game.result && <ResultScreen game={game} result={game.result} />}
        {game.phase === "end" && game.summary && <EndScreen game={game} summary={game.summary} />}
        {game.phase === "error" && <ErrorScreen game={game} />}
      </main>
      <p className="sr-only" aria-live="assertive">
        {announcement(game)}
      </p>
    </div>
  );
}
