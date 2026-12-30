/*
 * ARAÇ GÖVDELERİ (30 Aralık 2026, kullanıcı isteği: "farklı model araçlarda tasarla"): üstten görünen dokuz gövde, tek çizim kaynağı.
 * Her gövde iki katmandır: `paint` boyanan yüzey (düz renk), `detail` üstündeki her şey (cam, ışık, gölge, lastik; renksiz).
 * Renk böylece çalışırken verilir: harita sayfası SVG'yi seçilen renkle çizer, React Native tarafı aynı çizimin iki PNG'sini üst üste koyup
 * boyayı `tintColor` ile renklendirir (scripts/build-car-bodies.mjs). Çizim 180×180 alanda, burnu yukarı, ortası 90.
 */
export type CarBody = 'hatchback' | 'sedan' | 'station' | 'suv' | 'pikap' | 'minivan' | 'spor' | 'karavan' | 'motosiklet';

const n = (value: number) => Math.round(value * 10) / 10;
type Curve = readonly [number, number, number, number, number, number];
/** Sağ yarısı verilen kapalı eğri: ortadan başlar, sağdan aşağı iner; sol yarı aynadır. x merkezden uzaklık. */
function sym(start: readonly [number, number], curves: readonly Curve[]) {
  const right = curves.map(([a, b, c, d, e, f]) => `C${n(90 + a)} ${n(b)} ${n(90 + c)} ${n(d)} ${n(90 + e)} ${n(f)}`).join('');
  let left = '';
  for (let i = curves.length - 1; i >= 0; i -= 1) {
    const [a, b, c, d] = curves[i];
    const [x, y] = i ? [curves[i - 1][4], curves[i - 1][5]] : start;
    left += `C${n(90 - c)} ${n(d)} ${n(90 - a)} ${n(b)} ${n(90 - x)} ${n(y)}`;
  }
  return `M${n(90 + start[0])} ${n(start[1])}${right}L${n(90 - curves[curves.length - 1][4])} ${n(curves[curves.length - 1][5])}${left}Z`;
}
/** Köşeleri yumuşak yamuk: üstte `a`, altta `b` yarı genişlik; kenarlar `bow` kadar dışa bombeli. */
function panel(top: number, a: number, bottom: number, b: number, r = 5, bowTop = 0, bowBottom = 0) {
  return sym([0, top - bowTop], [
    [a * 0.6, top - bowTop, a - r, top - bowTop * 0.3, a - r * 0.4, top + r * 0.35],
    [a, top + r * 0.6, a + (b - a) * 0.06, top + r, a + (b - a) * 0.12, top + r * 1.6],
    [a + (b - a) * 0.4, top + (bottom - top) * 0.4, a + (b - a) * 0.7, top + (bottom - top) * 0.7, b, bottom - r],
    [b, bottom - r * 0.2, b - r * 0.4, bottom, b - r, bottom + bowBottom * 0.35],
    [b * 0.6, bottom + bowBottom, b * 0.3, bottom + bowBottom, 0, bottom + bowBottom],
  ]);
}
/** Sağdaki parça ve soldaki aynası. */
const both = (part: string) => `${part}<g transform="matrix(-1 0 0 1 180 0)">${part}</g>`;
const path = (d: string, attrs: string) => `<path d="${d}" ${attrs}/>`;
const line = (d: string, color: string, width: number, opacity: number) => path(d, `fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round"`);

export const carDefs = '<defs>'
  // Yanlar koyu, omuz çizgisi aydınlık: gövde yuvarlak görünür.
  + '<linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".07" stop-color="#000" stop-opacity=".12"/><stop offset=".12" stop-color="#fff" stop-opacity=".34"/><stop offset=".2" stop-color="#fff" stop-opacity=".04"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset=".86" stop-color="#000" stop-opacity=".16"/><stop offset=".91" stop-color="#fff" stop-opacity=".2"/><stop offset=".95" stop-color="#000" stop-opacity=".24"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>'
  + '<linearGradient id="v" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".05" stop-color="#fff" stop-opacity=".14"/><stop offset=".3" stop-color="#fff" stop-opacity=".05"/><stop offset=".7" stop-color="#000" stop-opacity=".06"/><stop offset=".94" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>'
  + '<linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#3B4858"/><stop offset=".45" stop-color="#1A2330"/><stop offset="1" stop-color="#0A0F17"/></linearGradient>'
  + '<linearGradient id="r" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".3" stop-color="#fff" stop-opacity=".1"/><stop offset=".65" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>'
  + '<linearGradient id="h" x1="0" x2="1" y1="1" y2="0"><stop offset="0" stop-color="#FFF3CF"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>'
  + '<linearGradient id="t" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FF5A4E"/><stop offset="1" stop-color="#B30E14"/></linearGradient>'
  + '<linearGradient id="k" x1="0" x2="1"><stop offset="0" stop-color="#3A4049"/><stop offset="1" stop-color="#0D1015"/></linearGradient>'
  + '</defs>';

