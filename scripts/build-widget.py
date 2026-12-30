"""Ana ekran widget'larının veri ve metin dosyaları (30 Aralık 2026): python scripts/build-widget.py

Kaynak: assets/places/routes/NN-1.jpg (il kapakları) + src/data/routePhotos.ts (hakları) + src/data/turkeyPlaces.json (konumlar)
        + src/data/provinceBoundaries.json (geoBoundaries / © OpenStreetMap il sınırları).
Üretir:
 - src/data/widgetPlaces.json: "Günün yeri" sırası [plaka, ad, enlem, boylam, fotoğraf hakkı]; enlem boşsa yer, ilin kendisidir.
 - targets/navigation-activity/assets/kapak-NN.webp: iPhone uzantısının kapakları (uzantı uygulamanın dosyalarını okuyamaz).
 - orvian-iller.json (iPhone uzantısı ve Android modülü): il sınırlarının küçük çizimi [plaka, [[x, y, x, y…], …]].
 - WidgetTexts.swift ve Android values*/orvian_widget_strings.xml: telefonun widget seçicisinde görünen metinler, 12 dil.
"""
import io, json, math, os, re, sys
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IOS = os.path.join(ROOT, 'targets', 'navigation-activity')
ANDROID = os.path.join(ROOT, 'modules', 'orvian-widget', 'android', 'src', 'main')
at = lambda *parts: os.path.join(ROOT, *parts)

def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    io.open(path, 'w', encoding='utf-8', newline='\n').write(text)

# Gerçekten çok gidilen, kapağı kendisini gösteren yerler; art arda gelen günler farklı bölgelerden. Ad: veri setindeki adı.
PLACES = [(50, 'Göreme'), (61, 'Uzungöl'), (20, 'Pamukkale'), (2, 'Nemrut Dağı'), (34, 'Kız Kulesi'), (48, 'Ölüdeniz'), (36, 'Ani'), (74, 'Amasra'),
          (22, 'Selimiye Camii'), (65, 'Akdamar Kilisesi'), (68, 'Ihlara Vadisi'), (9, 'Afrodisias'), (53, 'Zilkale'), (47, None), (32, 'Eğirdir Gölü'),
          (4, 'İshak Paşa Sarayı'), (10, 'Cunda Adası'), (78, 'Safranbolu'), (63, 'Balıklıgöl'), (17, 'Çanakkale Şehitleri Anıtı'),
          (14, 'Abant Gölü'), (33, 'Kız Kalesi'), (5, None), (15, 'Sagalassos'), (58, 'Divriği Ulu Camii ve Darüşşifası'), (7, 'Kaleiçi'), (6, 'Anıtkabir'),
          (21, 'Diyarbakır Kalesi'), (64, 'Ulubey Kanyonu'), (57, None), (38, 'Erciyes Dağı'), (35, 'İzmir Saat Kulesi'), (19, 'Hattuşa'), (43, 'Aizanoi'),
          (29, 'Karaca Mağarası'), (42, 'Mevlana Müzesi'), (26, 'Odunpazarı'), (25, 'Çifte Minareli Medrese'), (16, 'Bursa Ulu Camii'), (23, 'Harput Kalesi'),
          (45, 'Sardis'), (28, 'Giresun Adası'), (1, 'Taşköprü')]

photos = {int(plate): (file, author, license) for plate, file, author, license in re.findall(
    r'^  (\d+): \[\s+\{ source: require\(\'(.*?)\'\),\s+subject: ".*?",\s+author: "(.*?)",\s+license: "(.*?)"',
    io.open(at('src', 'data', 'routePhotos.ts'), encoding='utf-8').read(), re.M)}
names = {int(plate): name for plate, name in re.findall(r"p\((\d+), '([^']+)'", io.open(at('src', 'data', 'provinces.ts'), encoding='utf-8').read())}
assert len(photos) == 81 and len(names) == 81, (len(photos), len(names))

os.makedirs(os.path.join(IOS, 'assets'), exist_ok=True)
for plate, (file, _, _) in photos.items():
    image = ImageOps.exif_transpose(Image.open(os.path.normpath(at('src', 'data', file)))).convert('RGB')
    image.thumbnail((500, 500))
    image.save(os.path.join(IOS, 'assets', 'kapak-%02d.webp' % plate), quality=68, method=6)

