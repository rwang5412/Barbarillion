import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import sea from "../assets/dive-sea.webp";
import seaFront from "../assets/dive-sea-front.webp";
import surferCrouch from "../assets/surfer-crouch.webp";
import surferKneel from "../assets/surfer-kneel.webp";
import surferPaddle from "../assets/surfer-paddle.webp";
import surferSit from "../assets/surfer-sit.webp";
import surferStand from "../assets/surfer-stand.webp";
import birdA from "../assets/dive-bird-a.webp";
import birdB from "../assets/dive-bird-b.webp";
import birdC from "../assets/dive-bird-c.webp";
import fishA from "../assets/dive-fish-a.webp";
import fishB from "../assets/dive-fish-b.webp";
import kelpLeft from "../assets/dive-kelp-left.webp";
import kelpRight from "../assets/dive-kelp-right.webp";
import anacapa from "../assets/dive-anacapa.webp";
import arbor from "../assets/dive-arbor.webp";
import campbell from "../assets/dive-campbell.webp";
import dlg from "../assets/dive-dlg.webp";
import library from "../assets/dive-library.webp";
import pier from "../assets/dive-pier.webp";
import sannic from "../assets/dive-sannic.webp";
import reef from "../assets/dive-reef.webp";
import surface from "../assets/dive-surface.webp";
import { WORLDS } from "../world";

// Everything here is measured in painting pixels: each painting is 1672 wide
// and 941 tall. The water is one tall column: the surface painting on top,
// open water below it, and the other paintings set into it at their depths.
const WIDTH = 1672;
const TALL = 941;
const ZERO = 292; // the row where the ruler reads 0 ft: just under the waves
const MAX_FEET = WORLDS.dive.maxFeet;
/**
 * Painting pixels per foot. Two, so a screen is about 470 ft of water, a
 * 100-point answer drops him about two screens, and a perfect day is about
 * fifteen screens down.
 */
const PER_FOOT = 2;
const rowAt = (feet: number) => ZERO + feet * PER_FOOT;
// Where his depth sits on screen, as a share of its height: level with the top
// of the prompt card while a question is up, and lower, with the water he
// just came through above him, once an answer has landed.
const ASKING = 0.22;
const LANDED = 0.39;
/** How far down the screen the water line sits on the landing page. */
const LANDING_SURFACE = 0.55;

// The landmarks set into the column, shallow to deep. Each is cut out of its
// painting and drifts in open water, so there is one seabed, at the bottom,
// under the last of them. Each hangs so that the row it sits on (focus) is at
// its depth; its caption goes just above it (painting column and row); water
// is the colour of the column at that depth, which the cutout is graded to.
const SITES = [
  { key: "dlg", art: dlg, name: "De La Guerra", feet: 700, focus: 573, x: 1294, y: 300, water: "#13054c" },
  { key: "anacapa", art: anacapa, name: "Anacapa Hall", feet: 1400, focus: 523, x: 1250, y: 300, water: "#150748" },
  { key: "pier", art: pier, name: "Research boat", feet: 2100, focus: 760, x: 1150, y: 512, water: "#140742" },
  { key: "arbor", art: arbor, name: "The Arbor", feet: 2900, focus: 498, x: 1369, y: 215, water: "#13083a" },
  { key: "campbell", art: campbell, name: "Campbell Hall", feet: 3800, focus: 498, x: 1130, y: 232, water: "#10092e" },
  { key: "reef", art: reef, name: "The Reef", feet: 4700, focus: 640, x: 1352, y: 392, water: "#0d0526" },
  { key: "library", art: library, name: "The Library", feet: 5700, focus: 473, x: 800, y: 300, water: "#080e20" },
  { key: "sannic", art: sannic, name: "San Nicolas Hall", feet: MAX_FEET, focus: 498, x: 780, y: 300, water: "#030912" },
].map((site) => ({ ...site, top: rowAt(site.feet) - site.focus }));
const BOTTOM = SITES[SITES.length - 1]!.top + TALL;

// The column's own colour: the landing page's water down to the first
// landmark, then one long fade through each landmark's water colour to black.
const WATER = `linear-gradient(#13054c ${TALL}px${SITES.map((s) => `, ${s.water} ${s.top + s.focus}px`).join("")})`
  .replace(/(\d+)px/g, "calc($1 * var(--d))");

