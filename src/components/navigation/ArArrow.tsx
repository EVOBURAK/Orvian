import { memo } from 'react';
import { View } from 'react-native';
import { PinnedStyles } from '../../appearance/pinned';
import type { ArTriangle } from '../../services/walkingArGuidance';

// Yaya AR'daki 3B okun çizimi (hesabı services/walkingArGuidance.ts `arrowTriangles`). SVG/GL kurulu değil: her üçgen iç içe
// iki View ile ekrana oturtulur (Android View'da kayma/skew yok, dönüşüm "döndür · ölçekle · döndür" diye ikiye ayrılır).
// Yalnız `transform` değişir: `left`/`top` her karede bütün ekranın yerleşimini yeniden hesaplatıyordu.

const UNIT = 100;

/** Üçgeni ekrana oturtan dönüşüm: M = R(φ) · diag(sx, sy) · R(θ), M'nin sütunları b−a ve c−a (birim dik üçgenden). */
function placement({ a, b, c, soft }: ArTriangle) {
  // Komşu üçgenler arasında saç teli boşluk kalmasın: ağırlık merkezinden ~1 px büyüt.
  const cx = (a.x + b.x + c.x) / 3;
  const cy = (a.y + b.y + c.y) / 3;
  const grow = (point: { x: number; y: number }) => {
    const dx = point.x - cx;
    const dy = point.y - cy;
    const k = soft ? 1 : 1 + 1.1 / (Math.hypot(dx, dy) || 1);
    return { x: cx + dx * k, y: cy + dy * k };
  };
  const pa = grow(a);
  let pb = grow(b);
  let pc = grow(c);
  // Ters dizilişte ölçek eksi çıkar, Android onu 3B dönüşe çevirir; köşe sırası düzeltilir.
  if ((pb.x - pa.x) * (pc.y - pa.y) < (pb.y - pa.y) * (pc.x - pa.x)) [pb, pc] = [pc, pb];
  const m00 = pb.x - pa.x;
  const m10 = pb.y - pa.y;
  const m01 = pc.x - pa.x;
  const m11 = pc.y - pa.y;
  const e = (m00 + m11) / 2;
  const f = (m00 - m11) / 2;
  const g = (m10 + m01) / 2;
  const h = (m10 - m01) / 2;
  const q = Math.hypot(e, h);
  const r = Math.hypot(f, g);
  const a1 = Math.atan2(g, f);
  const a2 = Math.atan2(h, e);
  return { x: pa.x, y: pa.y, phi: (a2 + a1) / 2, sx: (q + r) / UNIT, sy: Math.max(0.0001, (q - r) / UNIT), theta: (a2 - a1) / 2 };
}

/** Üçgenlerin noktaları ekranın ortasına göredir: bu bileşen ortada, 0 boyutlu bir kutunun içinde durur. */
export const ArrowMesh = memo(function ArrowMesh({ triangles, limit }: { triangles: ArTriangle[]; limit: number }) {
  return <>
    {triangles.map((triangle) => {
      // Çok büyük (kameraya çok yakın) üçgen çizilmez; ekranı kaplayıp gerisini örtmesin.
      if ([triangle.a, triangle.b, triangle.c].some((point) => !(Math.abs(point.x) < limit && Math.abs(point.y) < limit))) return null;
      const place = placement(triangle);
      return <View key={triangle.key} style={[styles.anchor, {
        transform: [{ translateX: place.x }, { translateY: place.y }, { rotate: place.phi + 'rad' }, { scaleX: place.sx }, { scaleY: place.sy }],
      }]}>
        <View style={[styles.triangle, { borderTopColor: triangle.color, transform: [{ rotate: place.theta + 'rad' }] }]} />
      </View>;
    })}
  </>;
});

const styles = PinnedStyles.create({
  // Boyutu 0: dönüşümler üçgenin a köşesi etrafında uygulanır.
  anchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  // Kenarlık hilesi: üst kenarlık rengi + sağ kenarlık saydam → köşeleri (0,0), (U,0), (0,U) olan dik üçgen.
  triangle: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, borderTopWidth: UNIT, borderRightWidth: UNIT, borderRightColor: 'transparent',
    transformOrigin: [0, 0, 0] },
});
