import { GameShell } from "../components/GameShell";
import { Cloud, Palm, Ridge, Sea, SceneSvg } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "tuesday",
  place: "Santa Barbara",
  sky: "linear-gradient(#34326f 0%, #6d4c94 35%, #c9708a 62%, #f2a274 82%, #f8c98a 100%)",
  panel: "#2c2559",
  accent: "#ffc48a",
};

const SHADOW = "#1d1838";

function Scene() {
  return (
    <SceneSvg>
      <Cloud x={420} y={150} s={1.2} fill="#f6a58c" opacity={0.6} />
      <Cloud x={620} y={196} fill="#f8c98a" opacity={0.55} />
      <circle cx={500} cy={262} r={26} fill="#ffe0a8" />
      <Ridge base={212} slope={0.1} waves={[[10, 0.02, 1], [4, 0.06, 0]]} fill="#5a4488" />
      <Sea y={268} fill="#5d4c93" glint="#f8c98a" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={476 + i * 3} y={272 + i * 12} width={48 - i * 6} height={4} fill="#ffe0a8" opacity={0.75 - i * 0.08} />
      ))}
      <Ridge base={372} slope={-0.03} waves={[[6, 0.03, 0], [3, 0.11, 2]]} fill={SHADOW} />
      <Palm x={252} y={372} h={160} trunk={SHADOW} lean={-1} />
      <Palm x={300} y={370} h={112} trunk={SHADOW} />
      <Palm x={206} y={374} h={84} trunk={SHADOW} />
    </SceneSvg>
  );
}

export default function Tuesday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
