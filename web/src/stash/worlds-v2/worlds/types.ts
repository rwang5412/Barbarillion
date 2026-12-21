import type { ComponentType } from "react";

export type WorldId = "beach" | "campus";
export type Pose = "idle" | "go";

/**
 * One look of the game. A world supplies art and words and nothing else: the
 * rules, the screens and the API calls are shared, so the two cannot drift.
 */
export interface World {
  id: WorldId;
  name: string;
  place: string;
  pitch: string;
  /** The primary button on the landing screen. */
  cta: string;
  /** For the distance meter: "Dived 32 ft", "Climbed 32 ft". */
  verb: string;
  Landing: ComponentType;
  Play: ComponentType;
  Hero: ComponentType<{ pose: Pose }>;
}
