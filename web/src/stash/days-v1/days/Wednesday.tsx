import { GameShell } from "../components/GameShell";
import { Ridge, SceneSvg } from "../scenes/parts";
import type { DayProps, DayTheme } from "./types";

const theme: DayTheme = {
  day: "wednesday",
  place: "Isla Vista",
  sky: "linear-gradient(#0b1136 0%, #152258 55%, #24357a 100%)",
  panel: "#101a47",
  accent: "#ffd36b",
  stars: true,
};

const DARK = "#080d27";
const HOUSE = "#0d143a";
const LIT = "#ffd36b";
const DIM = "#2a3670";

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={DARK}>
      <rect x={-3} y={-70} width={6} height={70} />
      <circle cx={0} cy={-84} r={26} />
      <circle cx={-20} cy={-66} r={18} />
      <circle cx={20} cy={-62} r={20} />
      <circle cx={4} cy={-110} r={16} />
    </g>
  );
}

function Scene() {
  return (
    <SceneSvg>
      <Ridge base={296} waves={[[8, 0.015, 0], [4, 0.05, 2]]} fill="#111b4c" />
      <Tree x={196} y={366} s={1.5} />
      <Tree x={640} y={366} s={1.3} />
      <Tree x={716} y={366} />

      {/* Three houses on the block */}
      <polygon points="240,292 296,256 352,292" fill={HOUSE} />
      <rect x={250} y={292} width={92} height={74} fill={HOUSE} />
      <rect x={266} y={308} width={14} height={18} fill={LIT} />
      <rect x={302} y={308} width={14} height={18} fill={LIT} />
      <rect x={284} y={340} width={12} height={26} fill={DIM} />

      <polygon points="408,308 474,278 540,308" fill={HOUSE} />
      <rect x={418} y={308} width={112} height={58} fill={HOUSE} />
      <rect x={436} y={322} width={12} height={12} fill={LIT} />
      <rect x={468} y={322} width={12} height={12} fill={DIM} />
      <rect x={500} y={322} width={12} height={12} fill={LIT} />

      <rect x={556} y={300} width={70} height={66} fill={HOUSE} />
      <rect x={550} y={296} width={82} height={6} fill={DARK} />
      <rect x={570} y={314} width={12} height={14} fill={DIM} />
      <rect x={598} y={314} width={12} height={14} fill={LIT} />

      {/* Street lamp */}
      <circle cx={382} cy={303} r={20} fill={LIT} opacity={0.1} />
      <circle cx={382} cy={303} r={10} fill={LIT} opacity={0.2} />
      <rect x={380} y={300} width={4} height={66} fill={DARK} />
      <rect x={374} y={296} width={16} height={4} fill={DARK} />
      <rect x={378} y={300} width={8} height={5} fill="#ffe9a8" />

      <rect x={0} y={364} width={800} height={36} fill={DARK} />
    </SceneSvg>
  );
}

export default function Wednesday({ game }: DayProps) {
  return <GameShell game={game} theme={theme} scene={<Scene />} />;
}
