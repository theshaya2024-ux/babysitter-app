/**
 * The calm band at the top of every screen: evergreen, with a quiet row of
 * neighborhood houses and a few warm lit windows.
 */
import { memo } from 'react';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const W = 2400;

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

interface House { x: number; w: number; h: number; roof: 'flat' | 'peak' | 'step'; windows: { x: number; y: number; lit: boolean }[] }

function street(seed: number, base: number, minH: number, maxH: number, litShare: number): House[] {
  const r = rand(seed);
  const out: House[] = [];
  let x = -10;
  while (x < W + 10) {
    const w = 46 + Math.round(r() * 46);
    const h = minH + Math.round(r() * (maxH - minH));
    const roof = r() < 0.45 ? 'peak' : r() < 0.6 ? 'step' : 'flat';
    const windows: House['windows'] = [];
    const cols = w > 70 ? 3 : 2;
    const rows = Math.max(1, Math.floor((h - 22) / 22));
    for (let row = 0; row < rows; row++)
      for (let c = 0; c < cols; c++)
        windows.push({ x: x + 9 + c * ((w - 18) / cols), y: base - h + 14 + row * 22, lit: r() < litShare });
    out.push({ x, w, h, roof, windows });
    x += w + (r() < 0.3 ? 4 : 0);
  }
  return out;
}

const FAR = street(7, 300, 50, 100, 0.25);
const NEAR = street(42, 300, 38, 80, 0.3);

function roofPath(h: House, base: number) {
  const top = base - h.h;
  if (h.roof === 'peak') return `M${h.x} ${top} L${h.x + h.w / 2} ${top - 22} L${h.x + h.w} ${top} Z`;
  if (h.roof === 'step') return `M${h.x + 6} ${top} h${h.w - 12} v-8 h-${h.w - 12} Z`;
  return `M${h.x - 3} ${top} h${h.w + 6} v-5 h-${h.w + 6} Z`;
}

export const Scene = memo(function Scene({ height }: { height: number }) {
  const base = 300;
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${W} ${base}`} preserveAspectRatio="xMidYMax slice">
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2a5446" />
          <Stop offset="1" stopColor="#3a6b5a" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={base} fill="url(#sky)" />
      <G opacity={0.55}>
        {FAR.map((h, i) => (
          <G key={i}>
            <Rect x={h.x} y={base - h.h - 14} width={h.w} height={h.h + 14} fill="#47796a" />
            <Path d={roofPath({ ...h, h: h.h + 14 }, base)} fill="#47796a" />
          </G>
        ))}
      </G>
      <G>
        {NEAR.map((h, i) => (
          <G key={i}>
            <Rect x={h.x} y={base - h.h} width={h.w} height={h.h} fill="#24493c" />
            <Path d={roofPath(h, base)} fill="#24493c" />
            {h.windows.map((w, j) => (
              <Rect key={j} x={w.x} y={w.y} width={11} height={13} rx={1.5} fill={w.lit ? '#e9d8a8' : '#2c5547'} opacity={w.lit ? 0.85 : 1} />
            ))}
          </G>
        ))}
      </G>
    </Svg>
  );
});