type Shape = { paint: string; detail: string };
type Spec = {
  /** Burun ve kuyruk, yarı genişlik. */
  y0: number; y1: number; w: number;
  /** Ön ve arka köşenin yuvarlaklığı; `noseX` burnun düz kısmının yarı genişliği. */
  nose: number; tail: number; noseX?: number; tailX?: number;
  /** Ön cam: alt kenar (kaputa bakan), üst kenar (tavana bakan) ve yarı genişlikleri. */
  front: [number, number, number, number];
  /** Tavan: üst, alt, yarı genişlik. */
  roof: [number, number, number];
  /** Arka cam: tavana bakan kenar, bagaja bakan kenar ve yarı genişlikleri. Yoksa düz arka (minivan). */
  rear?: [number, number, number, number];
  wheels: [number, number]; wheel?: number;
  mirror: number;
  /** Yan camların başladığı ve bittiği yer, orta direkler. */
  side: [number, number]; pillars: number[];
  extra?: string;
};

function car({ y0, y1, w, nose, tail, noseX = w * 0.5, tailX = w * 0.62, front, roof, rear, wheels, wheel = 22, mirror, side, pillars, extra = '' }: Spec): Shape {
  const body = sym([0, y0], [
    [noseX * 0.6, y0, noseX, y0 + 0.4, noseX + (w - noseX) * 0.35, y0 + nose * 0.22],
    [w * 0.88, y0 + nose * 0.42, w * 0.97, y0 + nose * 0.75, w * 0.985, y0 + nose * 1.25],
    [w, y0 + nose * 2, w * 0.985, y0 + (y1 - y0) * 0.36, w * 0.975, y0 + (y1 - y0) * 0.5],
    [w * 0.985, y0 + (y1 - y0) * 0.66, w, y1 - tail * 2, w * 0.985, y1 - tail * 1.1],
    [w * 0.97, y1 - tail * 0.5, tailX + (w - tailX) * 0.55, y1 - tail * 0.05, tailX, y1],
    [tailX * 0.6, y1 + 0.8, tailX * 0.3, y1 + 0.8, 0, y1 + 0.8],
  ]);
  const mirrorShape = `M${n(90 + w - 3)} ${mirror}c4-1.6 9-1 11.6 1.2c1.4 1.4 1 4.2-.8 4.6c-3.6.4-7.6 0-10.8-1.4z`;
  const [frontBase, frontBaseW, frontTop, frontTopW] = front;
  const [roofTop, roofBottom, roofW] = roof;
  const roofPath = panel(roofTop, roofW, roofBottom, roofW, 6, 1.6, 1);
  const sideWindow = `M${n(90 + roofW + 2.4)} ${side[0] + 6}C${n(90 + w * 0.84)} ${side[0]} ${n(90 + w * 0.87)} ${side[0] + 4} ${n(90 + w * 0.87)} ${side[0] + 14}`
    + `C${n(90 + w * 0.88)} ${n((side[0] + side[1]) / 2)} ${n(90 + w * 0.88)} ${side[1] - 18} ${n(90 + w * 0.83)} ${side[1] - 6}C${n(90 + w * 0.79)} ${side[1]} ${n(90 + roofW + 3)} ${side[1] - 1} ${n(90 + roofW + 2.6)} ${side[1] - 8}Z`;
  const wheelsShape = wheels.map((y) => `<rect x="${n(90 + w - 2)}" y="${y - wheel / 2}" width="4.6" height="${wheel}" rx="2.1" fill="url(#k)"/>`).join('');
  const light = `M${n(90 + noseX * 0.86)} ${n(y0 + 3.2)}C${n(90 + w * 0.7)} ${n(y0 + 3.4)} ${n(90 + w * 0.88)} ${n(y0 + nose * 0.52)} ${n(90 + w * 0.94)} ${n(y0 + nose * 0.98)}`
    + `C${n(90 + w * 0.82)} ${n(y0 + nose * 0.92)} ${n(90 + w * 0.66)} ${n(y0 + nose * 0.62)} ${n(90 + noseX * 0.86)} ${n(y0 + 3.2)}Z`;
  const back = `M${n(90 + w * 0.5)} ${n(y1 - 5.4)}C${n(90 + w * 0.7)} ${n(y1 - 6.4)} ${n(90 + w * 0.86)} ${n(y1 - tail * 0.7)} ${n(90 + w * 0.94)} ${n(y1 - tail * 1.12)}`
    + `C${n(90 + w * 0.93)} ${n(y1 - tail * 0.5)} ${n(90 + w * 0.78)} ${n(y1 - 1.6)} ${n(90 + w * 0.52)} ${n(y1 - 1.4)}Z`;
  const glassEdge = 'fill="url(#g)" stroke="#05070B" stroke-width="1.6" stroke-linejoin="round"';
  return {
    paint: path(body, '') + both(path(mirrorShape, '')),
    detail: both(wheelsShape)
      + path(body, 'fill="url(#s)"') + path(body, 'fill="url(#v)"') + line(body, '#000', 0.9, 0.45)
      + both(path(mirrorShape, 'fill="#000" fill-opacity=".16"') + line(`M${n(90 + w + 0.5)} ${mirror + 0.6}c3-.8 5.4-.4 7 .8`, '#fff', 1, 0.6))
      // Kaput çizgileri ve cam altındaki karanlık aralık.
      + both(line(`M${n(90 + noseX * 0.72)} ${n(y0 + 7)}C${n(90 + noseX * 0.86)} ${n(y0 + (frontBase - y0) * 0.45)} ${n(90 + frontBaseW * 0.78)} ${n(frontBase - 9)} ${n(90 + frontBaseW * 0.84)} ${n(frontBase - 5)}`, '#fff', 1.1, 0.42)
        + line(`M${n(90 + noseX * 0.72 + 1.3)} ${n(y0 + 7.4)}C${n(90 + noseX * 0.86 + 1.5)} ${n(y0 + (frontBase - y0) * 0.45)} ${n(90 + frontBaseW * 0.78 + 1.6)} ${n(frontBase - 9)} ${n(90 + frontBaseW * 0.84 + 1.6)} ${n(frontBase - 5)}`, '#000', 1.1, 0.24))
      + both(path(sideWindow, glassEdge) + pillars.map((y) => line(`M${n(90 + roofW + 2)} ${y}L${n(90 + w * 0.88)} ${y + 1.5}`, '#05070B', 2, 1)).join('')
        + line(`M${n(90 + w * 0.905)} ${side[0] + 4}C${n(90 + w * 0.93)} ${n((side[0] + side[1]) / 2)} ${n(90 + w * 0.93)} ${side[1] - 16} ${n(90 + w * 0.88)} ${side[1] - 2}`, '#fff', 0.9, 0.34))
      + path(panel(frontBase, frontBaseW, frontTop, frontTopW, 5, 5, -1.2), glassEdge)
      + path(`M${n(90 - frontBaseW * 0.78)} ${n(frontBase + 0.6)}L${n(90 - frontBaseW * 0.1)} ${n(frontBase - 3)}L${n(90 - frontTopW * 0.42)} ${n(frontTop - 3)}L${n(90 - frontTopW * 0.78)} ${n(frontTop - 3)}Z`, 'fill="#fff" fill-opacity=".11"')
      + (rear ? path(panel(rear[0], rear[1], rear[2], rear[3], 5, -1.2, 3), glassEdge)
        + path(`M${n(90 + rear[1] * 0.2)} ${rear[0] + 2.4}L${n(90 + rear[1] * 0.62)} ${rear[0] + 2.4}L${n(90 + rear[3] * 0.72)} ${rear[2] - 1}L${n(90 + rear[3] * 0.3)} ${rear[2]}Z`, 'fill="#fff" fill-opacity=".07"') : '')
      + path(roofPath, 'fill="url(#r)"') + line(roofPath, '#000', 1.5, 0.28)
      + line(`M${n(90 - roofW + 1.4)} ${roofBottom - 9}L${n(90 - roofW + 1.4)} ${roofTop + 9}Q${n(90 - roofW + 1.6)} ${roofTop + 1.6} ${n(90 - roofW + 8)} ${roofTop + 0.6}Q90 ${roofTop - 1.6} ${n(90 + roofW - 7)} ${roofTop + 0.8}`, '#fff', 1.1, 0.62)
      + both(path(light, 'fill="url(#h)" stroke="#1A2230" stroke-opacity=".55" stroke-width=".8"') + path(back, 'fill="url(#t)" stroke="#3A0508" stroke-opacity=".6" stroke-width=".7"')
        + line(`M${n(90 + w * 0.6)} ${n(y1 - 4.6)}Q${n(90 + w * 0.78)} ${n(y1 - 5.4)} ${n(90 + w * 0.88)} ${n(y1 - tail * 0.86)}`, '#FFB9AE', 0.8, 0.75))
      + extra,
  };
}

