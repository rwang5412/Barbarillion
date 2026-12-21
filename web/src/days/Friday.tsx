import { GameShell } from "../components/GameShell";
import { Cloud, Palm, Ridge, SceneSvg } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "friday",
  place: "Santa Barbara",
  sky: "linear-gradient(#2f5cae 0%, #5e8fd6 50%, #b7d2ee 85%, #e6e0cf 100%)",
  panel: "#1d3a78",
  accent: "#ffcf7a",
};

const WALL = "#f0e6cf";
const TRIM = "#d8cba8";
const TILE = "#b5543a";
const ARCH = "#6e5240";

function Scene() {
  return (
    <SceneSvg>
      <Cloud x={520} y={120} s={1.2} />
      <Cloud x={80} y={190} opacity={0.75} />
      <Ridge base={236} waves={[[16, 0.011, 1], [7, 0.04, 0]]} fill="#7189bd" />
      <Ridge base={264} waves={[[10, 0.017, 3], [4, 0.06, 1]]} fill="#58729f" />

      {/* Mission-style hall with a bell tower */}
      <rect x={250} y={184} width={2} height={12} fill={TRIM} />
      <rect x={246} y={188} width={10} height={2} fill={TRIM} />
      <path d="M239 214Q251 190 263 214Z" fill={TILE} />
      <rect x={240} y={214} width={22} height={22} fill={WALL} />
      <rect x={247} y={219} width={8} height={12} rx={4} fill={ARCH} />
      <rect x={232} y={234} width={38} height={5} fill={TRIM} />
      <rect x={236} y={239} width={30} height={100} fill={WALL} />
      <rect x={245} y={248} width={12} height={18} rx={6} fill={ARCH} />
      <polygon points="258,288 372,288 364,276 266,276" fill={TILE} />
      <rect x={264} y={288} width={102} height={52} fill={WALL} />
      {[276, 300, 324, 348].map((x) => (
        <rect key={x} x={x} y={306} width={12} height={34} rx={6} fill={ARCH} />
      ))}

      <rect x={470} y={318} width={66} height={22} fill={WALL} />
      <polygon points="464,318 542,318 534,308 472,308" fill={TILE} />

      <Ridge base={338} waves={[[5, 0.02, 0], [3, 0.08, 2]]} fill="#3f8a4a" />
      <Palm x={204} y={348} h={128} trunk="#6b4a2f" fronds="#226338" lean={-1} />
      <Palm x={410} y={346} h={76} trunk="#6b4a2f" fronds="#226338" />
      <Ridge base={368} waves={[[6, 0.025, 3], [3, 0.1, 0]]} fill="#2c6b3a" />
    </SceneSvg>
  );
}

export default function Friday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
