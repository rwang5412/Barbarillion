import type { DayName } from "@barbarillion/rules";
import type { Game } from "../useGame";

/** Every day receives the same game object and handles only the presentation. */
export interface DayProps {
  game: Game;
}

export interface DayTheme {
  day: DayName;
  /** The place named beside the day on the start screen. */
  place: string;
  /** CSS background for the sky behind the scene. */
  sky: string;
  /** Tint of the panel that game screens sit on. */
  panel: string;
  /** Highlight color: timer bar, points, focus rings. */
  accent: string;
  stars?: boolean;
}