/** Tavan rayı (SUV, station). */
const rails = (x: number, top: number, bottom: number) => both(line(`M${90 + x} ${top}L${90 + x} ${bottom}`, '#0B0E13', 2.6, 0.85) + line(`M${90 + x - 0.5} ${top + 1}L${90 + x - 0.5} ${bottom - 1}`, '#C9D1DB', 1, 0.9));
const seam = (y: number, half: number, bow = 2) => line(`M${90 - half} ${y}Q90 ${y + bow} ${90 + half} ${y}`, '#000', 1, 0.34) + line(`M${90 - half} ${y + 1.2}Q90 ${y + 1.2 + bow} ${90 + half} ${y + 1.2}`, '#fff', 0.8, 0.3);

function pickup(): Shape {
  const base = car({ y0: 13, y1: 167, w: 34.5, nose: 15, tail: 7, noseX: 21, tailX: 29, front: [50, 27, 68, 22.5], roof: [68, 92, 22.5], rear: [92, 22.5, 99, 25],
    wheels: [41, 136], wheel: 26, mirror: 52, side: [53, 98], pillars: [80] });
  const bed = panel(105, 28.5, 160, 28.5, 3.5);
  return { paint: base.paint, detail: base.detail
    + path(bed, 'fill="#20252D"') + line(bed, '#05070B', 1.8, 0.9)
    + [-21, -14, -7, 0, 7, 14, 21].map((x) => line(`M${90 + x} 109L${90 + x} 157`, '#000', 1.4, 0.45) + line(`M${91.6 + x} 109L${91.6 + x} 157`, '#fff', 0.8, 0.12)).join('')
    + both('<rect x="113" y="128" width="6.5" height="17" rx="3" fill="#11151B"/>')
    + line('M63 104.4Q90 103 117 104.4', '#fff', 1, 0.45) + line('M63 163.6L117 163.6', '#000', 1, 0.4) };
}