catalog = json.load(io.open(at('src', 'data', 'turkeyPlaces.json'), encoding='utf-8'))
rows = [row for block in catalog['blocks'] for row in json.loads(block)]
places = []
for plate, name in PLACES:
    credit = '%s · %s' % photos[plate][1:]
    if name is None:
        places.append([plate, names[plate], None, None, credit])
        continue
    found = max((row for row in rows if row[7] == plate and row[1] == name), key=lambda row: row[5], default=None)
    if found is None: sys.exit('veri setinde yok: %d %s' % (plate, name))
    places.append([plate, name, round(found[2] / 1e5, 5), round(found[3] / 1e5, 5), credit])
write(at('src', 'data', 'widgetPlaces.json'), '[\n' + ',\n'.join('  ' + json.dumps(row, ensure_ascii=False) for row in places) + '\n]\n')

# --- Küçük Türkiye haritası: Mercator, 1000 birim genişlik.
W, S, E, N = 25.62, 35.76, 44.86, 42.15
merc = lambda lat: math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
HEIGHT = 1000 * (merc(N) - merc(S)) / math.radians(E - W)
project = lambda lon, lat: ((lon - W) / (E - W) * 1000, (merc(N) - merc(lat)) / (merc(N) - merc(S)) * HEIGHT)

def thin(points, tolerance):
    """Douglas-Peucker."""
    keep, stack = {0, len(points) - 1}, [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = points[a], points[b]
        length = math.hypot(x2 - x1, y2 - y1)
        far, spot = tolerance, None
        for i in range(a + 1, b):
            x, y = points[i]
            d = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / length if length else math.hypot(x - x1, y - y1)
            if d > far: far, spot = d, i
        if spot is not None:
            keep.add(spot); stack += [(a, spot), (spot, b)]
    return [points[i] for i in sorted(keep)]

shapes = []
for plate, _, polygons in json.load(io.open(at('src', 'data', 'provinceBoundaries.json'), encoding='utf-8')):
    rings = []
    for polygon in polygons:
        ring = [project(x, y) for x, y in polygon[0]]
        area = abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]))) / 2
        rings.append((area, ring))
    biggest = max(area for area, _ in rings)
    shapes.append([plate, [[round(v, 1) for point in thin(ring, 0.9) for v in point] for area, ring in rings if area == biggest or area > 14]])
drawing = json.dumps({'width': 1000, 'height': round(HEIGHT, 1), 'provinces': sorted(shapes)}, separators=(',', ':'))
write(os.path.join(IOS, 'assets', 'orvian-iller.json'), drawing)
write(os.path.join(ANDROID, 'assets', 'orvian-iller.json'), drawing)

