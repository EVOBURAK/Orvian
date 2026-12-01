import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Glyph } from './navFormat';

/*
 * KAVŞAK ÇİZİMİ — ikon yerine manevranın kendisi: gelen yol (alttan), kavşak noktası, gidilecek kol ve ok ucu;
 * diğer kollar soluk. Dönel kavşakta halka + çıkış kolu + çıkış numarası. SVG paketi olmadan, döndürülmüş
 * yuvarlak çubuklarla çizilir (transformOrigin: alt kenar).
 */
type Props = { glyph: Glyph; size: number; color: string; ghostColor: string };

export const ManeuverGlyph = memo(function ManeuverGlyph({ glyph, size, color, ghostColor }: Props) {
  if (glyph.kind === 'icon') {
    return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={glyph.icon} size={size * 0.72} color={color} />
    </View>;
  }
  const stroke = Math.max(5, Math.round(size * 0.14));
  if (glyph.kind === 'roundabout') {
    const ring = size * 0.46;
    const center = { x: size / 2, y: size * 0.5 };
    // Sağdan akan trafik (saat yönünün tersi): 1. çıkış sağ, 2. düz, 3. sol, 4+ geriye doğru.
    const exit = glyph.exit ?? 2;
    const angle = Math.max(-150, 90 - (exit - 1) * 90);
    const arm = size * 0.3;
    return <View style={{ width: size, height: size }} accessible={false}>
      <Bar x={center.x} y={size} length={size - center.y - ring / 2 + stroke / 2} angle={0} stroke={stroke} color={color} />
      <View style={{ position: 'absolute', left: center.x - ring / 2, top: center.y - ring / 2, width: ring, height: ring, borderRadius: ring / 2,
        borderWidth: stroke * 0.8, borderColor: color }} />
      <Arm from={pointOnRing(center, ring / 2, angle)} angle={angle} length={arm} stroke={stroke} color={color} head={size * 0.3} />
      {glyph.exit ? <Text style={[styles.exit, { left: center.x - 12, top: center.y - 11, color }]}>{glyph.exit}</Text> : null}
    </View>;
  }
  const junction = { x: size / 2, y: size * 0.6 };
  const arm = size * 0.32;
  const head = size * 0.34;
  return <View style={{ width: size, height: size }} accessible={false}>
    {glyph.ghost?.map((angle) => <Arm key={angle} from={junction} angle={angle} length={arm + head * 0.3} stroke={stroke * 0.85} color={ghostColor} />)}
    <Bar x={junction.x} y={size} length={size - junction.y} angle={0} stroke={stroke} color={color} />
    <View style={{ position: 'absolute', left: junction.x - stroke / 2, top: junction.y - stroke / 2, width: stroke, height: stroke, borderRadius: stroke / 2, backgroundColor: color }} />
    <Arm from={junction} angle={glyph.angle} length={arm} stroke={stroke} color={color} head={head} />
  </View>;
});

function pointOnRing(center: { x: number; y: number }, radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  return { x: center.x + radius * Math.sin(radians), y: center.y - radius * Math.cos(radians) };
}

/** Alt ucu (x, y) noktasında duran, `angle` kadar dönmüş yuvarlak çubuk. */
function Bar({ x, y, length, angle, stroke, color }: { x: number; y: number; length: number; angle: number; stroke: number; color: string }) {
  return <View style={{ position: 'absolute', left: x - stroke / 2, top: y - length, width: stroke, height: length, borderRadius: stroke / 2,
    backgroundColor: color, transformOrigin: 'bottom', transform: [{ rotate: angle + 'deg' }] }} />;
}

/** Kavşaktan çıkan kol; `head` verilirse ucunda ok başı. */
function Arm({ from, angle, length, stroke, color, head }: { from: { x: number; y: number }; angle: number; length: number; stroke: number; color: string; head?: number }) {
  const tip = pointOnRing(from, length, angle);
  return <>
    <Bar x={from.x} y={from.y} length={length} angle={angle} stroke={stroke} color={color} />
    {head ? <View style={{ position: 'absolute', left: tip.x - head / 2, top: tip.y - head / 2, width: head, height: head, alignItems: 'center', justifyContent: 'center',
      transform: [{ rotate: angle + 'deg' }] }}>
      <Ionicons name="caret-up" size={head} color={color} style={{ marginTop: -head * 0.28 }} />
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  exit: { position: 'absolute', width: 24, textAlign: 'center', fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
