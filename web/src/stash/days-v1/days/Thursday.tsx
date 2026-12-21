import { GameShell } from "../components/GameShell";
import { Cloud, Ridge, Sea, SceneSvg } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "thursday",
  place: "The Beach",
  sky: "linear-gradient(#2c63c4 0%, #5b97e6 50%, #a8d0f5 100%)",
  panel: "#1a3b7a",
  accent: "#ffe08a",
};

const NAVY = "#2b4f8a";

function Scene() {
  return (
    <SceneSvg>
      <Cloud x={40} y={170} s={1.4} />
      <Cloud x={560} y={130} s={1.1} />
      <Cloud x={690} y={215} s={0.8} opacity={0.7} />
      <Sea y={258} fill="#2f7fc0" glint="#ffffff" />
      <Ridge base={306} slope={0.02} waves={[[5, 0.02, 0], [2, 0.08, 1]]} fill="#f4f8fb" />
      <Ridge base={312} slope={0.02} waves={[[5, 0.02, 0.4], [2, 0.08, 1]]} fill="#e8cf9a" />

      {/* Lifeguard tower */}
      <rect x={288} y={298} width={4} height={56} fill={NAVY} />
      <rect x={328} y={298} width={4} height={56} fill={NAVY} />
      <rect x={288} y={322} width={44} height={3} fill={NAVY} />
      <polygon points="340,296 376,354 368,354 334,300" fill={NAVY} />
      <rect x={276} y={294} width={68} height={6} fill={NAVY} />
      <rect x={284} y={260} width={52} height={34} fill="#4577bd" />
      <polygon points="276,260 344,260 336,248 284,248" fill={NAVY} />
      <rect x={294} y={268} width={14} height={14} fill="#cfe6fa" />
      <rect x={316} y={268} width={12} height={16} fill="#f3ead2" />
      <rect x={276} y={282} width={3} height={12} fill={NAVY} />
      <rect x={341} y={282} width={3} height={12} fill={NAVY} />

      <Ridge base={374} waves={[[6, 0.03, 0], [5, 0.13, 2]]} fill="#3d7a45" step={2} />
    </SceneSvg>
  );
}

export default function Thursday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
