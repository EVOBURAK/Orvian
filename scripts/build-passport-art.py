"""Pasaport ve ziyaret haritası resimleri (29 Aralık 2026): python scripts/build-passport-art.py

Kaynak: src/data/provinceBoundaries.json (geoBoundaries / OpenStreetMap il sınırları).
 - assets/passport/provinces/NN.webp: her ilin beyaz silueti; uygulama tintColor ile boyar (kilitli, açık, seçili).
 - assets/passport/turkey.webp: 81 ilin tamamı, aralarında ince boşlukla (kilitli harita).
 - assets/passport/stamps/*.webp: mürekkep dokulu damga çerçeveleri · paper.webp: pasaport kâğıdının ince çizgi deseni.
 - src/data/provinceMap.ts: siluetlerin haritadaki yerleri.
"""
import json, math, os
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'passport')
WIDTH, SS, GAP = 1120, 3, 5          # GAP: iki il arasındaki boşluk (büyütülmüş piksel)
WEST, SOUTH, EAST, NORTH = 25.62, 35.76, 44.86, 42.15
merc = lambda lat: math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
SPAN = math.radians(EAST - WEST)
HEIGHT = round(WIDTH * (merc(NORTH) - merc(SOUTH)) / SPAN)
os.makedirs(os.path.join(OUT, 'provinces'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'stamps'), exist_ok=True)

def white(alpha):
    image = Image.new('RGBA', alpha.size, (255, 255, 255, 0))
    image.putalpha(alpha)
    return image

def save(alpha, *path):
    white(alpha).save(os.path.join(OUT, *path), 'WEBP', lossless=True, quality=100, method=6)

def project(lon, lat):
    return ((lon - WEST) / (EAST - WEST) * WIDTH * SS, (merc(NORTH) - merc(lat)) / (merc(NORTH) - merc(SOUTH)) * HEIGHT * SS)

