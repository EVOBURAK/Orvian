import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { NavStroke as Stroke, NavSymbol } from './NavSymbol';
import type { Glyph } from './navFormat';

import { tx } from '../../i18n';
type Props = { glyph: Glyph; size: number; color: string; ghostColor: string };
type Point = readonly [x: number, y: number];

const pivot: Point = [0.5, 0.54];
const turnStart: Point = [0.5, 0.88];
const uTurn: readonly Point[] = [
  [0.71, 0.88], [0.71, 0.39], [0.69, 0.30], [0.63, 0.23], [0.54, 0.20],
  [0.44, 0.20], [0.35, 0.23], [0.29, 0.30], [0.27, 0.39], [0.27, 0.72],
];

export const ManeuverGlyph = memo(function ManeuverGlyph({ glyph, size, ...tones }: Props) {
  // Ok, View dolgusuyla çizilir: sabitlenmezse karanlık temada beyaz ok koyulaşır.
  const color = pin(tones.color);
  const ghostColor = pin(tones.ghostColor);
  const weight = Math.max(2.25, size * 0.105);
  // Yolun gerçek yönü: Arapça düzende de aynalanmaz.
  const box = [styles.box, { width: size, height: size, direction: 'ltr' as const }];
  // Sağdan akan trafikte çizim döner kavşağı ve çıkış sırasını gösterir. Yolun gerçek geometrisi çıkış sayısından çıkarılamaz.
  if (glyph.kind === 'roundabout') {
    const ring = size * 0.49;
    const tip: Point = [0.83, 0.17];
    const exit = Number.isFinite(glyph.exit) && glyph.exit! > 0 ? glyph.exit : undefined;
    return <View style={box} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Stroke from={[0.5, 0.87]} to={[0.5, 0.72]} size={size} weight={weight} color={color} />
      <View style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2, borderColor: color, borderWidth: weight }]} />
      <Stroke from={[0.66, 0.34]} to={tip} size={size} weight={weight} color={color} />
      <ArrowHead tip={tip} angle={45} length={0.15} size={size} weight={weight} color={color} />
      {exit ? <Text allowFontScaling={false} style={[styles.exit, { color, fontSize: size * 0.205, lineHeight: size * 0.27 }]}>{tx(exit)}</Text> : null}
    </View>;
  }
  if (glyph.kind === 'icon' && glyph.icon !== 'return-down-back') {
    return <View style={box} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <NavSymbol name={glyph.icon === 'flag' || glyph.icon === 'boat' ? glyph.icon : 'compass'} size={size * 0.86} color={color} />
    </View>;
  }
  if (glyph.kind === 'icon') {
    return <View style={box} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {uTurn.slice(1).map((point, index) => <Stroke key={index} from={uTurn[index]} to={point} size={size} weight={weight} color={color} />)}
      <ArrowHead tip={uTurn[uTurn.length - 1]} angle={180} length={0.18} size={size} weight={weight} color={color} />
    </View>;
  }
  const angle = glyph.angle;
  const tip = pointAt(pivot, angle, Math.abs(angle) < 50 ? 0.38 : 0.34);
  return <View style={box} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {ghostColor !== 'transparent' && glyph.ghost?.map((branch) =>
      <Stroke key={branch} from={pivot} to={pointAt(pivot, branch, 0.34)} size={size} weight={weight * 0.64} color={ghostColor} />)}
    <Stroke from={turnStart} to={pivot} size={size} weight={weight} color={color} />
    <Stroke from={pivot} to={tip} size={size} weight={weight} color={color} />
    <ArrowHead tip={tip} angle={angle} length={0.2} size={size} weight={weight} color={color} />
  </View>;
});

function pointAt([x, y]: Point, angle: number, distance: number): Point {
  const radians = angle * Math.PI / 180;
  return [x + Math.sin(radians) * distance, y - Math.cos(radians) * distance];
}

function ArrowHead({ tip, angle, length, size, weight, color }: { tip: Point; angle: number; length: number; size: number; weight: number; color: string }) {
  return <>
    <Stroke from={pointAt(tip, angle - 135, length)} to={tip} size={size} weight={weight} color={color} />
    <Stroke from={pointAt(tip, angle + 135, length)} to={tip} size={size} weight={weight} color={color} />
  </>;
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute' },
  exit: { textAlign: 'center', includeFontPadding: false, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
