/**
 * The band at the top of every screen: an elegant forest-green gradient with a
 * soft light, a very fine woven texture, and a few thin gold lines.
 * No pictures or illustrations, just color and texture.
 */
import { memo, useId } from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

const W = 1200;
const H = 400;

export const Scene = memo(function Scene({ height }: { height: number }) {
  // Each page needs its own names for these colors: on the website, hidden pages stay in the
  // document, and shared names would make a page borrow (invisible) colors from another one.
  const u = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        {/* deep forest green, lighter toward the top right */}
        <LinearGradient id={`${u}forest`} x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#123026" />
          <Stop offset="0.55" stopColor="#1b4337" />
          <Stop offset="1" stopColor="#28604f" />
        </LinearGradient>
        {/* a soft glow, like evening light */}
        <RadialGradient id={`${u}glow`} cx="0.82" cy="0.12" r="0.65">
          <Stop offset="0" stopColor="#3f7d68" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#3f7d68" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={`${u}shade`} cx="0.05" cy="1" r="0.7">
          <Stop offset="0" stopColor="#0b2019" stopOpacity="0.5" />
          <Stop offset="1" stopColor="#0b2019" stopOpacity="0" />
        </RadialGradient>
        {/* very fine woven texture: tiny crossing lines, barely visible */}
        <Pattern id={`${u}weave`} patternUnits="userSpaceOnUse" width="14" height="14">
          <Line x1="0" y1="14" x2="14" y2="0" stroke="#ffffff" strokeWidth="0.6" strokeOpacity="0.045" />
          <Line x1="0" y1="0" x2="14" y2="14" stroke="#000000" strokeWidth="0.6" strokeOpacity="0.05" />
        </Pattern>
      </Defs>

      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}forest)`} />
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}glow)`} />
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}shade)`} />
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${u}weave)`} />

      {/* restrained gold accents: thin rings in the top-right corner */}
      <G fill="none" stroke="#c4a05a">
        <Circle cx={W - 40} cy={30} r={150} strokeWidth="1.2" strokeOpacity="0.32" />
        <Circle cx={W - 40} cy={30} r={210} strokeWidth="0.8" strokeOpacity="0.2" />
        <Circle cx={W - 40} cy={30} r={280} strokeWidth="0.6" strokeOpacity="0.12" />
      </G>
      <Circle cx={W - 190} cy={30} r={3} fill="#d9bd7f" fillOpacity="0.7" />
    </Svg>
  );
});