// What he passes on the way down, captioned with its depth.
const LANDMARKS = [
  { feet: 250, name: "Sunken cruiser", x: 1296, y: 688 },
  ...SITES.map((site) => ({ feet: site.feet, name: site.name, x: site.x, y: site.top + site.y })),
];

// The painting's three pelicans, cut out of it: where each sat (painting
// column and row, relative to the flock) and how wide it is.
const BIRDS = [
  { art: birdA, x: 0, y: 0, w: 48 },
  { art: birdB, x: 48, y: 18, w: 47 },
  { art: birdC, x: 90, y: 35, w: 46 },
];

// The lineup: other surfers waiting out the back, who only bob. Where each
// floats (painting column and row of the board's bottom centre), how wide he
// is drawn (smaller toward the horizon), and the pace of his bob.
const LINEUP = [
  { x: 742, y: 222, w: 62, flip: true, lying: false, seconds: 2.7, start: 0.2 },
  { x: 905, y: 229, w: 74, flip: false, lying: true, seconds: 3.1, start: 0.7 },
  { x: 1268, y: 226, w: 68, flip: true, lying: false, seconds: 2.5, start: 0.45 },
  { x: 1452, y: 240, w: 88, flip: false, lying: false, seconds: 2.9, start: 0.9 },
  { x: 596, y: 246, w: 92, flip: false, lying: false, seconds: 2.4, start: 0.05 },
];

// Pixel clouds over the landing page, kept above the coast's palms and
// roofs so none passes in front of them: the row each drifts along, its width,
// how long one crossing takes and how far along it starts.
const CLOUDS = [
  { y: -175, w: 250, seconds: 210, start: 0.15, opacity: 0.5 },
  { y: -100, w: 170, seconds: 150, start: 0.62, opacity: 0.55 },
  { y: -42, w: 210, seconds: 180, start: 0.38, opacity: 0.6 },
  { y: -135, w: 120, seconds: 130, start: 0.85, opacity: 0.5 },
];

/** A repeatable scatter: the same "random" numbers on every load. */
function scatter(seed: number) {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296;
    return n / 4294967296;
  };
}

// Fish that cross the water, one every few hundred feet all the way down:
// depth (painting row), seconds per crossing, head start, size, direction.
const FISH = (() => {
  const next = scatter(7);
  return Array.from({ length: 34 }, (_, i) => ({
    y: Math.round(480 + i * ((BOTTOM - 700) / 34) + next() * 260),
    seconds: Math.round(38 + next() * 34),
    delay: -Math.round(next() * 40),
    size: 0.75 + Math.round(next() * 5) / 10,
    back: next() > 0.5,
  }));
})();

// Columns of bubbles: a few off each seabed, and a scatter through open water.
const VENTS = (() => {
  const next = scatter(23);
  const open = Array.from({ length: 22 }, (_, i) => ({
    x: Math.round(80 + next() * 1500),
    y: Math.round(1100 + i * ((BOTTOM - 1400) / 22) + next() * 300),
    seconds: 7 + Math.round(next() * 3),
  }));
  return [{ x: 1236, y: 760, seconds: 7 }, { x: 170, y: 800, seconds: 9 }, { x: 1490, y: 640, seconds: 8 }, ...open];
})();

// The ruler is numbered every 100 ft, with every 500 picked out.
const MARKS = Array.from({ length: MAX_FEET / 100 + 1 }, (_, i) => i * 100);

interface Props {
  /** The run has begun (or its opening shot has). */
  playing: boolean;
  /** 0 to 1: today's depth over the deepest a day can go. */
  progress: number;
  /** A prompt is on screen, waiting for an answer. */
  asking: boolean;
  /** Results seen so far, so a miss can be told from "nothing happened". */
  rounds: number;
  still: boolean;
}

/**
 * The coast at sunset and the water under it. On the landing page the camera
 * rests on the horizon. Starting a run tips it under the surface and drops
 * the diver in; each answer then takes him down by what it scored, past the
 * landmarks and along the ruler, and a miss knocks the air out of him.
 * Decoration only: no rule depends on it.
 */
