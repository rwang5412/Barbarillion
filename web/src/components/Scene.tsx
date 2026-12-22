import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import { PROMPT_SECONDS, PROMPTS_PER_DAY } from "@barbarillion/rules";
import armArt from "../assets/gaucho-arm.webp";
import bodyArt from "../assets/gaucho-body.webp";
import coilArt from "../assets/gaucho-coil.webp";
import legLeftArt from "../assets/gaucho-leg-l.webp";
import legRightArt from "../assets/gaucho-leg-r.webp";
import scene from "../assets/scene.webp";
import tower from "../assets/tower.webp";
import turtle from "../assets/turtle.webp";

// Everything here is measured in mockup pixels: the painting is 1683 wide.
const WIDTH = 1683;
const FEET_GROUND = 748; // where he stands on the steps
const FEET_ROPE = 714; // where he hangs once he is on the rope
const FEET_TOP = -1050; // just under the tower's crown
const BODY = 164; // his height
const TO_ROPE = -30; // sideways step that puts his hand on the rope
// The play camera sits a little closer than the landing page; a narrow phone
// closes in further, or he would be too small to read.
const zoom = () => (window.innerHeight > window.innerWidth ? 1.5 : 1.25);
// Clouds are far away: they slide past at this fraction of the tower's speed.
const FAR = 0.65;
// The camera stops rising once this row of the painting reaches the bottom of
// the screen, so the mountains and the coast stay in view for the whole climb.
// Past that point the tower scrolls down behind him instead.
const VIEW_FLOOR = 600;

// Clouds up the height of the climb: left (% of the sky layer), top and size.
const CLOUDS = [
  [29, -150, 1.25], [60, -330, 0.9], [34, -610, 1.4], [64, -840, 1.05], [27, -1090, 0.85],
  [58, -1330, 1.3], [38, -1600, 1], [66, -1840, 0.9], [30, -2080, 1.15],
] as const;
// Birds crossing the sky: height, seconds per crossing, head start and size.
const BIRDS = [
  { y: 150, seconds: 34, delay: -6, size: 1, back: false },
  { y: 245, seconds: 46, delay: -30, size: 0.7, back: true },
  { y: -260, seconds: 30, delay: -12, size: 1.1, back: true },
  { y: -700, seconds: 38, delay: -3, size: 0.9, back: false },
  { y: -1150, seconds: 28, delay: -20, size: 1.2, back: true },
  { y: -1500, seconds: 40, delay: -9, size: 0.8, back: false },
] as const;

