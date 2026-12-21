// Small drawing parts shared by the vector stand-in scenes.

const FRONDS: [dx: number, dy: number][] = [
  [-72, 12],
  [-64, -22],
  [-38, -48],
  [-6, -58],
  [26, -50],
  [56, -28],
  [70, 6],
  [-44, 36],
  [46, 32],
];

export function Palm({ x, y, h, lean = 0, fill }: { x: number; y: number; h: number; lean?: number; fill: string }) {
  const s = h / 210;
  const tx = x + lean;
  const ty = y - h;
  return (
    <g fill="none" stroke={fill} strokeLinecap="round">
      <path d={`M${x} ${y}Q${x + lean * 0.2} ${y - h * 0.55} ${tx} ${ty}`} strokeWidth={5 + 7 * s} />
      {FRONDS.map(([dx, dy], i) => (
        <path
          key={i}
          d={`M${tx} ${ty}q${dx * 0.45 * s} ${(dy - 34) * s} ${dx * s} ${dy * s}`}
          strokeWidth={10 * s}
        />
      ))}
    </g>
  );
}

export function Cloud({ x, y, s = 1, fill = "#ffffff", under = "#dfe6f7", opacity = 1 }: { x: number; y: number; s?: number; fill?: string; under?: string; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      <ellipse cx={70} cy={38} rx={92} ry={20} fill={under} />
      <circle cx={30} cy={26} r={24} fill={fill} />
      <circle cx={68} cy={10} r={34} fill={fill} />
      <circle cx={112} cy={24} r={26} fill={fill} />
      <ellipse cx={70} cy={32} rx={86} ry={17} fill={fill} />
    </g>
  );
}

/** A block of flats or a hall: a wall, a roof line and rows of windows. */
export function Block({ x, y, w, h, wall, roof, glass }: { x: number; y: number; w: number; h: number; wall: string; roof: string; glass: string }) {
  const cols = Math.max(2, Math.floor(w / 26));
  const rows = Math.max(1, Math.floor(h / 30));
  const gapX = w / cols;
  const gapY = (h - 10) / rows;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={wall} />
      <rect x={x - 4} y={y - 6} width={w + 8} height={8} rx={2} fill={roof} />
      {Array.from({ length: cols * rows }, (_, i) => (
        <rect
          key={i}
          x={x + (i % cols) * gapX + gapX * 0.28}
          y={y + 12 + Math.floor(i / cols) * gapY}
          width={gapX * 0.44}
          height={gapY * 0.46}
          rx={1.5}
          fill={glass}
        />
      ))}
    </g>
  );
}
