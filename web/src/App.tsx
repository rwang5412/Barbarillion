import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react";
import type { DayName } from "@barbarillion/rules";
import { ErrorScreen } from "./components/screens";
import type { DayProps } from "./days/types";
import { useGame } from "./useGame";

// One app, a component per day. Vite splits each day into its own file, so a
// player downloads only the day they are playing.
const days: Record<DayName, LazyExoticComponent<ComponentType<DayProps>>> = {
  monday: lazy(() => import("./days/Monday")),
  tuesday: lazy(() => import("./days/Tuesday")),
  wednesday: lazy(() => import("./days/Wednesday")),
  thursday: lazy(() => import("./days/Thursday")),
  friday: lazy(() => import("./days/Friday")),
  saturday: lazy(() => import("./days/Saturday")),
  sunday: lazy(() => import("./days/Sunday")),
};

export default function App() {
  const game = useGame(); // game.day comes from the server, in Pacific time

  // Until the server has said which day it is, there is no design to show.
  if (!game.day) {
    return (
      <div className="shell shell--plain">
        <main className="stage">
          {game.phase === "error" && <ErrorScreen game={game} />}
        </main>
      </div>
    );
  }

  const Day = days[game.day];
  return (
    <Suspense fallback={<div className="shell shell--plain" />}>
      <Day game={game} />
    </Suspense>
  );
}
