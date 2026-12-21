// Shared drawing parts for the day scenes. Every scene is an 800x400 SVG
// anchored to the bottom of the screen; the sky behind it is a CSS gradient.
// Hard edges and stepped outlines give the art its pixel look without images.
//
// Phones show only the middle of the scene (roughly x 190 to 515), so each
// day's main subject is drawn inside that band.

import type { ReactNode } from "react";

export const W = 800;
export const H = 400;

export function SceneSvg({ children }: { children: ReactNode }) {
  return (
    <svg
      className="scene"
      viewBox={`0 0 ${W} ${H}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** A filled shape from the bottom edge up to `heightAt(x)`, in steps. */
export function stepPath(heightAt: (x: number) => number, step = 4): string {
  let d = `M0 ${H}`;
  for (let x = 0; x < W; x += step) {
    const y = Math.round(heightAt(x) / step) * step;
    d += `V${y}H${x + step}`;
  }
  return `${d}V${H}Z`;
}

type Wave = [amp: number, freq: number, phase: number];

interface RidgeProps {
  base: number;
  waves?: Wave[];
  slope?: number;
  fill: string;
  step?: number;
}

/** Hills, dunes and shorelines: a baseline plus a few sine waves. */
export function Ridge({ base, waves = [], slope = 0, fill, step }: RidgeProps) {
  const heightAt = (x: number) =>
    waves.reduce((y, [amp, freq, phase]) => y + amp * Math.sin(x * freq + phase), base + slope * x);
  return <path d={stepPath(heightAt, step)} fill={fill} />;
}

export function Sea({ y, fill, glint }: { y: number; fill: string; glint: string }) {
  const depth = H - y - 12;
  return (
    <g>
      <rect x={0} y={y} width={W} height={H - y} fill={fill} />
      {Array.from({ length: 46 }, (_, i) => (
        <rect
          key={i}
          x={(i * 137) % W}
          y={y + 6 + ((i * 53) % depth)}
          width={10 + ((i * 7) % 22)}
          height={2}
          fill={glint}
          opacity={0.25 + ((i * 3) % 5) / 12}
        />
      ))}
    </g>
  );
}

const FRONDS: [dx: number, lift: number, droop: number][] = [
  [-42, -16, 16],
  [-34, -30, -4],
  [-14, -34, -24],
  [14, -34, -24],
  [34, -30, -4],
  [42, -16, 16],
  [-24, -4, 28],
  [24, -4, 28],
];

interface PalmProps {
  x: number;
  y: number; // where the trunk meets the ground
  h: number;
  trunk: string;
  fronds?: string;
  lean?: number; // -1 leans left, 1 leans right
}

export function Palm({ x, y, h, trunk, fronds = trunk, lean = 1 }: PalmProps) {
  const segments = Math.round(h / 8);
  const sway = (t: number) => Math.round(lean * t * t * h * 0.16);
  const s = Math.max(0.6, h / 100);
  return (
    <g transform={`translate(${x} ${y})`}>
      {Array.from({ length: segments }, (_, i) => (
        <rect key={i} x={sway(i / segments) - 3} y={-(i + 1) * 8} width={6} height={8} fill={trunk} />
      ))}
      <g transform={`translate(${sway(1)} ${-segments * 8}) scale(${s})`}>
        {FRONDS.map(([dx, lift, droop], i) => (
          <path
            key={i}
            d={`M0 0Q${dx / 2} ${lift} ${dx} ${droop}`}
            fill="none"
            stroke={fronds}
            strokeWidth={6}
            strokeLinecap="square"
          />
        ))}
        <rect x={-4} y={-4} width={8} height={8} fill={fronds} />
      </g>
    </g>
  );
}

export function Cloud({ x, y, s = 1, fill = "#ffffff", opacity = 0.9 }: { x: number; y: number; s?: number; fill?: string; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill} opacity={opacity}>
      <rect x={12} y={0} width={28} height={8} />
      <rect x={36} y={4} width={22} height={6} />
      <rect x={0} y={8} width={66} height={10} />
      <rect x={-10} y={16} width={88} height={6} />
    </g>
  );
}

/** Fills the whole screen behind the scene, for the night days. */
export function Stars() {
  return (
    <svg
      className="stars"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: 90 }, (_, i) => {
        const size = i % 7 === 0 ? 2 : 1;
        return (
          <rect
            key={i}
            x={(i * 97 + 13) % 400}
            y={(i * 61 + 7) % 330}
            width={size}
            height={size}
            fill="#ffffff"
            opacity={0.35 + ((i * 5) % 6) / 10}
          />
        );
      })}
    </svg>
  );
}
