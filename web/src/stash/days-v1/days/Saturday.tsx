import { GameShell } from "../components/GameShell";
import { Cloud, Palm, Ridge, Sea, SceneSvg, stepPath } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "saturday",
  place: "Santa Barbara",
  sky: "linear-gradient(#4a5f9e 0%, #8f86b0 35%, #e0a078 65%, #f6c887 85%, #fbe0a6 100%)",
  panel: "#2f3a6e",
  accent: "#ffd58a",
};

/** A bluff on the left that drops to a beach sloping into the sea. */
function bluff(x: number): number {
  if (x < 300) return 250 + 3 * Math.sin(x * 0.05);
  if (x < 400) {
    const t = (x - 300) / 100;
    return 250 + 88 * t * t * (3 - 2 * t);
  }
  return 338 + (x - 400) * 0.14;
}

function Scene() {
  return (
    <SceneSvg>
      <Cloud x={560} y={150} s={1.2} fill="#f9d9a8" opacity={0.6} />
      <Cloud x={380} y={196} fill="#f6c887" opacity={0.5} />
      <circle cx={490} cy={254} r={22} fill="#fff0c4" />
      <Ridge base={226} slope={0.09} waves={[[8, 0.02, 0], [3, 0.07, 1]]} fill="#9484ab" />
      <Sea y={266} fill="#8189b6" glint="#fbe0a6" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={470 + i * 3} y={270 + i * 12} width={40 - i * 6} height={4} fill="#fff0c4" opacity={0.7 - i * 0.1} />
      ))}
      <path d={stepPath((x) => bluff(x) - 6)} fill="#f4ead2" opacity={0.8} />
      <path d={stepPath(bluff)} fill="#4f7a48" />
      <path d={stepPath((x) => bluff(x) + (x < 400 ? 8 : 0))} fill="#7a5c44" />
      <path d={stepPath((x) => (x < 392 ? 400 : bluff(x)))} fill="#dcbc8a" />
      <Palm x={236} y={252} h={96} trunk="#2a2438" lean={-1} />
      <Palm x={278} y={252} h={64} trunk="#2a2438" />
    </SceneSvg>
  );
}

export default function Saturday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