export function DiveScene({ playing, progress, asking, rounds, still }: Props) {
  const water = useRef<HTMLDivElement>(null);
  const diver = useRef<HTMLDivElement>(null);
  const rig = useRef<HTMLDivElement>(null);
  const burst = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const you = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLDivElement>(null);
  const splash = useRef<HTMLDivElement>(null);
  // How deep he is (p, 0 to 1) and the painting row at the top of the screen.
  const at = useRef({ p: 0, cam: 0 });
  const seen = useRef({ playing, progress, asking, rounds, mounted: false });

  useLayoutEffect(() => {
    const el = water.current!;
    const unit = () => el.offsetWidth / WIDTH;
    /** How much of the column fits on screen, in painting pixels. */
    const tall = () => window.innerHeight / unit();
    const wide = () => window.innerWidth / unit();
    /** The left edge of what is on screen. A narrow screen looks at the landmark side. */
    const left = () => (WIDTH - wide()) * (window.innerHeight > window.innerWidth ? 0.74 : 0.5);
    const row = (p: number) => rowAt(p * MAX_FEET);
    const landing = () => ZERO - LANDING_SURFACE * tall();
    const follow = (p: number, share: number) => Math.min(BOTTOM - tall(), Math.max(0, row(p) - tall() * share));

    /** Places the water, the diver and the ruler's marker for the current depth. */
    const render = () => {
      const u = unit();
      const { p, cam } = at.current;
      gsap.set(el, { x: -left() * u, y: -cam * u });
      const y = (row(p) - ZERO) * u;
      gsap.set([diver.current, you.current], { y });
      readout.current!.textContent = `${Math.round(p * MAX_FEET).toLocaleString("en-US")} ft`;
    };
    const bubbles = () => burst.current!.children;
    const parts = () => [at.current, el, diver.current, rig.current, title.current, splash.current, readout.current, ...bubbles()];

    /** Lays out what depends on the screen's shape, not on the run. */
    function frame() {
      el.style.setProperty("--diver-x", String(left() + Math.max(96, wide() * 0.2)));
      el.style.setProperty("--ruler-x", String(left() + wide() - Math.max(74, wide() * 0.085)));
      el.style.setProperty("--title-y", String(landing()));
      el.style.setProperty("--title-x", String(left() + wide() / 2));
      // A short, wide screen has less sky: the title shrinks to stay clear of the coast.
      // A narrow one shrinks it further, so the whole name (1,210 wide with its block) fits.
      el.style.setProperty("--title-scale", String(Math.min(1, wide() / 1210, Math.max(0.6, wide() / 1100), tall() / TALL)));
    }

    /** Puts every layer where it belongs with no animation. */
    function settle(isPlaying: boolean, p: number) {
      gsap.killTweensOf(parts());
      frame();
      rig.current!.classList.remove("diver__rig--kick");
      gsap.set(rig.current, { rotation: 0, x: 0, y: 0 });
      gsap.set(bubbles(), { opacity: 0 });
      gsap.set(splash.current, { opacity: 0 });
      gsap.set(readout.current, { opacity: 0 });
      at.current.p = isPlaying ? p : 0;
      at.current.cam = isPlaying ? follow(p, seen.current.asking ? ASKING : LANDED) : landing();
      gsap.set([diver.current, you.current], { opacity: isPlaying ? 1 : 0 });
      gsap.set(title.current, { opacity: isPlaying ? 0 : 1, y: 0 });
      render();
    }

    /** A cloud of air off his regulator, rising away behind him. */
    function exhale(tl: gsap.core.Timeline, at0: number, spread: number) {
      const u = unit();
      [...bubbles()].forEach((b, i) => {
        tl.fromTo(
          b,
          { x: (10 + (i % 3) * 9) * u, y: 0, scale: 0.5 + (i % 4) * 0.22, opacity: 0.95 },
          { x: (((i * 37) % 60) - 22) * u, y: -(120 + ((i * 53) % 140)) * u, opacity: 0, duration: 0.9 + (i % 3) * 0.25, ease: "power1.out" },
          at0 + (i / bubbles().length) * spread,
        );
      });
    }

    /** The opening shot: the camera tips under the surface and he drops in with a splash. */
    function launch() {
      const u = unit();
      frame();
      if (progress > 0) return rejoin();
      const tl = gsap.timeline({ defaults: { ease: "power2.out" } });
      tl.to(title.current, { opacity: 0, y: -40 * u, duration: 0.4, ease: "power2.in" }, 0)
        .to(at.current, { cam: follow(0, ASKING), duration: 1.25, ease: "power2.inOut", onUpdate: render }, 0.05)
        .set(diver.current, { opacity: 1 }, 0.62)
        .fromTo(rig.current, { y: -70 * u, rotation: 70 }, { y: 0, rotation: 0, duration: 0.75, ease: "back.out(1.6)", immediateRender: false }, 0.62)
        .fromTo(splash.current, { opacity: 1, scaleX: 0.2, scaleY: 0.4 }, { opacity: 0, scaleX: 1.5, scaleY: 1.2, duration: 0.7, immediateRender: false }, 0.68)
        .to(you.current, { opacity: 1, duration: 0.3 }, 1);
      exhale(tl, 0.75, 0.3);
    }

    /**
     * Picking a run back up: no dive in from the surface. The camera sinks
     * straight to the depth he had reached and he is already there, waiting.
     */
    function rejoin() {
      const u = unit();
      const to = follow(progress, ASKING);
      const seconds = Math.min(2.4, Math.max(1.25, (to - at.current.cam) / 2600));
      at.current.p = progress;
      render();
      gsap.set(rig.current, { rotation: 0, x: 0, y: 0 });
      const tl = gsap.timeline();
      tl.to(title.current, { opacity: 0, y: -40 * u, duration: 0.4, ease: "power2.in" }, 0)
        .to(at.current, { cam: to, duration: seconds, ease: "power2.inOut", onUpdate: render }, 0.05)
        .set([diver.current, you.current], { opacity: 1 }, 0);
      exhale(tl, seconds - 0.2, 0.3);
    }

    /**
     * Down to the new depth: he tips nose-down and kicks, air streams off
     * behind him, the depth by his shoulder counts as he goes, and he levels
     * out when he gets there. The camera trails a beat behind.
     */
    function descend(from: number, to: number) {
      const u = unit();
      const feet = (to - from) * MAX_FEET;
      const seconds = Math.min(4, Math.max(1.4, 1.6 + feet / 300));
      gsap.killTweensOf(parts());
      at.current.p = from;
      render();
      const tl = gsap.timeline({ delay: 0.5 });
      tl.call(() => rig.current!.classList.add("diver__rig--kick"), [], 0)
        .to(rig.current, { rotation: 58, duration: 0.3, ease: "power2.inOut" }, 0)
        .to(readout.current, { opacity: 1, duration: 0.15 }, 0)
        .to(at.current, { p: to, duration: seconds, ease: "power2.inOut", onUpdate: render }, 0.15)
        .to(at.current, { cam: follow(to, LANDED), duration: seconds + 0.35, ease: "power2.inOut", onUpdate: render }, 0.2)
        .to(rig.current, { rotation: 0, duration: 0.55, ease: "back.out(2)" }, seconds)
        .call(() => rig.current!.classList.remove("diver__rig--kick"), [], seconds + 0.2)
        .fromTo(rig.current, { x: 0 }, { x: 14 * u, duration: seconds / 2, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0.15)
        .to(readout.current, { opacity: 0, duration: 0.5 }, seconds + 1.1);
      exhale(tl, 0.1, seconds * 0.8);
    }

    /** A miss: he jolts, loses a breath, and steadies himself. */
    function slip() {
      const u = unit();
      const tl = gsap.timeline({ delay: 0.45 });
      tl.to(rig.current, { rotation: -22, y: -14 * u, duration: 0.14, ease: "power2.out" })
        .to(rig.current, { rotation: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.35)" });
      exhale(tl, 0, 0.12);
    }

    /** The next prompt is up: the camera drops until his depth is level with the card. */
    function reframe(share: number) {
      gsap.to(at.current, { cam: follow(seen.current.progress, share), duration: 1.3, ease: "power2.inOut", onUpdate: render, overwrite: "auto" });
    }

    const was = seen.current;
    seen.current = { ...was, asking };
    if (!was.mounted || still) settle(playing, progress);
    else if (playing && !was.playing) launch();
    else if (!playing && was.playing) settle(false, 0);
    else if (playing && progress > was.progress) descend(was.progress, progress);
    else if (playing && rounds > was.rounds) slip();
    else if (playing && was.playing && asking !== was.asking) reframe(asking ? ASKING : LANDED);
    seen.current = { playing, progress, asking, rounds, mounted: true };

    const resize = () => settle(seen.current.playing, seen.current.progress);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [playing, progress, asking, rounds, still]);

  // The title arrives one letter at a time, bobbing up as if surfacing; the
  // lines around it follow. Once per page load, and never during a run.
  useEffect(() => {
    const letters = title.current?.querySelectorAll(".divemark span");
    if (!letters?.length || still || playing) return;
    const u = water.current!.offsetWidth / WIDTH;
    gsap.fromTo(
      letters,
      { y: 80 * u, rotation: (i) => (i % 2 ? 9 : -9), opacity: 0 },
      { y: 0, rotation: 0, opacity: 1, duration: 0.7, ease: "elastic.out(1, 0.55)", stagger: 0.022, delay: 0.05, clearProps: "transform" },
    );
    // fromTo, not from: an effect that runs twice must still end fully visible.
    gsap.fromTo(
      title.current!.querySelectorAll(".divetitle__over, .divetitle__name"),
      { opacity: 0 },
      { opacity: 1, duration: 0.35, ease: "power2.out", delay: 0.3, stagger: 0.08 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => gsap.killTweensOf("*"), []);

  return (
    <div className="dive" aria-hidden="true">
      <div className="dive__water" ref={water} style={{ "--tall": BOTTOM, "--per-foot": PER_FOOT, "--max-feet": MAX_FEET, "--water": WATER } as CSSProperties}>
        <div className="dive__sky" />
        <img className="dive__art dive__art--surface" src={surface} alt="" draggable={false} />
        {/* The sky is alive on the landing page: clouds drift one way, and the
            pelicans from the painting cross the other way and come round again. */}
        {CLOUDS.map((c, i) => (
          <svg
            key={i}
            className="cloud"
            viewBox="0 0 26 7"
            shapeRendering="crispEdges"
            style={{ "--y": c.y, "--w": c.w, "--seconds": `${c.seconds}s`, "--delay": `${-c.seconds * c.start}s`, opacity: c.opacity } as CSSProperties}
          >
            <path d="M8 0h7v1h4v1h3v1h4v2h-2v1H3V5H0V3h3V2h2V1h3z" fill="#ffc9e4" />
            <path d="M3 5h21v1H3zM0 4h26v1H0z" fill="#e58fd0" />
            <path d="M8 0h7v1H8zM5 1h3v1H5z" fill="#fff0f6" />
          </svg>
        ))}
        {/* The sea is its own strip over the painting, in two layers that roll
            against each other, and the surfer is a set of poses: he waits,
            paddles for a wave, rides it in and paddles back out. */}
        <img className="sea" src={sea} alt="" draggable={false} />
        {LINEUP.map((b, i) => (
          <img
            key={i}
            className="bobber"
            src={b.lying ? surferPaddle : surferSit}
            alt=""
            draggable={false}
            style={{ "--x": b.x, "--y": b.y, "--w": b.w, "--flip": b.flip ? -1 : 1, "--seconds": `${b.seconds}s`, "--delay": `${-b.seconds * b.start}s` } as CSSProperties}
          />
        ))}
        <div className="surfer">
          <div className="surfer__bob">
            <img className="surfer__pose surfer__pose--sit" src={surferSit} alt="" draggable={false} />
            <img className="surfer__pose surfer__pose--out" src={surferPaddle} alt="" draggable={false} />
            <img className="surfer__pose surfer__pose--kneel" src={surferKneel} alt="" draggable={false} />
            <img className="surfer__pose surfer__pose--crouch" src={surferCrouch} alt="" draggable={false} />
            <img className="surfer__pose surfer__pose--stand" src={surferStand} alt="" draggable={false} />
            <img className="surfer__pose surfer__pose--back" src={surferPaddle} alt="" draggable={false} />
          </div>
        </div>
        <img className="sea sea--front" src={seaFront} alt="" draggable={false} />
        <div className="flock">
          {BIRDS.map((b, i) => (
            <img key={i} className="bird" src={b.art} alt="" draggable={false} style={{ "--x": b.x, "--y": b.y, "--w": b.w, "--delay": `${-i * 0.23}s` } as CSSProperties} />
          ))}
        </div>
        {SITES.map((site) => (
          <img
            key={site.key}
            className="dive__art dive__art--site"
            src={site.art}
            alt=""
            draggable={false}
            loading="lazy"
            style={{ "--top": site.top } as CSSProperties}
          />
        ))}

        {FISH.map((f) => (
          <svg
            key={f.y}
            className={f.back ? "fish fish--back" : "fish"}
            viewBox="0 0 14 6"
            style={{ "--y": f.y, "--t": `${f.seconds}s`, "--wait": `${f.delay}s`, "--size": f.size } as CSSProperties}
          >
            <path d="M0 1h2v1h1v1h1V2h1V1h5v1h2v1h2v1h-2v1h-2v1H5V5H4V4H3v1H2v1H0z" />
          </svg>
        ))}
        {VENTS.map((v) => (
          <span key={`${v.x}-${v.y}`} className="vent" style={{ "--x": v.x, "--y": v.y, "--t": `${v.seconds}s` } as CSSProperties}>
            <i />
            <i />
            <i />
          </span>
        ))}

        <div className="divetitle" ref={title}>
          <p className="divetitle__over">UC Santa Barbara</p>
          <div className="divemark">
            {[..."Barbarillion"].map((letter, i) => (
              <span key={i}>{letter}</span>
            ))}
          </div>
          <p className="divetitle__name">{WORLDS.dive.words.daily}</p>
        </div>

        {LANDMARKS.map((l) => (
          <p key={l.name} className="site" style={{ "--x": l.x, "--y": l.y } as CSSProperties}>
            {l.name} <span>{l.feet.toLocaleString("en-US")} ft</span>
          </p>
        ))}

        <div className="ruler">
          {MARKS.map((feet) => (
            <span key={feet} className={feet % 500 ? "ruler__mark" : "ruler__mark ruler__mark--major"} style={{ "--ft": feet } as CSSProperties}>
              {feet.toLocaleString("en-US")} ft
            </span>
          ))}
          <div className="ruler__you" ref={you} />
        </div>

        <div className="splash" ref={splash} />
        <div className="diver" ref={diver}>
          <div className="diver__bob">
            <div className="diver__rig" ref={rig}>
              {/* A pixel diver on a 30 by 13 grid, in UCSB's navy and gold: gold fins
                  and tank, a navy wetsuit with a gold stripe, a navy hood with a gold band. */}
              <svg viewBox="0 0 30 13" shapeRendering="crispEdges">
                <g className="diver__fin diver__fin--up" fill="#febc11">
                  <path d="M0 1h3v1h2v1h2v2H5V4H3V3H0z" />
                  <path d="M0 1h3v1H0z" fill="#ffdc6b" />
                </g>
                <g className="diver__fin diver__fin--down" fill="#febc11">
                  <path d="M0 10h3V9h2V8h2V6H5v1H3v1H0z" />
                  <path d="M0 9h3v1H0z" fill="#c98f00" />
                </g>
                <path d="M6 4h6v4H6z" fill="#0f4480" />
                <path d="M10 4h11v5H10z" fill="#17569c" />
                <path d="M10 8h11v1H10z" fill="#003660" />
                <path d="M7 6h14v1H7z" fill="#febc11" />
                <path d="M11 1h9v3h-9z" fill="#febc11" />
                <path d="M11 1h9v1h-9z" fill="#ffdc6b" />
                <path d="M14 1h2v3h-2z" fill="#003660" />
                <path d="M20 2h1v2h-1z" fill="#8b8fa8" />
                <path d="M15 9h4v2h-4z" fill="#0f4480" />
                <path d="M19 9h2v2h-2z" fill="#f0c08a" />
                <path d="M20 3h5v7h-5z" fill="#17569c" />
                <path d="M20 9h5v1h-5z" fill="#003660" />
                <path d="M21 3h1v7h-1z" fill="#febc11" />
                <path d="M23 4h4v4h-4z" fill="#35d6f0" />
                <path d="M24 4h2v1h-2z" fill="#b8f6ff" />
                <path d="M26 8h2v1h-2z" fill="#8b8fa8" />
              </svg>
            </div>
            <span className="diver__air">
              <i />
              <i />
              <i />
            </span>
            <div className="diver__burst" ref={burst}>
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} />
              ))}
            </div>
            <span className="diver__depth" ref={readout} />
          </div>
        </div>
      </div>
      {/* The landing page's foreground: kelp in both corners and two fish, which
          the camera leaves behind when the run starts. */}
      <div className="dive__fore">
        <img className="kelp kelp--left" src={kelpLeft} alt="" draggable={false} />
        <img className="kelp kelp--right" src={kelpRight} alt="" draggable={false} />
        <img className="reeffish reeffish--a" src={fishA} alt="" draggable={false} />
        <img className="reeffish reeffish--b" src={fishB} alt="" draggable={false} />
      </div>
      <div className="dive__shade" />
    </div>
  );
}
