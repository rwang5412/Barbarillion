import { GameShell } from "../components/GameShell";
import { Sea, SceneSvg } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "sunday",
  place: "The Pier",
  sky: "linear-gradient(#070d2e 0%, #101c52 55%, #1b2c70 100%)",
  panel: "#0e1846",
  accent: "#ffe08a",
  stars: true,
};

const DECK = "#2a2f5c";
const PILE = "#161b40";
const LAMP = "#ffe08a";
const BULBS = ["#ff7a8a", "#ffe08a", "#7cd4ff"];
const WHEEL = { cx: 440, cy: 222, r: 60 };

function Scene() {
  const spokes = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
  const pilings = Array.from({ length: 24 }, (_, i) => 132 + i * 28);
  const lamps = Array.from({ length: 12 }, (_, i) => 146 + i * 56);
  return (
    <SceneSvg>
      <Sea y={292} fill="#0c1640" glint="#5f74c8" />

      {/* Ferris wheel */}
      <g shapeRendering="geometricPrecision">
        <line x1={WHEEL.cx} y1={WHEEL.cy} x2={WHEEL.cx - 30} y2={300} stroke="#8f97c8" strokeWidth={4} />
        <line x1={WHEEL.cx} y1={WHEEL.cy} x2={WHEEL.cx + 30} y2={300} stroke="#8f97c8" strokeWidth={4} />
        <circle cx={WHEEL.cx} cy={WHEEL.cy} r={WHEEL.r} fill="none" stroke="#c9cfee" strokeWidth={2.5} />
        <circle cx={WHEEL.cx} cy={WHEEL.cy} r={WHEEL.r - 16} fill="none" stroke="#c9cfee" strokeWidth={1} opacity={0.6} />
        {spokes.map((a) => (
          <line
            key={a}
            x1={WHEEL.cx}
            y1={WHEEL.cy}
            x2={WHEEL.cx + WHEEL.r * Math.cos(a)}
            y2={WHEEL.cy + WHEEL.r * Math.sin(a)}
            stroke="#c9cfee"
            strokeWidth={1}
            opacity={0.7}
          />
        ))}
      </g>
      {spokes.map((a, i) => (
        <rect
          key={a}
          x={WHEEL.cx + WHEEL.r * Math.cos(a) - 3}
          y={WHEEL.cy + WHEEL.r * Math.sin(a) - 3}
          width={6}
          height={6}
          fill={BULBS[i % BULBS.length]}
        />
      ))}
      <rect x={WHEEL.cx - 4} y={WHEEL.cy - 4} width={8} height={8} fill={LAMP} />

      {/* Pier */}
      <rect x={292} y={276} width={76} height={24} fill={PILE} />
      <polygon points="286,276 374,276 366,266 294,266" fill={DECK} />
      {[302, 322, 342].map((x) => (
        <rect key={x} x={x} y={284} width={10} height={8} fill={LAMP} />
      ))}
      <rect x={120} y={300} width={680} height={6} fill={DECK} />
      {pilings.map((x) => (
        <rect key={x} x={x} y={306} width={4} height={56} fill={PILE} />
      ))}
      {lamps.map((x) => (
        <g key={x}>
          <rect x={x} y={288} width={2} height={12} fill={DECK} />
          <rect x={x - 2} y={284} width={6} height={5} fill={LAMP} />
          <rect x={x - 2} y={310} width={6} height={34} fill={LAMP} opacity={0.22} />
          <rect x={x - 1} y={350} width={4} height={10} fill={LAMP} opacity={0.14} />
        </g>
      ))}
    </SceneSvg>
  );
}

export default function Sunday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
