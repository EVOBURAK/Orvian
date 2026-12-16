import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AR_EYE_HEIGHT, type LocalPoint, type ScreenPoint } from '../../services/walkingArGuidance';

// Yaya AR için gerçek 3B ok (16 Aralık 2026, kullanıcı isteği: "ekranda gerçek bir ok olsun, Google Maps'teki gibi").
// Ok, rotanın önündeki birkaç metreyi izleyen, yerden ~35 cm yükselmiş, kalınlığı olan bir gövde + uç: dönüşte kıvrılıp
// yeni sokağı gösterir. Yeni native paket yok (SVG/GL kurulu değil, OTA ile gelsin): her yüz üçgenlere bölünür, her
// üçgen iç içe üç View ile (döndür · ölçekle · döndür; Android View'da kayma/skew yok) ekrana tam oturtulur.
// Ressam algoritması: yerde gölge → görünen yan duvarlar (uzaktan yakına) → beyaz kenar → üst yüz.

export type ArTriangle = { key: string; a: ScreenPoint; b: ScreenPoint; c: ScreenPoint; color: string };
type Project = (point: LocalPoint) => ScreenPoint | undefined;

const LIFT = 0.22;
const THICKNESS = 0.14;
const BODY_WIDTH = 0.95;
const HEAD_WIDTH = 1.9;
const HEAD_LENGTH = 1.55;
const RIM = 0.09;

const TOP = '#2F6BFF';
const RIM_COLOR = '#FFFFFF';
const SHADOW = '#0A123038';
const WALL_DARK = [12, 34, 110];
const WALL_LIGHT = [38, 92, 230];

function heading(a: LocalPoint, b: LocalPoint) {
  return Math.atan2(b.e - a.e, b.n - a.n);
}

function offset(point: LocalPoint, bearing: number, forward: number, side: number, up: number): LocalPoint {
  return {
    e: point.e + Math.sin(bearing) * forward + Math.cos(bearing) * side,
    n: point.n + Math.cos(bearing) * forward - Math.sin(bearing) * side,
    u: up,
  };
}