# --- Widget seçicisindeki adlar (uygulama hiç açılmadan görünür).
KEYS = ('explore', 'exploreInfo', 'provinces', 'provincesInfo', 'shortcuts', 'shortcutsInfo', 'open')
TEXTS = {
    'tr': ('Gezi ve günün yeri', 'Sıradaki gezin ve geri sayımı; gezin yoksa her gün yeni bir yer.', 'Gezdiğim iller', '81 ilden gezdiklerin, Türkiye haritasında.', 'Kısayollar', 'Yer ara, rota çiz, Orvian’a sor.', 'Orvian’ı bir kez aç'),
    'en': ('Trip and place of the day', 'Your next trip with a countdown, or a new place every day.', 'Provinces I’ve visited', 'The provinces you’ve visited, on a map of Türkiye.', 'Shortcuts', 'Search places, plan a route, ask Orvian.', 'Open Orvian once'),
    'de': ('Reise und Ort des Tages', 'Deine nächste Reise mit Countdown oder jeden Tag ein neuer Ort.', 'Besuchte Provinzen', 'Deine besuchten Provinzen auf der Türkei-Karte.', 'Kurzbefehle', 'Orte suchen, Route planen, Orvian fragen.', 'Öffne Orvian einmal'),
    'fr': ('Voyage et lieu du jour', 'Ton prochain voyage avec compte à rebours, ou un nouveau lieu chaque jour.', 'Provinces visitées', 'Les provinces que tu as visitées, sur la carte de Türkiye.', 'Raccourcis', 'Chercher un lieu, tracer un itinéraire, demander à Orvian.', 'Ouvre Orvian une fois'),
    'es': ('Viaje y lugar del día', 'Tu próximo viaje con cuenta atrás o un lugar nuevo cada día.', 'Provincias visitadas', 'Las provincias que has visitado, en el mapa de Türkiye.', 'Accesos directos', 'Busca lugares, planea una ruta, pregunta a Orvian.', 'Abre Orvian una vez'),
    'it': ('Viaggio e luogo del giorno', 'Il tuo prossimo viaggio con conto alla rovescia o un luogo nuovo ogni giorno.', 'Province visitate', 'Le province che hai visitato, sulla mappa della Türkiye.', 'Scorciatoie', 'Cerca luoghi, crea un percorso, chiedi a Orvian.', 'Apri Orvian una volta'),
    'ru': ('Поездка и место дня', 'Ваша ближайшая поездка с обратным отсчётом или новое место каждый день.', 'Посещённые провинции', 'Провинции, где вы побывали, на карте Турции.', 'Быстрые действия', 'Поиск мест, маршрут, вопрос Orvian.', 'Откройте Orvian один раз'),
    'az': ('Səyahət və günün yeri', 'Növbəti səyahətiniz və geri sayım, ya da hər gün yeni bir yer.', 'Gəzdiyim illər', 'Gəzdiyiniz illər Türkiyə xəritəsində.', 'Qısayollar', 'Yer axtar, marşrut qur, Orvian-dan soruş.', 'Orvian-ı bir dəfə açın'),
    'ja': ('旅行と今日の場所', '次の旅行のカウントダウン、または毎日ひとつの新しい場所。', '訪れた県', '訪れた県をトルコの地図に表示します。', 'ショートカット', '場所の検索、ルート作成、Orvianに質問。', 'Orvianを一度開いてください'),
    'zh': ('旅行与每日一地', '下次旅行倒计时，或每天一个新地点。', '去过的省份', '在土耳其地图上显示你去过的省份。', '快捷方式', '搜索地点、规划路线、问 Orvian。', '请先打开一次 Orvian'),
    'ko': ('여행과 오늘의 장소', '다음 여행 카운트다운 또는 매일 새로운 장소.', '방문한 주', '방문한 주를 튀르키예 지도에 표시합니다.', '바로가기', '장소 검색, 경로 계획, Orvian에게 질문.', 'Orvian을 한 번 열어 주세요'),
    'ar': ('الرحلة ومكان اليوم', 'رحلتك القادمة مع العد التنازلي، أو مكان جديد كل يوم.', 'الولايات التي زرتها', 'الولايات التي زرتها على خريطة تركيا.', 'اختصارات', 'ابحث عن مكان، خطط لمسار، اسأل Orvian.', 'افتح Orvian مرة واحدة'),
}
quote = lambda text: '"' + text.replace('\\', '\\\\').replace('"', '\\"') + '"'
swift = ['// scripts/build-widget.py üretir; elle değiştirme.', 'import Foundation', '',
         '/// Telefonun widget seçicisindeki metinler. Widget\'ın içindeki yazılar uygulamadan, seçili dilde gelir.', 'struct WidgetTexts {',
         *('  let %s: String' % key for key in KEYS), '', '  static let current: WidgetTexts = {', '    switch String((Locale.preferredLanguages.first ?? "en").prefix(2)) {']
for code, values in TEXTS.items():
    if code == 'en': continue
    swift.append('    case "%s": return WidgetTexts(%s)' % (code, ', '.join('%s: %s' % (key, quote(value)) for key, value in zip(KEYS, values))))
