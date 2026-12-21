import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import armArt from "../assets/gaucho-arm.webp";
import bodyArt from "../assets/gaucho-body.webp";
import coilArt from "../assets/gaucho-coil.webp";
import legLeftArt from "../assets/gaucho-leg-l.webp";
import legRightArt from "../assets/gaucho-leg-r.webp";
import scene from "../assets/scene.webp";
import tower from "../assets/tower.webp";

// Everything here is measured in mockup pixels: the painting is 1683 wide.
const WIDTH = 1683;
const FEET_GROUND = 724; // where he stands on the steps
const FEET_ROPE = 690; // where he hangs once he is on the rope
const FEET_TOP = -1850; // just under the tower's crown
const BODY = 164; // his height
const TO_ROPE = -30; // sideways step that puts his hand on the rope
const TOWER_HIDDEN = 2242; // tower above this many px from its top is behind the wordmark
const ZOOM = 1.6;

const CLOUDS = [
  [8, -160, 1.2], [70, -330, 0.9], [26, -560, 1.4], [82, -760, 1], [12, -980, 0.8],
  [62, -1180, 1.3], [34, -1420, 1], [78, -1640, 0.9], [18, -1820, 1.1],
] as const;

interface Props {
  /** The run has begun (or its opening shot has). */
  playing: boolean;
  /** 0 to 1: today's points over the most a day can score. */
  progress: number;
  /** Results seen so far, so a miss can be told from "nothing happened". */
  rounds: number;
  still: boolean;
}

/**
 * The painted campus, the tower and the gaucho. On the landing page he stands
 * on the steps. Starting a run makes him throw his rope up the tower and take
 * hold while the camera closes in; each answer then hauls him up by what it
 * scored, and a miss makes him slip. Decoration only: no rule depends on it.
 */