function camper(): Shape {
  const base = car({ y0: 11, y1: 169, w: 35.5, nose: 14, tail: 5, noseX: 23, tailX: 32, front: [27, 30, 45, 27], roof: [45, 166, 32],
    wheels: [38, 137], wheel: 24, mirror: 31, side: [32, 52], pillars: [] });
  const box = panel(47, 34, 166, 34, 6, 2);
  return { paint: base.paint, detail: base.detail
    // Yaşam bölümü: açık renk üst, iki yanında boya şeridi, tavan penceresi, güneş paneli ve klima.
    + path(box, 'fill="#F3F5F7"') + path(box, 'fill="url(#s)" fill-opacity=".55"') + line(box, '#000', 1, 0.4)
    + '<rect x="72" y="56" width="36" height="22" rx="4" fill="url(#g)" stroke="#8A94A3" stroke-width="1.6"/><path d="M76 74L92 59L99 59L83 75Z" fill="#fff" fill-opacity=".13"/>'
    + '<rect x="66" y="86" width="48" height="36" rx="2.6" fill="#142B52" stroke="#AEB7C4" stroke-width="1.6"/>'
    + [78, 90, 102].map((x) => line(`M${x} 87L${x} 121`, '#7FA2DC', 0.7, 0.75)).join('') + [95, 104, 113].map((y) => line(`M67 ${y}L113 ${y}`, '#7FA2DC', 0.7, 0.75)).join('')
    + '<path d="M68 119L98 88L108 88L78 120Z" fill="#fff" fill-opacity=".1"/>'
    + '<rect x="77" y="131" width="26" height="22" rx="5" fill="#E2E6EB" stroke="#9AA4B2" stroke-width="1.4"/><circle cx="90" cy="142" r="7" fill="#C3CAD3" stroke="#8A94A3" stroke-width="1"/>'
    + [0, 45, 90, 135].map((a) => `<path d="M83.6 142L96.4 142" stroke="#7D8795" stroke-width=".9" transform="rotate(${a} 90 142)"/>`).join('') };
}

