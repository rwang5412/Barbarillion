import { GameShell } from "../components/GameShell";
import { Cloud, Palm, Ridge, SceneSvg } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "monday",
  place: "UCSB",
  sky: "linear-gradient(#2a56b0 0%, #4f86d8 45%, #9cc3f0 80%, #cfe4f7 100%)",
  panel: "#1b3470",
  accent: "#ffd76a",
};

const CREAM = "#efe3c2";
const SHADE = "#cdbd95";
const TILE = "#b5543a";

function Scene() {
  return (
    <SceneSvg>
      <Cloud x={60} y={150} s={1.3} />
      <Cloud x={590} y={110} />
      <Cloud x={690} y={205} s={0.8} opacity={0.7} />
      <Ridge base={248} waves={[[18, 0.012, 0], [8, 0.035, 1]]} fill="#6f8cc6" />
      <Ridge base={270} waves={[[12, 0.016, 2], [5, 0.05, 0]]} fill="#5674b0" />

      {/* Storke Tower */}
      <rect x={271} y={120} width={4} height={12} fill={CREAM} />
      <rect x={260} y={132} width={26} height={6} fill={CREAM} />
      <rect x={262} y={138} width={22} height={186} fill={CREAM} />
      <rect x={278} y={138} width={6} height={186} fill={SHADE} />
      <rect x={258} y={180} width={30} height={5} fill={SHADE} />
      <rect x={266} y={146} width={5} height={28} fill="#51618a" />
      <rect x={275} y={146} width={5} height={28} fill="#3f4d73" />

      {/* Low campus buildings */}
      <rect x={232} y={300} width={96} height={26} fill={CREAM} />
      <rect x={228} y={296} width={104} height={5} fill={TILE} />
      <rect x={370} y={306} width={64} height={20} fill={CREAM} />
      <rect x={366} y={302} width={72} height={5} fill={TILE} />
      <rect x={462} y={300} width={90} height={26} fill={SHADE} />
      <rect x={458} y={296} width={98} height={5} fill={TILE} />
      {[244, 262, 300, 382, 404, 476, 500, 524].map((x) => (
        <rect key={x} x={x} y={310} width={8} height={8} fill="#51618a" />
      ))}

      <Ridge base={322} waves={[[7, 0.022, 2], [4, 0.07, 0]]} fill="#2f7a45" />
      <Palm x={212} y={336} h={88} trunk="#6b4a2f" fronds="#226338" lean={-1} />
      <Palm x={338} y={338} h={62} trunk="#6b4a2f" fronds="#226338" />
      <Palm x={590} y={340} h={74} trunk="#6b4a2f" fronds="#226338" />
      <Ridge base={352} waves={[[8, 0.018, 4], [4, 0.09, 1]]} fill="#1f5631" />
    </SceneSvg>
  );
}

export default function Monday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
