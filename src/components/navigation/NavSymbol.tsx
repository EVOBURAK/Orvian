import { memo } from 'react';
import { View } from 'react-native';

type Point = readonly [number, number];
type Drawing = readonly (readonly Point[])[];

const drawings = {
  route: [
    [[.26, .77], [.54, .77], [.69, .63], [.54, .48], [.40, .48], [.31, .34], [.43, .22], [.66, .22]],
    [[.25, .77], [.25, .77]], [[.65, .12], [.78, .22], [.65, .32]],
  ],
  locate: [
    [[.30, .69], [.22, .51], [.30, .32], [.50, .24], [.70, .32], [.78, .51], [.70, .69], [.50, .78], [.30, .69]],
    [[.50, .10], [.50, .24]], [[.50, .78], [.50, .91]], [[.10, .51], [.22, .51]], [[.78, .51], [.90, .51]],
    [[.50, .51], [.50, .51]],
  ],
  compass: [[[.21, .78], [.40, .37], [.80, .20], [.62, .62], [.21, .78]], [[.40, .37], [.62, .62]]],
  north: [[[.20, .78], [.50, .19], [.80, .78]], [[.28, .63], [.50, .51], [.72, .63]]],
  sound: [
    [[.15, .38], [.32, .38], [.53, .23], [.53, .77], [.32, .62], [.15, .62], [.15, .38]],
    [[.66, .35], [.74, .50], [.66, .65]], [[.76, .23], [.89, .50], [.76, .77]],
  ],
  mute: [
    [[.15, .38], [.32, .38], [.53, .23], [.53, .77], [.32, .62], [.15, .62], [.15, .38]],
    [[.68, .38], [.88, .62]], [[.88, .38], [.68, .62]],
  ],
  alerts: [
    [[.13, .72], [.42, .21], [.50, .15], [.58, .21], [.87, .72], [.83, .82], [.17, .82], [.13, .72]],
    [[.50, .37], [.50, .54]], [[.50, .68], [.50, .68]],
  ],
  ar: [
    [[.34, .16], [.16, .16], [.16, .31]], [[.66, .16], [.84, .16], [.84, .31]],
    [[.16, .69], [.16, .84], [.34, .84]], [[.84, .69], [.84, .84], [.66, .84]],
    [[.50, .71], [.50, .32], [.35, .50]], [[.50, .32], [.65, .50]],
  ],
  plus: [[[.24, .50], [.76, .50]], [[.50, .24], [.50, .76]]],
  minus: [[[.24, .50], [.76, .50]]],
  flag: [[[.24, .85], [.24, .16], [.68, .22], [.58, .38], [.69, .52], [.24, .49]]],
  boat: [
    [[.14, .58], [.50, .46], [.86, .58], [.71, .76], [.29, .76], [.14, .58]],
    [[.33, .46], [.33, .30], [.67, .30], [.67, .46]], [[.50, .30], [.50, .18]],
    [[.15, .85], [.33, .89], [.51, .85], [.69, .89], [.85, .85]],
  ],
  camera: [
    [[.14, .38], [.31, .38], [.39, .26], [.60, .26], [.69, .38], [.86, .38], [.86, .75], [.14, .75], [.14, .38]],
    [[.50, .45], [.61, .55], [.50, .66], [.39, .55], [.50, .45]],
  ],
  signal: [
    [[.33, .13], [.67, .13], [.74, .22], [.74, .79], [.67, .87], [.33, .87], [.26, .79], [.26, .22], [.33, .13]],
    [[.5, .31], [.5, .31]], [[.5, .5], [.5, .5]], [[.5, .69], [.5, .69]],
  ],
  stop: [[[.26, .26], [.74, .26], [.74, .74], [.26, .74], [.26, .26]]],
  share: [
    [[.34, .37], [.20, .37], [.20, .83], [.80, .83], [.80, .37], [.66, .37]],
    [[.50, .59], [.50, .16], [.33, .34]], [[.50, .16], [.67, .34]],
  ],
} as const satisfies Record<string, Drawing>;

export type NavigationSymbol = keyof typeof drawings;

export const NavSymbol = memo(function NavSymbol({ name, size = 23, color }: { name: NavigationSymbol; size?: number; color: string }) {
  const weight = Math.max(1.65, size * 0.086);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
    {(drawings[name] as Drawing).flatMap((line, group) => line.slice(1).map((to, index) =>
      <NavStroke key={group + ':' + index} from={line[index]} to={to} size={size} weight={weight} color={color} />))}
  </View>;
});

export function NavStroke({ from, to, size, weight, color }: { from: Point; to: Point; size: number; weight: number; color: string }) {
  const dx = (to[0] - from[0]) * size;
  const dy = (to[1] - from[1]) * size;
  const width = Math.hypot(dx, dy) + weight;
  return <View style={{ position: 'absolute', left: ((from[0] + to[0]) * size - width) / 2, top: ((from[1] + to[1]) * size - weight) / 2,
    width, height: weight, borderRadius: weight / 2, backgroundColor: color, transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }] }} />;
}