swift += ['    default: return WidgetTexts(%s)' % ', '.join('%s: %s' % (key, quote(value)) for key, value in zip(KEYS, TEXTS['en'])), '    }', '  }()', '}', '']
write(os.path.join(IOS, 'WidgetTexts.swift'), '\n'.join(swift))
escape = lambda text: text.replace('&', '&amp;').replace('<', '&lt;').replace("'", "\\'")
snake = lambda key: re.sub(r'([A-Z])', lambda m: '_' + m[1].lower(), key)
for code, values in TEXTS.items():
    folder = 'values' if code == 'en' else 'values-' + code
    write(os.path.join(ANDROID, 'res', folder, 'orvian_widget_strings.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<!-- scripts/build-widget.py üretir; elle değiştirme. -->\n<resources>\n'
          + ''.join('  <string name="orvian_widget_%s">%s</string>\n' % (snake(key), escape(value)) for key, value in zip(KEYS, values)) + '</resources>\n')

size = sum(os.path.getsize(os.path.join(IOS, 'assets', name)) for name in os.listdir(os.path.join(IOS, 'assets')))
print(len(places), 'yer ·', len(shapes), 'il', len(drawing) // 1024, 'KB ·', len(TEXTS), 'dil · iPhone kaynakları', size // 1024, 'KB')

# --- Android widget seçicisindeki resimler: yazısız, dil gerektirmez.
from PIL import ImageDraw
NODPI = os.path.join(ANDROID, 'res', 'drawable-nodpi')
os.makedirs(NODPI, exist_ok=True)
SIZE = (720, 360)
cover = ImageOps.fit(Image.open(os.path.join(IOS, 'assets', 'kapak-50.webp')).convert('RGB'), SIZE, Image.LANCZOS)
shade = Image.linear_gradient('L').resize(SIZE).point(lambda v: int(v * 0.5))
Image.composite(Image.new('RGB', SIZE, '#000'), cover, shade).save(os.path.join(NODPI, 'orvian_widget_explore_preview.webp'), quality=82, method=6)
SS = 3
board = Image.new('RGB', (SIZE[0] * SS, SIZE[1] * SS), '#FFFFFF')
draw = ImageDraw.Draw(board)
scale = 640 * SS / 1000
left, top = 40 * SS, (SIZE[1] * SS - HEIGHT * scale) / 2
for plate, rings in shapes:
    for ring in rings:
        draw.polygon([(left + ring[i] * scale, top + ring[i + 1] * scale) for i in range(0, len(ring), 2)],
                     fill='#2F6BFF' if plate in (34, 35, 6, 7, 48, 50, 20, 16, 61, 53, 47, 36, 65, 17, 45) else '#DCE4F0', outline='#FFFFFF', width=2 * SS)
board.resize(SIZE, Image.LANCZOS).save(os.path.join(NODPI, 'orvian_widget_provinces_preview.webp'), quality=88, method=6)
tiles = Image.new('RGB', (720 * SS, 180 * SS), '#FFFFFF')
draw = ImageDraw.Draw(tiles)
line = 7 * SS
for index, color in enumerate(('#2F6BFF', '#0D9E78', '#EE7623', '#DB4066')):
    cx, cy, half = (90 + index * 180) * SS, 90 * SS, 52 * SS
    draw.rounded_rectangle((cx - half, cy - half, cx + half, cy + half), 34 * SS, fill=color)
    p = lambda x, y: (cx + x * SS, cy + y * SS)
    if index == 0:
        draw.ellipse((*p(-23, -23), *p(13, 13)), outline='#FFF', width=line); draw.line((*p(9, 9), *p(24, 24)), fill='#FFF', width=line)
    elif index == 1:
        draw.polygon((p(0, -30), p(30, 0), p(0, 30), p(-30, 0)), fill='#FFF')
        draw.line((p(-9, 13), p(-9, -3), p(6, -3)), fill=color, width=line, joint='curve'); draw.polygon((p(5, -13), p(16, -3), p(5, 7)), fill=color)
    elif index == 2:
        for x, y, r in ((-5, 4, 27), (19, -18, 12)):
            draw.polygon([p(x + math.cos(a * math.pi / 4) * (r if a % 2 == 0 else r * 0.3), y + math.sin(a * math.pi / 4) * (r if a % 2 == 0 else r * 0.3)) for a in range(8)], fill='#FFF')
    else:
        draw.polygon((p(26, -26), p(5, 27), p(-3, 3), p(-27, -5)), fill='#FFF')
tiles.resize((720, 180), Image.LANCZOS).save(os.path.join(NODPI, 'orvian_widget_shortcuts_preview.webp'), quality=90, method=6)