export function Scene({ playing, progress, rounds, still }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const arm = useRef<HTMLImageElement>(null);
  const coil = useRef<HTMLImageElement>(null);
  const legLeft = useRef<HTMLImageElement>(null);
  const legRight = useRef<HTMLImageElement>(null);
  const rope = useRef<HTMLDivElement>(null);
  const shaft = useRef<HTMLImageElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const seen = useRef({ playing, progress, rounds, mounted: false });

  useLayoutEffect(() => {
    const el = stage.current!;
    const unit = () => el.offsetWidth / WIDTH;
    const feet = (p: number) => FEET_ROPE - p * (FEET_ROPE - FEET_TOP);
    /** Where the camera must sit for him to be in the lower part of the screen. */
    const camera = (feetAt: number) => {
      const tall = window.innerHeight > window.innerWidth;
      return window.innerHeight * (tall ? 0.74 : 0.7) - el.offsetTop - (feetAt - BODY / 2) * unit() * ZOOM;
    };
    const limbs = [arm.current, legLeft.current, legRight.current];
    const parts = [el, hero.current, body.current, coil.current, rope.current, shaft.current, sky.current, shade.current, ...limbs];

    /** Puts every layer where it belongs with no animation. */
    function settle(isPlaying: boolean, p: number) {
      gsap.killTweensOf(parts);
      const u = unit();
      gsap.set(body.current, { rotation: 0, y: 0 });
      gsap.set(limbs, { rotation: 0, yPercent: 0 });
      gsap.set(coil.current, { opacity: isPlaying ? 0 : 1, x: 0, y: 0, scale: 1, rotation: 0 });
      if (!isPlaying) {
        gsap.set(el, { scale: 1, y: 0 });
        gsap.set(hero.current, { x: 0, y: 0 });
        gsap.set(rope.current, { scaleY: 0 });
        gsap.set(shaft.current, { clipPath: `inset(${TOWER_HIDDEN * u}px 0px 0px 0px)` });
        gsap.set([sky.current, shade.current], { opacity: 0 });
        return;
      }
      gsap.set(el, { scale: ZOOM, y: camera(feet(p)) });
      gsap.set(hero.current, { x: TO_ROPE * u, y: (feet(p) - FEET_GROUND) * u });
      gsap.set(rope.current, { scaleY: 1 });
      gsap.set(shaft.current, { clipPath: "inset(0px 0px 0px 0px)" });
      gsap.set([sky.current, shade.current], { opacity: 1 });
    }

    /** The opening shot: swing the coil back, hurl it, the rope runs up the tower, he takes hold. */
    function launch() {
      const u = unit();
      const swing = [arm.current, coil.current];
      gsap
        .timeline({ defaults: { ease: "power2.out" } })
        // wind up: arm and coil swing down and back, the body leans with them
        .to(swing, { rotation: 38, duration: 0.3, ease: "power2.inOut" }, 0)
        .to(body.current, { rotation: 5, y: 5 * u, duration: 0.3, ease: "power2.inOut" }, 0)
        // throw: the arm whips overhead and lets go
        .to(arm.current, { rotation: -34, duration: 0.14, ease: "power3.in" }, 0.32)
        .to(body.current, { rotation: -6, y: -6 * u, duration: 0.14, ease: "power3.in" }, 0.32)
        .to(coil.current, { rotation: -30, y: -520 * u, x: 12 * u, scale: 0.35, duration: 0.34, ease: "power2.in" }, 0.32)
        .to(coil.current, { opacity: 0, duration: 0.12 }, 0.52)
        .fromTo(rope.current, { scaleY: 0 }, { scaleY: 1, duration: 0.7, ease: "power3.out" }, 0.44)
        // follow through and settle
        .to(arm.current, { rotation: 0, duration: 0.4, ease: "back.out(1.6)" }, 0.5)
        .to(body.current, { rotation: 0, y: 0, duration: 0.4 }, 0.5)
        .to([sky.current, shade.current], { opacity: 1, duration: 0.4, ease: "power1.out" }, 0.08)
        .to(shaft.current, { clipPath: "inset(0px 0px 0px 0px)", duration: 0.45, ease: "power1.inOut" }, 0.42)
        .to(el, { scale: ZOOM, y: camera(FEET_ROPE), duration: 1.3, ease: "power2.inOut" }, 0.12)
        // jump for the rope: crouch, spring, catch
        .to(legs(), { yPercent: -2.2, duration: 0.12 }, 0.98)
        .to(hero.current, { x: TO_ROPE * u, y: (FEET_ROPE - FEET_GROUND) * u, duration: 0.36, ease: "back.out(2.2)" }, 1.08)
        .to(arm.current, { rotation: -10, duration: 0.14 }, 1.08)
        .to(arm.current, { rotation: 0, duration: 0.25 }, 1.26)
        .to(legs(), { yPercent: 0, duration: 0.3, ease: "back.out(2)" }, 1.2);
    }

    function legs() {
      return [legLeft.current, legRight.current];
    }

    /**
     * Hand over hand to the new height. Each pull has two beats: he reaches up
     * the rope and tucks a leg, then hauls his body up to his hand while the
     * leg pushes straight. The legs take turns. The camera trails a beat behind.
     */
    function climb(from: number, to: number) {
      const u = unit();
      const rise = (feet(from) - feet(to)) * u;
      const pulls = Math.min(8, Math.max(2, Math.round((feet(from) - feet(to)) / 45)));
      const beat = 0.17;
      const startY = (feet(from) - FEET_GROUND) * u;
      const tl = gsap.timeline({ delay: 0.5 });
      gsap.killTweensOf([hero.current, body.current, ...limbs]);
      gsap.set(hero.current, { y: startY });
      for (let i = 0; i < pulls; i++) {
        const t = i * beat * 2;
        const leg = i % 2 ? legLeft.current : legRight.current;
        tl.to(arm.current, { rotation: -20, duration: beat, ease: "power2.out" }, t)
          .to(leg, { yPercent: -4.6, duration: beat, ease: "power2.out" }, t)
          .to(body.current, { y: 4 * u, rotation: i % 2 ? 2.5 : -2.5, duration: beat, ease: "sine.out" }, t)
          .to(hero.current, { y: startY - (rise * (i + 1)) / pulls, duration: beat, ease: "power2.inOut" }, t + beat)
          .to(arm.current, { rotation: 14, duration: beat, ease: "power2.inOut" }, t + beat)
          .to(leg, { yPercent: 0, duration: beat, ease: "power2.inOut" }, t + beat)
          .to(body.current, { y: 0, rotation: 0, duration: beat, ease: "sine.inOut" }, t + beat);
      }
      const total = pulls * beat * 2;
      tl.to(arm.current, { rotation: 0, duration: 0.25, ease: "back.out(2)" }, total);
      tl.to(el, { y: camera(feet(to)), duration: total + 0.4, ease: "power1.inOut" }, 0.1);
    }

    /** A miss: he loses his grip, drops, kicks, and catches himself. */
    function slip() {
      const u = unit();
      gsap
        .timeline({ delay: 0.45 })
        .to(body.current, { y: 22 * u, rotation: 10, duration: 0.16, ease: "power2.in" })
        .to(arm.current, { rotation: -26, duration: 0.16, ease: "power2.in" }, "<")
        .to(legLeft.current, { yPercent: -3.5, duration: 0.14 }, "<")
        .to(legRight.current, { yPercent: 2, duration: 0.14 }, "<")
        .to(body.current, { y: 0, rotation: 0, duration: 0.7, ease: "elastic.out(1, 0.4)" })
        .to([arm.current, ...legs()], { rotation: 0, yPercent: 0, duration: 0.5, ease: "back.out(2)" }, "<");
    }

    const was = seen.current;
    if (!was.mounted || still) settle(playing, progress);
    else if (playing && !was.playing) launch();
    else if (!playing && was.playing) settle(false, 0);
    else if (playing && progress > was.progress) climb(was.progress, progress);
    else if (playing && rounds > was.rounds) slip();
    seen.current = { playing, progress, rounds, mounted: true };

    const resize = () => settle(seen.current.playing, seen.current.progress);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [playing, progress, rounds, still]);

  useEffect(() => () => gsap.killTweensOf("*"), []);

  return (
    <div className="backdrop" aria-hidden="true">
      <div className="stage" ref={stage}>
        <img className="stage__scene" src={scene} alt="" draggable={false} />
        <div className="sky" ref={sky}>
          <div className="sky__stars" />
          {CLOUDS.map(([left, top, size]) => (
            <i key={top} className="cloud" style={{ left: `${left}%`, "--top": top, "--size": size } as CSSProperties} />
          ))}
        </div>
        <img className="tower" ref={shaft} src={tower} alt="" draggable={false} />
        <div className="rope" ref={rope} />
        <div className="gaucho" ref={hero}>
          <div className="gaucho__sway">
            <div className="gaucho__rig" ref={body}>
              <img ref={legLeft} src={legLeftArt} alt="" draggable={false} />
              <img ref={legRight} src={legRightArt} alt="" draggable={false} />
              <img src={bodyArt} alt="" draggable={false} />
              <img className="gaucho__arm" ref={arm} src={armArt} alt="" draggable={false} />
              <img className="gaucho__coil" ref={coil} src={coilArt} alt="" draggable={false} />
            </div>
          </div>
        </div>
      </div>
      <div className="scrim" ref={shade} />
    </div>
  );
}