function motorcycle(): Shape {
  const tank = sym([0, 70], [[6, 70, 11, 74, 11.5, 82], [12, 90, 8, 97, 5.5, 101], [3, 102.5, 1.5, 102.5, 0, 102.5]]);
  const nose = sym([0, 44], [[4, 44, 7.5, 49, 8.5, 57], [9, 62, 6, 66, 0, 67]]);
  const tail = sym([0, 122], [[5, 122, 7, 126, 6.5, 133], [6, 140, 3.4, 145, 0, 146]]);
  const seat = sym([0, 99], [[5, 99, 8.5, 102, 8.5, 110], [8.5, 118, 7, 126, 5, 129], [3, 130.5, 1.5, 130.5, 0, 130.5]]);
  const fender = sym([0, 27], [[4, 27, 5.6, 31, 5.8, 38], [5.8, 44, 3, 47, 0, 47]]);
  const wheel = (y: number) => `<rect x="85.4" y="${y - 17}" width="9.2" height="34" rx="4.6" fill="url(#k)"/>` + line(`M88 ${y - 12}L88 ${y + 12}`, '#fff', 1, 0.16);
  // Otomobiller kadar yer kaplasın diye büyütülür; haritada ince kalıp seçilmiyordu.
  const grown = (art: string) => `<g transform="translate(90 90) scale(1.34 1.1) translate(-90 -90)">${art}</g>`;
  return {
    paint: grown([tank, nose, tail, fender].map((shape) => path(shape, '')).join('')),
    detail: grown(wheel(32) + wheel(146)
      + [fender, nose, tail, tank].map((shape) => path(shape, 'fill="url(#s)"') + path(shape, 'fill="url(#v)" fill-opacity=".8"') + line(shape, '#000', 0.9, 0.55)).join('')
      // Gidon, eller hizasında kollar, aynalar, ön cam ve motor bloğu.
      + both(line('M92 64Q104 62 112 69', '#12161C', 3.4, 1) + line('M107 65.4L114 70.4', '#2D343E', 5.2, 1) + line('M101 62.6L108 53', '#12161C', 1.6, 1)
        + '<ellipse cx="110" cy="51.6" rx="5" ry="3.2" fill="#1A212B" stroke="#05070B" stroke-width="1"/><path d="M107 51a4 2.2 0 0 1 5-1.2" stroke="#fff" stroke-opacity=".5" fill="none"/>'
        + '<rect x="100" y="86" width="7.5" height="19" rx="3.4" fill="url(#k)" stroke="#05070B" stroke-width=".8"/>' + line('M104 89L104 102', '#C9D1DB', 1.2, 0.5)
        + line('M101 118L106 142', '#8B949F', 3.6, 1) + line('M101.6 118L106.6 142', '#fff', 1, 0.5))
      + path(sym([0, 51], [[4.6, 51, 7, 55, 7.4, 60], [5, 63, 2, 64, 0, 64]]), 'fill="url(#g)" stroke="#05070B" stroke-width="1"')
      + path(seat, 'fill="#1B2028" stroke="#05070B" stroke-width="1"') + line('M85 104Q86 115 87.4 125', '#fff', 1, 0.24)
      + line('M84 74Q82 84 85 95', '#fff', 1.6, 0.6)
      + '<ellipse cx="90" cy="46.4" rx="4" ry="2" fill="url(#h)"/><rect x="86" y="142.6" width="8" height="3.2" rx="1.6" fill="url(#t)"/>'),
  };
}