// The plaza turtles: where each starts (left edge and feet, in mockup pixels),
// how far it wanders to the right, and how long a round trip takes.
const TURTLES = [
  { x: 372, y: 880, roam: 62, seconds: 19, delay: -4 },
  { x: 478, y: 856, roam: 84, seconds: 26, delay: -15 },
  { x: 584, y: 864, roam: 48, seconds: 16, delay: -9 },
  { x: 918, y: 857, roam: 66, seconds: 22, delay: -1 },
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
  const title = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const far = useRef<HTMLDivElement>(null);
  const shaft = useRef<HTMLImageElement>(null);
  // How far up he is (h) and how far up the camera is (c), each 0 to 1.
  const at = useRef({ h: 0, c: 0 });
  const seen = useRef({ playing, progress, rounds, mounted: false });

  useLayoutEffect(() => {
    const el = stage.current!;
    const unit = () => el.offsetWidth / WIDTH;
    const feet = (p: number) => FEET_ROPE - p * (FEET_ROPE - FEET_TOP);
    /** Where the camera must sit for him to be in the lower part of the screen. */
    const camera = (feetAt: number) => {
      const tall = window.innerHeight > window.innerWidth;
      const y = window.innerHeight * (tall ? 0.76 : 0.6) - el.offsetTop - (feetAt - BODY / 2) * unit() * zoom();
      // On wide screens the ground never lifts off the bottom of the screen.
      return tall ? y : Math.max(-(zoom() - 1) * el.offsetHeight, y);
    };
    /** The highest the camera goes: the painting's VIEW_FLOOR row sits on the bottom of the screen. */
    const ceiling = () => window.innerHeight - el.offsetTop - VIEW_FLOOR * unit() * zoom();
    const cameraFor = (p: number) => Math.min(camera(feet(p)), Math.max(ceiling(), camera(FEET_ROPE)));
    /** Where his feet are on the painting when the camera is at its ceiling. */
    const hold = () => {
      const tall = window.innerHeight > window.innerWidth;
      const top = Math.max(ceiling(), camera(FEET_ROPE));
      return Math.min(FEET_ROPE, BODY / 2 + (window.innerHeight * (tall ? 0.76 : 0.6) - el.offsetTop - top) / (unit() * zoom()));
    };
    /** Where the far layer sits for a camera position: it lags behind the tower. */
    const lag = (cameraY: number) => (-cameraY * (1 - FAR)) / zoom();
    /** Places him, the tower, the rope, the clouds and the camera for the current heights. */
    const render = () => {
      const u = unit();
      const { h, c } = at.current;
      const held = hold();
      const feetAt = Math.max(feet(h), held); // he stops rising on the painting...
      const scroll = Math.max(0, held - feet(h)) * u; // ...and the tower slides down past him
      const cam = cameraFor(c);
      gsap.set(el, { y: cam });
      gsap.set(hero.current, { y: (feetAt - FEET_GROUND) * u });
      gsap.set([shaft.current, rope.current], { y: scroll });
      gsap.set(far.current, { y: lag(cam) + scroll * FAR });
    };
    const limbs = [arm.current, legLeft.current, legRight.current];
    const parts = [at.current, shaft.current, el, hero.current, body.current, coil.current, rope.current, title.current, far.current, sky.current, shade.current, ...limbs];

    /** Puts every layer where it belongs with no animation. */
    function settle(isPlaying: boolean, p: number) {
      gsap.killTweensOf(parts);
      const u = unit();
      gsap.set(body.current, { rotation: 0, y: 0 });
      gsap.set(limbs, { rotation: 0, yPercent: 0 });
      gsap.set(coil.current, { opacity: isPlaying ? 0 : 1, x: 0, y: 0, scale: 1, rotation: 0 });
      if (!isPlaying) {
        gsap.set(el, { scale: 1, y: 0 });
        gsap.set(far.current, { y: 0 });
        gsap.set([shaft.current, rope.current], { y: 0 });
        at.current.h = at.current.c = 0;
        gsap.set(hero.current, { x: 0, y: 0 });
        gsap.set(rope.current, { scaleY: 0 });
        gsap.set(title.current, { opacity: 1, y: 0 });
        gsap.set([sky.current, shade.current], { opacity: 0 });
        return;
      }
      gsap.set(el, { scale: zoom() });
      gsap.set(hero.current, { x: TO_ROPE * u });
      at.current.h = at.current.c = p;
      render();
      gsap.set(rope.current, { scaleY: 1 });
      gsap.set(title.current, { opacity: 0 });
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
        .to(title.current, { opacity: 0, y: -30 * u, duration: 0.35, ease: "power2.in" }, 0.05)
        .to(el, { scale: zoom(), y: camera(FEET_ROPE), duration: 1.3, ease: "power2.inOut" }, 0.12)
        .to(far.current, { y: lag(camera(FEET_ROPE)), duration: 1.3, ease: "power2.inOut" }, 0.12)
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
      const pulls = Math.min(9, Math.max(2, Math.round((feet(from) - feet(to)) / 34)));
      const beat = 0.17;
      const tl = gsap.timeline({ delay: 0.5 });
      gsap.killTweensOf([at.current, hero.current, body.current, ...limbs]);
      at.current.h = from;
      render();
      for (let i = 0; i < pulls; i++) {
        const t = i * beat * 2;
        const leg = i % 2 ? legLeft.current : legRight.current;
        tl.to(arm.current, { rotation: -20, duration: beat, ease: "power2.out" }, t)
          .to(leg, { yPercent: -4.6, duration: beat, ease: "power2.out" }, t)
          .to(body.current, { y: 4 * u, rotation: i % 2 ? 2.5 : -2.5, duration: beat, ease: "sine.out" }, t)
          .to(at.current, { h: from + ((to - from) * (i + 1)) / pulls, duration: beat, ease: "power2.inOut", onUpdate: render }, t + beat)
          .to(arm.current, { rotation: 14, duration: beat, ease: "power2.inOut" }, t + beat)
          .to(leg, { yPercent: 0, duration: beat, ease: "power2.inOut" }, t + beat)
          .to(body.current, { y: 0, rotation: 0, duration: beat, ease: "sine.inOut" }, t + beat);
      }
      const total = pulls * beat * 2;
      tl.to(arm.current, { rotation: 0, duration: 0.25, ease: "back.out(2)" }, total);
      tl.to(at.current, { c: to, duration: total + 0.4, ease: "power1.inOut", onUpdate: render }, 0.1);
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

  // The title arrives one letter at a time: each drops in from above, tilted,
  // and bounces to rest; the tagline follows. Once per page load, and never
  // during a run.
  useEffect(() => {
    const letters = title.current?.querySelectorAll(".wordmark span");
    if (!letters?.length || still || playing) return;
    const u = stage.current!.offsetWidth / WIDTH;
    gsap.fromTo(
      letters,
      { y: -90 * u, rotation: (i) => (i % 2 ? 11 : -11), opacity: 0 },
      { y: 0, rotation: 0, opacity: 1, duration: 0.95, ease: "elastic.out(1, 0.42)", stagger: 0.045, delay: 0.15, clearProps: "transform" },
    );
    // fromTo, not from: an effect that runs twice must still end fully visible.
    gsap.fromTo(
      title.current!.querySelector(".tagline"),
      { opacity: 0, y: 14 * u },
      { opacity: 1, y: 0, duration: 0.5, ease: "power2.out", delay: 0.95, clearProps: "transform" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => gsap.killTweensOf("*"), []);

  return (
    <div className="backdrop" aria-hidden="true">
      <div className="stage" ref={stage}>
        <img className="stage__scene" src={scene} alt="" draggable={false} />
        <div className="sky" ref={sky}>
          <div className="sky__stars" />
          <div className="sky__far" ref={far}>
            {CLOUDS.map(([left, top, size]) => (
              <svg key={top} className="cloud" viewBox="0 0 240 96" style={{ left: `${left}%`, "--top": top, "--size": size } as CSSProperties}>
                <g fill="#f2a3c2">
                  <ellipse cx="66" cy="62" rx="50" ry="26" />
                  <ellipse cx="128" cy="50" rx="58" ry="38" />
                  <ellipse cx="186" cy="64" rx="42" ry="24" />
                  <rect x="30" y="62" width="190" height="24" rx="12" />
                </g>
                <g fill="#fff4ee">
                  <ellipse cx="66" cy="54" rx="46" ry="23" />
                  <ellipse cx="126" cy="40" rx="54" ry="34" />
                  <ellipse cx="184" cy="56" rx="38" ry="21" />
                  <rect x="34" y="52" width="180" height="20" rx="10" />
                </g>
              </svg>
            ))}
          </div>
        </div>
        <div className="birds">
          {BIRDS.map((b) => (
            <svg
              key={b.y}
              className={b.back ? "bird bird--back" : "bird"}
              viewBox="0 0 40 20"
              style={{ "--y": b.y, "--t": `${b.seconds}s`, "--wait": `${b.delay}s`, "--size": b.size } as CSSProperties}
            >
              <path className="bird__wing bird__wing--l" d="M20 13 Q12 2 2 8" />
              <path className="bird__wing bird__wing--r" d="M20 13 Q28 2 38 8" />
            </svg>
          ))}
        </div>
        <div className="towerclip">
          <img className="tower" ref={shaft} src={tower} alt="" draggable={false} />
        </div>
        <div className="masthead" ref={title}>
          <div className="wordmark">
            {[..."Barbarillion"].map((letter, i) => (
              <span key={i}>{letter}</span>
            ))}
          </div>
          <p className="tagline">
            <span className="tagline__name">The Daily Climb</span>
            <span className="tagline__facts">
              {PROMPTS_PER_DAY} prompts <i aria-hidden="true">·</i> {PROMPT_SECONDS} seconds each{" "}
              <i className="tagline__turn" aria-hidden="true">
                ·
              </i>{" "}
              <span className="tagline__last">rarer answers climb higher</span>
            </span>
          </p>
        </div>
        {TURTLES.map((t) => (
          <div
            key={t.x}
            className="turtle"
            style={{ "--x": t.x, "--y": t.y, "--roam": t.roam, "--t": `${t.seconds}s`, "--wait": `${t.delay}s` } as CSSProperties}
          >
            <img src={turtle} alt="" draggable={false} />
          </div>
        ))}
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
