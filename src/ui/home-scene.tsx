/**
 * The welcome page backdrop: deep evergreen with soft light, a fine woven texture,
 * gold arches and rings, and a scatter of small gold stars. Abstract only: no pictures of people.
 */
import { memo, useId } from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

const W = 1200;
const H = 560;

/** A small four-pointed sparkle. */
const spark = (x: number, y: number, r: number) =>
  `M${x} ${y - r} Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z`;

export const HomeScene = memo(function HomeScene({ height }: { height: number }) {
  const u = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={`${u}bg`} x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#0f2a21" />
          <Stop offset="0.5" stopColor="#1a4236" />
          <Stop offset="1" stopColor="#2a6352" />
        </LinearGradient>
        <RadialGradient id={`${u}glow`} cx="0.5" cy="0.05" r="0.75">
          <Stop offset="0" stopColor="#4d8c75" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#4d8c75" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={`${u}warm`} cx="0.92" cy="0.9" r="0.5">
          <Stop offset="0" stopColor="#c4a05a" stopOpacity="0.22" />
          <Stop offset="1" stopColor="#c4a05a" stopOpacity="0" />
        </RadialGradient>
        <Pattern id={`${u}weave`} patternUnits="userSpaceOnUse" width="14" height="14">
          <Line x1="0" y1="14" x2="14" y2="0" stroke="#ffffff" strokeWidth="0.6" strokeOpacity="0.04" />
          <Line x1="0" y1="0" x2="14" y2="14" stroke="#000000" strokeWidth="0.6" strokeOpacity="0.05" />
        </Pattern>
        <Pattern id={`${u}dots`} patternUnits="userSpaceOnUse" width="26" height="26">
          <Circle cx="13" cy="13" r="1.1" fill="#d9bd7f" fillOpacity="0.22" />
        </Pattern>
      </Defs>

      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}bg)`} />
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}glow)`} />
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}warm)`} />
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}weave)`} />

      {/* a field of fine gold dots on the left, fading out */}
      <Rect x="0" y="120" width="260" height="300" fill={`url(#${u}dots)`} opacity="0.8" />

      {/* gold arches, like doorways: home and welcome */}
      <G fill="none" stroke="#c4a05a" strokeLinecap="round">
        <Path d={`M ${W - 300} ${H} L ${W - 300} 300 A 150 150 0 0 1 ${W} 300 L ${W} ${H}`} strokeWidth="1.4" strokeOpacity="0.35" />
        <Path d={`M ${W - 260} ${H} L ${W - 260} 310 A 110 110 0 0 1 ${W - 40} 310 L ${W - 40} ${H}`} strokeWidth="1" strokeOpacity="0.22" />
        <Path d={`M -60 ${H} L -60 380 A 120 120 0 0 1 180 380 L 180 ${H}`} strokeWidth="1.2" strokeOpacity="0.2" />
      </G>

      {/* thin rings, top right */}
      <G fill="none" stroke="#c4a05a">
        <Circle cx={W - 60} cy={20} r={170} strokeWidth="1.2" strokeOpacity="0.3" />
        <Circle cx={W - 60} cy={20} r={240} strokeWidth="0.8" strokeOpacity="0.18" />
        <Circle cx={W - 60} cy={20} r={320} strokeWidth="0.6" strokeOpacity="0.1" />
      </G>

      {/* a gentle curved line across, like a path between homes */}
      <Path d={`M 0 ${H - 70} C 300 ${H - 150}, 520 ${H - 10}, 820 ${H - 90} S 1100 ${H - 130}, ${W} ${H - 110}`} fill="none" stroke="#d9bd7f" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="2 7" />

      {/* small gold sparkles */}
      <G fill="#e3c88d">
        <Path d={spark(170, 90, 9)} fillOpacity="0.75" />
        <Path d={spark(1010, 150, 7)} fillOpacity="0.6" />
        <Path d={spark(880, 60, 5)} fillOpacity="0.55" />
        <Path d={spark(300, 210, 4)} fillOpacity="0.5" />
        <Path d={spark(640, 40, 4)} fillOpacity="0.45" />
      </G>
      <Circle cx={W - 210} cy={20} r={3} fill="#d9bd7f" fillOpacity="0.7" />
    </Svg>
  );
});
