import type { CSSProperties } from "react";
import { WORLD_IDS, WORLDS, type World, type WorldId } from "../worlds";
import { art } from "../worlds/art";

export type View = "landing" | "play";

function Plate({ world, kind }: { world: World; kind: "landing" | "play" }) {
  const src = art(`${world.id}-${kind}`);
  const Vector = kind === "landing" ? world.Landing : world.Play;
  return <div className={`plate plate--${kind}`}>{src ? <img src={src} alt="" /> : <Vector />}</div>;
}

function Hero({ world }: { world: World }) {
  const go = art(`${world.id}-hero`);
  const idle = art(`${world.id}-hero-idle`) ?? go;
  return (
    <div className="hero">
      <div className="hero__body">
        <div className="hero__pose hero__pose--idle">{idle ? <img src={idle} alt="" /> : <world.Hero pose="idle" />}</div>
        <div className="hero__pose hero__pose--go">{go ? <img src={go} alt="" /> : <world.Hero pose="go" />}</div>
      </div>
    </div>
  );
}

interface Props {
  world: WorldId;
  view: View;
  /** 0 to 1: how far the run has gone. Moves the camera along the play scene. */
  progress: number;
}

/**
 * The scene behind everything. Each world is one tall strip, a landing plate
 * joined to a play plate, and the camera slides along it: down through the
 * waterline for the beach, up the tower for campus. The character is a single
 * layer that never leaves the screen, which is what makes landing-to-play one
 * continuous shot rather than a cut. Decoration only.
 */
export function Backdrop({ world, view, progress }: Props) {
  return (
    <div className="backdrop" aria-hidden="true" style={{ "--progress": progress } as CSSProperties}>
      {WORLD_IDS.map((id) => (
        <div key={id} className="world" data-world={id} data-active={id === world} data-view={view}>
          <div className="strip">
            <Plate world={WORLDS[id]} kind="landing" />
            <Plate world={WORLDS[id]} kind="play" />
          </div>
          <Hero world={WORLDS[id]} />
        </div>
      ))}
      <div className="backdrop__shade" />
    </div>
  );
}
