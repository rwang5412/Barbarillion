import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { TIERS } from "@barbarillion/rules";
import { totalFeet, useWorld } from "../world";
import { DiveScene } from "./DiveScene";
import { prefersReducedMotion } from "../useCountUp";
import type { Game } from "../useGame";
import { useGameSounds } from "../useSound";
import { Header } from "./Header";
import { Landing } from "./Landing";
import { useSetting } from "./Settings";
import { EndScreen, ErrorScreen, PromptScreen, ResultScreen } from "./screens";

/**
 * How long the camera travels before the first prompt is requested. The
 * server starts the 25 seconds the moment it serves a prompt (rule 1), so the
 * opening shot has to be nearly over before we ask, or it would eat the clock.
 */
const LAUNCH_MS = 1500;

const SCREEN = {
  initial: { opacity: 0, y: 28, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -18, scale: 0.98 },
};
const SPRING = { type: "spring", stiffness: 380, damping: 30 } as const;

/** What a screen reader hears when a result arrives (G11). */
function announcement(game: Game): string {
  const r = game.result;
  if (game.phase !== "result" || !r) return "";
  if (r.missed) return "Out of time. 0 points.";
  if (!r.correct) return "Not on the list. 0 points.";
  const tier = TIERS.find((t) => t.key === r.tier);
  return `Correct: ${r.canonical}. ${tier?.name ?? ""}. ${r.points} points.`;
}

export function GameShell({ game }: { game: Game }) {
  useGameSounds(game);
  const [launching, setLaunching] = useState(false);
  // The real Pacific date. While an earlier day is open, game.date is that day's, so keep the last one seen for today.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    if (game.archive === null && game.date) setToday(game.date);
  }, [game.archive, game.date]);
  const timer = useRef(0);
  const still = prefersReducedMotion();
  const w = useWorld();
  const [night] = useSetting("night");
  const { phase, start } = game;

  useEffect(() => {
    if (phase !== "start") setLaunching(false);
  }, [phase]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function launch() {
    if (launching) return;
    setLaunching(true);
    timer.current = window.setTimeout(start, still ? 0 : LAUNCH_MS);
  }

  const beforeRun = phase === "start" || phase === "loading" || (phase === "error" && !game.prompt && !game.summary);
  const playing = !beforeRun || launching;
  const progress = totalFeet(game.summary?.results ?? [...Object.values(game.history), { points: game.carried ?? 0 }], w) / w.maxFeet;

  let screen: { key: string; node: React.ReactNode } | null = null;
  if (phase === "prompt" && game.prompt) screen = { key: `p${game.prompt.promptId}`, node: <PromptScreen game={game} prompt={game.prompt} /> };
  else if (phase === "result" && game.result) screen = { key: `r${game.result.position}`, node: <ResultScreen game={game} result={game.result} /> };
  else if (phase === "end" && game.summary) screen = { key: "end", node: <EndScreen game={game} summary={game.summary} /> };
  else if (phase === "error") screen = { key: "error", node: <ErrorScreen game={game} /> };

  return (
    <MotionConfig reducedMotion="user">
      <div className="shell" data-view={playing ? "play" : "landing"} data-phase={phase} data-world={w.key} data-night={night ? "" : undefined}>
        <DiveScene playing={playing} progress={progress} asking={phase === "prompt" || launching} rounds={Object.keys(game.history).length + game.rejected} still={still} night={night} />
        <Header game={game} />
        <AnimatePresence initial={false}>
          {phase === "start" && !launching && (
            <motion.div
              key="landing"
              className="frame"
              exit={{ opacity: 0, scale: 1.06 }}
              transition={{ duration: 0.4, ease: "easeIn" }}
            >
              <Landing busy={game.busy} run={game.run} archive={game.archive} today={today} onLaunch={launch} words={w.words} />
            </motion.div>
          )}
        </AnimatePresence>
        <main className="playfield">
          <AnimatePresence mode="wait" initial={false}>
            {screen && (
              <motion.div key={screen.key} className="playfield__screen" {...SCREEN} transition={SPRING}>
                {screen.node}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
        <p className="sr-only" aria-live="assertive">
          {announcement(game)}
        </p>
      </div>
    </MotionConfig>
  );
}
