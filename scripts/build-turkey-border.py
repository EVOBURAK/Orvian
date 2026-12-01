"""
Türkiye dış sınırı (1 Aralık 2026): 81 ilin poligonlarından (src/data/provinceBoundaries.json, geoBoundaries/OSM,
topolojiyi koruyarak sadeleştirilmiş) ortak kenarlar atılarak çıkarılır. İki ilin paylaştığı kenar iç sınırdır; yalnız
bir ile ait kenarlar zincirlenince dış halkalar (anakara + adalar) kalır.

Çıktı: src/data/turkeyBorder.json  →  { "rings": [[[lon, lat], ...], ...], "bbox": [w, s, e, n] }
Çalıştır: python scripts/build-turkey-border.py
"""
import io
import json
from collections import defaultdict

SRC = 'src/data/provinceBoundaries.json'
OUT = 'src/data/turkeyBorder.json'


def key(v):
    return (round(v[0], 4), round(v[1], 4))

def build_mask(rings, simplify):
    """
    Haritadaki gri örtünün deliği: Türkiye karası + ~2 km kıyı payı. Kaynak il sınırları ~500 m sadeleştirilmiş olduğu
    için kıyıyı birebir izleyen bir delik, kıyıdaki Türk karasını gri bırakıyor ve Boğaz/Haliç'i dışarıda sayıyordu.
    Izgarada (≈430 m) kara çizilir, 2 km genişletilir, iç boşluklar (Marmara, göller) doldurulur, kontur çıkarılıp
    sadeleştirilir. Açık deniz örtünün altında kalır ama haritada su örtünün üstünde yeniden çizildiği için mavidir.
    """
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage

    W, S, E, N = 25.2, 35.4, 45.3, 42.5
    dx, dy = 0.005, 0.004
    width, height = int(round((E - W) / dx)), int(round((N - S) / dy))
    image = Image.new('1', (width, height), 0)
    draw = ImageDraw.Draw(image)
    for ring in rings:
        draw.polygon([((x - W) / dx, (N - y) / dy) for x, y in ring], fill=1, outline=1)
    grid = np.array(image, dtype=bool)
    radius = 5  # ≈ 2,1 km
    yy, xx = np.mgrid[-radius:radius + 1, -radius:radius + 1]
    disk = (xx * xx + yy * yy) <= radius * radius
    grid = ndimage.binary_dilation(grid, structure=disk)
    grid = ndimage.binary_fill_holes(grid)
    # Çok küçük parçaları at (tek kayalıklar).
    labels, count = ndimage.label(grid)
    sizes = ndimage.sum(grid, labels, range(1, count + 1))
    keep = np.zeros(count + 1, dtype=bool)
    keep[1:] = sizes >= 40
    grid = keep[labels]

    # Piksel kenarlarından kontur: dolu pikselin boş komşusuyla paylaştığı kenarlar, yönlü (dolu sol tarafta kalacak).
    padded = np.pad(grid, 1)
    edges = {}
    ys, xs = np.nonzero(padded)
    for y, x in zip(ys.tolist(), xs.tolist()):
        # köşe koordinatları (piksel ızgarası, pad dahil): (x, y) sol-üst
        if not padded[y - 1, x]:
            edges[(x + 1, y)] = (x, y)          # üst kenar: sağdan sola
        if not padded[y + 1, x]:
            edges[(x, y + 1)] = (x + 1, y + 1)  # alt kenar: soldan sağa
        if not padded[y, x - 1]:
            edges[(x, y)] = (x, y + 1)          # sol kenar: yukarıdan aşağı
        if not padded[y, x + 1]:
            edges[(x + 1, y + 1)] = (x + 1, y)  # sağ kenar: aşağıdan yukarı
    # Not: iki parçanın köşede değdiği yerlerde bir başlangıç iki kenara sahip olabilir; sözlük sonuncuyu tutar,
    # zincir yine kapanır (değen köşe tek noktaya iner).
    rings_out = []
    while edges:
        start, nxt = edges.popitem()
        ring = [start, nxt]
        cur = nxt
        guard = 0
        while cur != start and cur in edges and guard < 2_000_000:
            cur2 = edges.pop(cur)
            ring.append(cur2)
            cur = cur2
            guard += 1
        if len(ring) >= 8 and ring[-1] == start:
            pts = [(W + (px - 1) * dx, N - (py - 1) * dy) for px, py in ring]
            rings_out.append(pts)

    def area(r):
        return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(r, r[1:]))) / 2

    out = []
    for r in sorted(rings_out, key=area, reverse=True):
        far = max(range(len(r)), key=lambda k: (r[k][0] - r[0][0]) ** 2 + (r[k][1] - r[0][1]) ** 2)
        sr = simplify(r[:far + 1], 0.003) + simplify(r[far:], 0.003)[1:]
        if len(sr) >= 4:
            out.append([[round(x, 4), round(y, 4)] for x, y in sr])
    print('ortu deligi', len(out), 'halka', sum(len(r) for r in out), 'nokta')
    return out