export const carBodies: Record<CarBody, { label: string } & Shape> = {
  hatchback: { label: 'Hatchback', ...car({ y0: 24, y1: 156, w: 32.5, nose: 17, tail: 12, front: [57, 27, 76, 21], roof: [76, 126, 21], rear: [127, 21, 143, 25],
    wheels: [49, 131], mirror: 61, side: [60, 134], pillars: [99], extra: seam(148.6, 18, 1.6) }) },
  sedan: { label: 'Sedan', ...car({ y0: 16, y1: 164, w: 32.5, nose: 18, tail: 14, front: [53, 27.5, 74, 20.5], roof: [74, 114, 20.5], rear: [115, 20.5, 134, 25.5],
    wheels: [44, 135], mirror: 58, side: [58, 130], pillars: [94], extra: seam(141, 25, 2.4) + seam(158, 15, 1) }) },
  station: { label: 'Station', ...car({ y0: 16, y1: 164, w: 32.5, nose: 17, tail: 10, front: [52, 27.5, 72, 21], roof: [72, 143, 21.5], rear: [144, 21.5, 155, 25],
    wheels: [44, 135], mirror: 57, side: [57, 150], pillars: [93, 120], extra: rails(18.4, 80, 137) }) },
  suv: { label: 'SUV', ...car({ y0: 17, y1: 163, w: 35.5, nose: 15, tail: 9, noseX: 21, tailX: 25, front: [50, 30, 69, 24.5], roof: [69, 137, 25], rear: [138, 25, 150, 28],
    wheels: [45, 134], wheel: 26, mirror: 54, side: [55, 144], pillars: [89, 116],
    extra: rails(21.6, 76, 131) + '<rect x="74" y="77" width="32" height="38" rx="5" fill="url(#g)" stroke="#05070B" stroke-width="1.2"/><path d="M78 111L98 79L105 79L85 112Z" fill="#fff" fill-opacity=".1"/>' }) },
  pikap: { label: 'Pikap', ...pickup() },
  minivan: { label: 'Minivan', ...car({ y0: 16, y1: 164, w: 34.5, nose: 14, tail: 6, noseX: 21, tailX: 28, front: [35, 29.5, 56, 26], roof: [56, 155, 27.5], rear: [156, 27, 161, 28],
    wheels: [42, 137], wheel: 23, mirror: 41, side: [41, 156], pillars: [70, 112],
    extra: [76, 92, 108, 124, 140].map((y) => line(`M70 ${y}Q90 ${y - 1.4} 110 ${y}`, '#000', 1.1, 0.16) + line(`M70 ${y + 1.4}Q90 ${y} 110 ${y + 1.4}`, '#fff', 0.9, 0.2)).join('') }) },
  spor: { label: 'Spor', ...car({ y0: 19, y1: 161, w: 34.5, nose: 24, tail: 13, noseX: 13, tailX: 24, front: [68, 26.5, 88, 18.5], roof: [88, 111, 18.5], rear: [112, 18.5, 133, 22.5],
    wheels: [49, 134], wheel: 25, mirror: 71, side: [72, 126], pillars: [],
    extra: both(path('M101 46L108 41L110 52L103 57Z', 'fill="#0B0F16" fill-opacity=".85"') + line('M101 46L108 41', '#fff', 0.8, 0.4)
      + line('M96 26L95 64', '#000', 1, 0.2)) + [138, 142.4, 146.8].map((y) => line(`M78 ${y}L102 ${y}`, '#0B0F16', 2, 0.75)).join('')
      + path('M58 151Q90 156 122 151L122 157Q90 162 58 157Z', 'fill="#0E1218" stroke="#05070B" stroke-width="1"') + line('M60 152.4Q90 157 120 152.4', '#fff', 0.9, 0.35) }) },
  karavan: { label: 'Karavan', ...camper() },
  motosiklet: { label: 'Motosiklet', ...motorcycle() },
};

export const carSvg = (body: CarBody, color: string, layers: 'both' | 'paint' | 'detail' = 'both') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">${carDefs}${layers === 'detail' ? '' : `<g fill="${color}">${carBodies[body].paint}</g>`}${layers === 'paint' ? '' : carBodies[body].detail}</svg>`;
