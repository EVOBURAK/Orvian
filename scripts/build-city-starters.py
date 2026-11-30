import json
import math
import sys
import unicodedata
from pathlib import Path
from zipfile import ZipFile

project = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else project / '.expo/geonames/countries'
cities = {
    'FR': [('Paris', 48.86, 2.35)],
    'IT': [('Roma', 41.90, 12.50)],
    'JP': [('Kyoto', 35.01, 135.77), ('Tokyo', 35.68, 139.69)],
    'GB': [('Londra', 51.51, -0.13)],
    'MX': [('Meksiko', 19.43, -99.13)],
    'EG': [('Kahire', 30.04, 31.24)],
    'ZA': [('Cape Town', -33.93, 18.42)],
    'TR': [('Manisa', 38.62, 27.43), ('İstanbul', 41.01, 28.98), ('İzmir', 38.42, 27.14),
           ('Nevşehir', 38.63, 34.72), ('Bodrum', 37.04, 27.43)],
}

def read_records(code):
    path = source / (code + '.zip')
    if not path.exists() and code == 'TR':
        path = source.parent / 'TR.zip'
    with ZipFile(path) as archive, archive.open(code + '.txt') as stream:
        for raw in stream:
            fields = raw.decode('utf-8').split('\t')
            if len(fields) > 8 and fields[7] in ('HTL', 'MUS') and fields[1].strip():
                yield int(fields[0]), fields[1], fields[7], float(fields[4]), float(fields[5])

def normalized(name):
    return ''.join(ch for ch in unicodedata.normalize('NFKD', name.lower()) if ch.isalnum())

def distance(record, lat, lon):
    return math.hypot((record[3] - lat) * 111, (record[4] - lon) * 111 * math.cos(math.radians(lat)))

all_items = {}
for code, names in cities.items():
    records = list(read_records(code))
    for town, lat, lon in names:
        for feature, radius, limit in [('HTL', 13, 12), ('MUS', 17, 10)]:
            nearby = sorted((r for r in records if r[2] == feature and distance(r, lat, lon) <= radius),
                            key=lambda r: distance(r, lat, lon))
            seen = set()
            for record_id, name, kind, plat, plon in nearby:
                key = normalized(name)
                if key in seen:
                    continue
                seen.add(key)
                all_items.setdefault(record_id, [record_id, name, kind, town, code, round(plat, 5), round(plon, 5)])
                if len(seen) >= limit:
                    break
result = sorted(all_items.values(), key=lambda row: (row[3], row[2], row[1]))
destination = project / 'src/data/city-starter-places.json'
destination.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(f'{sum(row[2] == "HTL" for row in result)} tesis, {sum(row[2] == "MUS" for row in result)} müze.')