rows, whole = [], Image.new('L', (WIDTH, HEIGHT), 0)
for plate, _, polygons in json.load(open(os.path.join(ROOT, 'src/data/provinceBoundaries.json'), encoding='utf-8')):
    mask = Image.new('L', (WIDTH * SS, HEIGHT * SS), 0)
    draw = ImageDraw.Draw(mask)
    biggest, center = 0, (0, 0)
    for rings in polygons:
        points = [project(x, y) for x, y in rings[0]]
        draw.polygon(points, fill=255)
        for hole in rings[1:]:
            draw.polygon([project(x, y) for x, y in hole], fill=0)
        area = cx = cy = 0
        for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]):
            cross = x1 * y2 - x2 * y1
            area += cross; cx += (x1 + x2) * cross; cy += (y1 + y2) * cross
        if abs(area) > biggest:
            biggest, center = abs(area), (cx / 3 / area, cy / 3 / area)
    box = mask.getbbox()
    pad = 4 * SS
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(WIDTH * SS, box[2] + pad), min(HEIGHT * SS, box[3] + pad))
    box = tuple(v // SS * SS for v in box[:2]) + tuple(-(-v // SS) * SS for v in box[2:])
    # İnce boşluk: siluet kenardan biraz içeri çekilir, köşeleri yumuşar.
    piece = mask.crop(box).filter(ImageFilter.MinFilter(GAP)).filter(ImageFilter.GaussianBlur(2.2)).point(lambda v: 0 if v < 96 else 255 if v > 160 else int((v - 96) * 255 / 64))
    piece = piece.resize(((box[2] - box[0]) // SS, (box[3] - box[1]) // SS), Image.LANCZOS)
    save(piece, 'provinces', '%02d.webp' % plate)
    spot = (box[0] // SS, box[1] // SS)
    layer = Image.new('L', whole.size, 0); layer.paste(piece, spot)
    whole = ImageChops.lighter(whole, layer)
    rows.append((plate, [spot[0] / WIDTH, spot[1] / HEIGHT, piece.width / WIDTH, piece.height / HEIGHT], [center[0] / SS / WIDTH, center[1] / SS / HEIGHT]))
save(whole, 'turkey.webp')

# ── Damga çerçeveleri: mürekkep yer yer tutmamış gibi
rng = np.random.default_rng(81)
S = 300
def ink(mask, wear=0.30):
    small = rng.random((S // 6, S // 6))
    blot = np.asarray(Image.fromarray((small * 255).astype('uint8')).resize((S, S), Image.BICUBIC), dtype=float) / 255
    grain = np.asarray(Image.fromarray((rng.random((S, S)) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8)), dtype=float) / 255
    keep = np.clip(1.25 - wear * 2.4 * np.clip(blot - 0.45, 0, 1) - wear * 1.6 * (grain > 0.62), 0.25, 1)
    return Image.fromarray((np.asarray(mask.resize((S, S), Image.LANCZOS), dtype=float) * keep).clip(0, 255).astype('uint8'))
def canvas():
    image = Image.new('L', (S * 4, S * 4), 0)
    return image, ImageDraw.Draw(image)
K = S * 4
def ring(draw, inset, width): draw.ellipse((inset, inset, K - inset, K - inset), outline=255, width=width)
def polygon(draw, points, width): draw.line(points + points[:2], fill=255, width=width, joint='curve')
def star(draw, x, y, r):
    draw.polygon([(x + (r if i % 2 == 0 else r * 0.42) * math.sin(math.pi * i / 5), y - (r if i % 2 == 0 else r * 0.42) * math.cos(math.pi * i / 5)) for i in range(10)], fill=255)

image, draw = canvas(); ring(draw, 24, 30); ring(draw, 74, 10)
for i in range(60):
    a = math.tau * i / 60; r = K / 2 - 108
    draw.ellipse((K / 2 + r * math.cos(a) - 7, K / 2 + r * math.sin(a) - 7, K / 2 + r * math.cos(a) + 7, K / 2 + r * math.sin(a) + 7), fill=255)
save(ink(image), 'stamps', 'round.webp')

image, draw = canvas()
lobe = [(K / 2 + (K / 2 - 46 + 20 * math.cos(24 * a)) * math.cos(a), K / 2 + (K / 2 - 46 + 20 * math.cos(24 * a)) * math.sin(a)) for a in np.linspace(0, math.tau, 720, endpoint=False)]
polygon(draw, lobe, 26); ring(draw, 112, 12)
save(ink(image), 'stamps', 'seal.webp')

image, draw = canvas(); c = 150; m = 34
polygon(draw, [(m + c, m), (K - m - c, m), (K - m, m + c), (K - m, K - m - c), (K - m - c, K - m), (m + c, K - m), (m, K - m - c), (m, m + c)], 30)
c, m = 134, 86
polygon(draw, [(m + c, m), (K - m - c, m), (K - m, m + c), (K - m, K - m - c), (K - m - c, K - m), (m + c, K - m), (m, K - m - c), (m, m + c)], 10)
save(ink(image), 'stamps', 'octagon.webp')

image, draw = canvas()
draw.rounded_rectangle((30, 90, K - 30, K - 90), 90, outline=255, width=30)
draw.rounded_rectangle((84, 144, K - 84, K - 144), 52, outline=255, width=10)
save(ink(image), 'stamps', 'plate.webp')

image, draw = canvas()
shape = lambda r: [(K / 2 + r * math.cos(math.pi / 6 + math.pi * i / 3), K / 2 + r * math.sin(math.pi / 6 + math.pi * i / 3)) for i in range(6)]
polygon(draw, shape(K / 2 - 22), 30); polygon(draw, shape(K / 2 - 82), 10)
save(ink(image), 'stamps', 'hexagon.webp')

# ── Pasaport kâğıdı: iç içe geçen ince çizgiler
W, H = 900, 1180
paper = Image.new('L', (W * 2, H * 2), 0); draw = ImageDraw.Draw(paper)
for k in range(74):
    draw.line([(x, k * 34 - 60 + 30 * math.sin(x / 150 + k * 0.34) + 13 * math.sin(x / 53 - k * 0.21)) for x in range(0, W * 2 + 8, 8)], fill=150, width=2)
save(paper.resize((W, H), Image.LANCZOS), 'paper.webp')

# ── Kapaktaki altın pusula
image, draw = canvas(); ring(draw, 30, 18); ring(draw, 78, 7)
for i in range(72):
    a = math.tau * i / 72; r1 = K / 2 - 96; r2 = r1 - (44 if i % 6 == 0 else 20)
    draw.line([(K / 2 + r1 * math.cos(a), K / 2 + r1 * math.sin(a)), (K / 2 + r2 * math.cos(a), K / 2 + r2 * math.sin(a))], fill=255, width=9 if i % 6 == 0 else 5)
half = Image.new('L', image.size, 0); shade = ImageDraw.Draw(half)
for i in range(8):
    a = math.tau * i / 8 - math.pi / 2; long = 400 if i % 2 == 0 else 250; side = 74 if i % 2 == 0 else 52
    tip = (K / 2 + long * math.cos(a), K / 2 + long * math.sin(a))
    for sign, value in ((-1, 255), (1, 120)):
        b = a + sign * math.pi / 8 * (1 if i % 2 == 0 else 1)
        shade.polygon([(K / 2, K / 2), (K / 2 + side * 1.35 * math.cos(b), K / 2 + side * 1.35 * math.sin(b)), tip], fill=value)
image = ImageChops.lighter(image, half); draw = ImageDraw.Draw(image)
draw.ellipse((K / 2 - 40, K / 2 - 40, K / 2 + 40, K / 2 + 40), fill=0); draw.ellipse((K / 2 - 24, K / 2 - 24, K / 2 + 24, K / 2 + 24), fill=255)
save(image.resize((S * 2, S * 2), Image.LANCZOS), 'compass.webp')

short = lambda values: '[' + ', '.join(('%.4f' % v).rstrip('0').rstrip('.') for v in values) + ']'
rows.sort()
text = '''/* scripts/build-passport-art.py üretir; elle değiştirme. İl sınırları: geoBoundaries / © OpenStreetMap katkıcıları. */
import type { ImageSourcePropType } from 'react-native';

/** Haritanın sınırları (derece) ve en / boy oranı; izdüşüm Mercator. */
export const provinceMapBounds = { west: %s, south: %s, east: %s, north: %s };
export const PROVINCE_MAP_RATIO = %.4f;
export const turkeyMap: ImageSourcePropType = require('../../assets/passport/turkey.webp');

/** `box`: siluetin haritadaki yeri [sol, üst, en, boy] · `center`: ilin ortası. Hepsi haritanın oranı (0-1). */
export type ProvinceArt = { source: ImageSourcePropType; box: readonly [number, number, number, number]; center: readonly [number, number]; ratio: number };
export const provinceArt: Record<number, ProvinceArt> = {
''' % (WEST, SOUTH, EAST, NORTH, WIDTH / HEIGHT)
for plate, box, center in rows:
    text += "  %d: { source: require('../../assets/passport/provinces/%02d.webp'), box: %s, center: %s, ratio: %.3f },\n" % (plate, plate, short(box), short(center), box[2] * WIDTH / (box[3] * HEIGHT))
with open(os.path.join(ROOT, 'src/data/provinceMap.ts'), 'w', encoding='utf-8', newline='\n') as file:
    file.write(text + '};\n')
print(WIDTH, HEIGHT, len(rows))