/** Düz giden ara noktaları at (düz yolda gövde tek parça kalsın; üçgen sayısı ~10 kat azalır). */
function straighten(points: LocalPoint[]): LocalPoint[] {
  if (points.length <= 2) return points;
  const kept: LocalPoint[] = [points[0]];
  for (let i = 1; i + 1 < points.length; i += 1) {
    const turn = Math.abs(((heading(kept[kept.length - 1], points[i]) - heading(points[i], points[i + 1]) + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (turn > 0.07) kept.push(points[i]);
  }
  kept.push(points[points.length - 1]);
  return kept;
}

/** Chaikin yumuşatması: dik dönüş ~2 m yarıçaplı kavise döner (iç kenar kendini kesmez). Uçlar sabit. */
function smooth(points: LocalPoint[], rounds = 2): LocalPoint[] {
  let line = points;
  for (let round = 0; round < rounds && line.length > 2; round += 1) {
    const next: LocalPoint[] = [line[0]];
    for (let i = 0; i + 1 < line.length; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      if (i > 0) next.push({ e: a.e * 0.75 + b.e * 0.25, n: a.n * 0.75 + b.n * 0.25, u: 0 });
      if (i + 2 < line.length) next.push({ e: a.e * 0.25 + b.e * 0.75, n: a.n * 0.25 + b.n * 0.75, u: 0 });
    }
    next.push(line[line.length - 1]);
    line = next;
  }
  return line;
}

/** Okun ana hatları (yerde, sol ve sağ kenar + uç), istenen yükseklik ve kenar payıyla. */
function outline(center: LocalPoint[], headBearing: number, up: number, grow: number, size: number) {
  const left: LocalPoint[] = [];
  const right: LocalPoint[] = [];
  center.forEach((point, index) => {
    const before = center[Math.max(0, index - 1)];
    const after = center[Math.min(center.length - 1, index + 1)];
    const bearing = index === center.length - 1 ? headBearing : heading(before, after);
    // Kuyrukta kenar payı geriye de taşar (beyaz çerçeve kuyruğu da sarsın).
    const back = index === 0 ? -grow : 0;
    left.push(offset(point, bearing, back, -(BODY_WIDTH * size / 2 + grow), up));
    right.push(offset(point, bearing, back, BODY_WIDTH * size / 2 + grow, up));
  });
  const base = center[center.length - 1];
  const head = {
    left: offset(base, headBearing, -grow * 0.6, -(HEAD_WIDTH * size / 2 + grow * 1.6), up),
    right: offset(base, headBearing, -grow * 0.6, HEAD_WIDTH * size / 2 + grow * 1.6, up),
    tip: offset(base, headBearing, HEAD_LENGTH * size + grow * 1.9, 0, up),
  };
  return { left, right, head };
}

function shade(normalBearing: number, toward: number) {
  // Kameraya dönük yüz açık, yana bakan koyu (tek ışık yönü: biraz sağ-öndenmiş gibi).
  const facing = Math.max(0, Math.cos(normalBearing - toward));
  const k = 0.25 + facing * 0.75;
  const rgb = WALL_DARK.map((value, index) => Math.round(value + (WALL_LIGHT[index] - value) * k));
  return 'rgb(' + rgb.join(',') + ')';
}

/**
 * Rota üstündeki ok. `center`: gövdenin yer düzlemindeki orta çizgisi (yakından uzağa, ≥ 2 nokta, ~1 m aralık);
 * uç, son noktadan `headBearing` yönünde uzar. `lift`: ok yerden ne kadar yüksekte; `size`: genişlik/uç ölçeği
 * (pusula oku daha küçük).
 */
export function arrowTriangles(project: Project, rawCenter: LocalPoint[], headBearing: number, prefix: string, lift = LIFT, size = 1): ArTriangle[] {
  if (rawCenter.length < 2) return [];
  const center = smooth(straighten(rawCenter));
  const bottom = lift;
  const top = lift + THICKNESS * size;
  const out: ArTriangle[] = [];
  const walls: Array<ArTriangle & { depth: number }> = [];

  function tri(list: ArTriangle[], key: string, p: LocalPoint, q: LocalPoint, r: LocalPoint, color: string) {
    const a = project(p);
    const b = project(q);
    const c = project(r);
    if (!a || !b || !c) return undefined;
    const item = { key, a, b, c, color };
    list.push(item);
    return item;
  }
  function quad(list: ArTriangle[], key: string, p: LocalPoint, q: LocalPoint, r: LocalPoint, s: LocalPoint, color: string) {
    tri(list, key + 'a', p, q, r, color);
    tri(list, key + 'b', p, r, s, color);
  }
  function face(list: ArTriangle[], key: string, shape: ReturnType<typeof outline>, color: string) {
    for (let i = 0; i + 1 < shape.left.length; i += 1) quad(list, key + i, shape.left[i], shape.right[i], shape.right[i + 1], shape.left[i + 1], color);
    tri(list, key + 'h', shape.head.left, shape.head.tip, shape.head.right, color);
  }
  // Duvar: üst kenar p→q, alt kenar aynı noktalar `bottom` yükseklikte. Dış normal sağa doğruysa `outward` = +1.
  const camera = { e: 0, n: 0, u: AR_EYE_HEIGHT };
  function wall(key: string, p: LocalPoint, q: LocalPoint, outward: 1 | -1) {
    const along = heading(p, q);
    const normal = along + outward * Math.PI / 2;
    const mid = { e: (p.e + q.e) / 2, n: (p.n + q.n) / 2 };
    const toCamera = { e: camera.e - mid.e, n: camera.n - mid.n };
    // Arka yüz: kameraya bakmayan duvar çizilmez.
    if (Math.sin(normal) * toCamera.e + Math.cos(normal) * toCamera.n <= 0) return;
    const color = shade(normal, Math.atan2(toCamera.e, toCamera.n));
    const list: ArTriangle[] = [];
    quad(list, key, p, q, { ...q, u: bottom }, { ...p, u: bottom }, color);
    for (const item of list) walls.push({ ...item, depth: (item.a.z + item.b.z + item.c.z) / 3 });
  }

  const lid = outline(center, headBearing, top, 0, size);
  // Yerde yumuşak gölge (ok havada durduğu belli olsun).
  face(out, prefix + 's', outline(center, headBearing, 0, 0.05, size), SHADOW);
  // Yan duvarlar: sol kenar ileri giderken dışa sol (-1), sağ kenar dışa sağ (+1); uç kenarları ve kuyruk kapağı.
  for (let i = 0; i + 1 < lid.left.length; i += 1) {
    wall(prefix + 'wl' + i, lid.left[i], lid.left[i + 1], -1);
    wall(prefix + 'wr' + i, lid.right[i + 1], lid.right[i], -1);
  }
  const last = lid.left.length - 1;
  wall(prefix + 'wt', lid.right[0], lid.left[0], -1);
  wall(prefix + 'whl', lid.head.left, lid.head.tip, -1);
  wall(prefix + 'whr', lid.head.tip, lid.head.right, -1);
  wall(prefix + 'wbl', lid.left[last], lid.head.left, -1);
  wall(prefix + 'wbr', lid.head.right, lid.right[last], -1);
  walls.sort((x, y) => y.depth - x.depth);
  for (const item of walls) out.push(item);
  // Beyaz kenar (biraz büyük beyaz ok) ve üstünde mavi yüz.
  face(out, prefix + 'r', outline(center, headBearing, top, RIM * size, size), RIM_COLOR);
  face(out, prefix + 't', lid, TOP);
  return out;
}

const UNIT = 100;

/** Üçgeni ekrana oturtan dönüşüm: M = R(φ) · diag(sx, sy) · R(θ), M'nin sütunları b−a ve c−a (birim dik üçgenden). */
function placement(triangle: ArTriangle) {
  const { a, b, c } = triangle;
  // Komşu üçgenler arasında saç teli boşluk kalmasın: ağırlık merkezinden ~1 px büyüt.
  const cx = (a.x + b.x + c.x) / 3;
  const cy = (a.y + b.y + c.y) / 3;
  const grow = (point: ScreenPoint) => {
    const dx = point.x - cx;
    const dy = point.y - cy;
    const length = Math.hypot(dx, dy) || 1;
    return { x: point.x + dx / length * 1.1, y: point.y + dy / length * 1.1 };
  };
  const pa = grow(a);
  const pb = grow(b);
  const pc = grow(c);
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
  return { x: pa.x, y: pa.y, phi: (a2 + a1) / 2, sx: (q + r) / UNIT, sy: (q - r) / UNIT, theta: (a2 - a1) / 2 };
}

export const ArrowMesh = memo(function ArrowMesh({ triangles, limit }: { triangles: ArTriangle[]; limit: number }) {
  return <>
    {triangles.map((triangle) => {
      const { a, b, c } = triangle;
      // Çok büyük (kameraya çok yakın) üçgen çizilmez; ekranı kaplayıp gerisini örtmesin.
      if ([a, b, c].some((point) => Math.abs(point.x) > limit || Math.abs(point.y) > limit)) return null;
      const place = placement(triangle);
      if (!Number.isFinite(place.sx) || !Number.isFinite(place.sy)) return null;
      return <View key={triangle.key} style={[styles.anchor, { left: place.x, top: place.y, transform: [{ rotate: place.phi + 'rad' }] }]}>
        <View style={[styles.anchor, { transform: [{ scaleX: place.sx }, { scaleY: place.sy || 0.0001 }] }]}>
          <View style={[styles.anchor, { transform: [{ rotate: place.theta + 'rad' }] }]}>
            <View style={[styles.triangle, { borderTopColor: triangle.color }]} />
          </View>
        </View>
      </View>;
    })}
  </>;
});

const styles = StyleSheet.create({
  // Boyutu 0: dönüşümler sol üst köşe (= üçgenin a köşesi) etrafında uygulanır.
  anchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  // Kenarlık hilesi: üst kenarlık rengi + sağ kenarlık saydam → köşeleri (0,0), (U,0), (0,U) olan dik üçgen.
  triangle: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, borderTopWidth: UNIT, borderRightWidth: UNIT, borderRightColor: 'transparent' },
});