def main():
    data = json.load(io.open(SRC, encoding='utf-8'))
    count = defaultdict(int)
    directed = []
    for _plate, _bounds, polygons in data:
        for polygon in polygons:
            outer = polygon[0]  # il içindeki delikler (başka il) dış sınırı etkilemez
            ring = [key(v) for v in outer]
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            for a, b in zip(ring, ring[1:]):
                if a == b:
                    continue
                count[frozenset((a, b))] += 1
                directed.append((a, b))
    boundary = [(a, b) for a, b in directed if count[frozenset((a, b))] == 1]
    shared = sum(1 for c in count.values() if c == 2)
    odd = sum(1 for c in count.values() if c > 2)
    print('kenar', len(count), 'ortak', shared, 'dis', len(boundary), '>2', odd)

    nxt = defaultdict(list)
    for a, b in boundary:
        nxt[a].append(b)
    used = set()
    rings = []
    for a, b in boundary:
        if (a, b) in used:
            continue
        ring = [a]
        cur, to = a, b
        while True:
            used.add((cur, to))
            ring.append(to)
            if to == ring[0]:
                break
            options = [n for n in nxt[to] if (to, n) not in used]
            if not options:
                break
            cur, to = to, options[0]
        if len(ring) >= 4 and ring[0] == ring[-1]:
            rings.append(ring)
    rings.sort(key=len, reverse=True)

    def area(r):
        return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(r, r[1:]))) / 2

    rings = [r for r in rings if area(r) > 0.00002]

    # Bir ilin kapsamadığı iç boşluklar (ör. Tuz Gölü'nün ortası) da "tek ile ait kenar" olduğu için halka çıkar; bunlar
    # başka bir halkanın içindedir. Haritadaki örtüde ikinci delik olup üçgenleri bozuyordu: atılır (içerisi Türkiye).
    def inside(pt, ring):
        x, y = pt
        c = False
        j = len(ring) - 1
        for i in range(len(ring)):
            xi, yi = ring[i]
            xj, yj = ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                c = not c
            j = i
        return c

    outer = []
    for r in rings:  # büyükten küçüğe sıralı
        probe = ((r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2)
        if any(area(o) > area(r) and inside(probe, o) for o in outer):
            print('ic bosluk atildi', len(r), 'nokta', round(area(r), 4))
            continue
        outer.append(r)
    rings = outer
    print('halka', len(rings), 'en buyuk', len(rings[0]), 'nokta; alanlar', [round(area(r), 3) for r in rings[:6]])
    # Sadeleştirilmiş sürüm (Douglas–Peucker, ~0,004° ≈ 400 m): uygulamadaki "içeride mi?" testleri ve haritadaki
    # yazı süzgeci (within) için; çok küçük adalar atılır.
    def simplify(points, tol):
        if len(points) < 3:
            return points
        keep = [False] * len(points)
        keep[0] = keep[-1] = True
        stack = [(0, len(points) - 1)]
        while stack:
            i, j = stack.pop()
            (x1, y1), (x2, y2) = points[i], points[j]
            dx, dy = x2 - x1, y2 - y1
            norm = (dx * dx + dy * dy) ** 0.5 or 1e-12
            best, at = 0, -1
            for k in range(i + 1, j):
                x, y = points[k]
                d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norm
                if d > best:
                    best, at = d, k
            if best > tol and at > 0:
                keep[at] = True
                stack.append((i, at))
                stack.append((at, j))
        return [p for p, k in zip(points, keep) if k]

    simple = []
    for r in rings:
        if area(r) < 0.002:
            continue
        # Kapalı halkada uçlar aynı nokta: halkayı en uzak noktadan ikiye bölüp ayrı ayrı sadeleştir.
        far = max(range(len(r)), key=lambda k: (r[k][0] - r[0][0]) ** 2 + (r[k][1] - r[0][1]) ** 2)
        sr = simplify(r[:far + 1], 0.004) + simplify(r[far:], 0.004)[1:]
        if len(sr) >= 4:
            simple.append([[round(x, 4), round(y, 4)] for x, y in sr])
    print('sade', len(simple), 'halka', sum(len(r) for r in simple), 'nokta')
    xs = [x for r in rings for x, _ in r]
    ys = [y for r in rings for _, y in r]
    mask = build_mask(rings, simplify)
    # rings: tam kara sınırı ("Türkiye'de mi?" testi) · mask: haritadaki örtünün deliği (kara + 2 km) · simple: yazı süzgeci
    out = {'rings': [[[x, y] for x, y in r] for r in rings], 'mask': mask, 'simple': mask, 'bbox': [min(xs), min(ys), max(xs), max(ys)]}
    io.open(OUT, 'w', encoding='utf-8', newline='').write(json.dumps(out, separators=(',', ':')))
    print('yazildi', OUT, sum(len(r) for r in rings), 'nokta', out['bbox'])


if __name__ == '__main__':
    main()
