// Türkiye hız kameraları (OpenStreetMap, ODbL) → src/routing/data/speedCameras.ts
// Kullanım: node scripts/build-speed-cameras.mjs   (~25 sn, ovp.dresel.systems — Avrupa+Türkiye Overpass sunucusu)
// Kaynak: node[highway=speed_camera] ve enforcement=maxspeed / average_speed (ortalama hız koridoru) ilişkilerinin "device"
// üyeleri; koridorda cihaz işaretlenmemişse giriş noktası ("from"). Hız sınırı: maxspeed etiketi
// (kameranın ya da ilişkinin). Yön (direction) varsa saklanır: karşı şeritteki kamera için uyarı verilmesin.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'src', 'routing', 'data', 'speedCameras.ts');
const query = `[out:json][timeout:120];
area["ISO3166-1"="TR"][admin_level=2]->.tr;
(node["highway"="speed_camera"](area.tr););
out body;
relation["enforcement"~"^(maxspeed|average_speed)$"](area.tr);
out body;
>;
out skel qt;`;
const response = await fetch('https://ovp.dresel.systems/api/interpreter', {
  method: 'POST', headers: { 'User-Agent': 'Roamly-Discovery/1.0 (travel app; dataset build)', Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(180_000),
});
if (!response.ok) throw new Error('Overpass: ' + response.status);
const body = await response.json();
const nodes = new Map(body.elements.filter((e) => e.type === 'node').map((e) => [e.id, e]));
const speed = (value) => { const m = /^(\d{2,3})/.exec(value ?? ''); return m ? Number(m[1]) : 0; };
const heading = (value) => { const n = Number(value); return Number.isFinite(n) && value !== '' && value !== undefined ? Math.round(((n % 360) + 360) % 360) : -1; };
const cameras = new Map();
for (const element of body.elements) {
  if (element.type === 'node' && element.tags?.highway === 'speed_camera') {
    cameras.set(element.id, [element.lat, element.lon, speed(element.tags.maxspeed), heading(element.tags.direction)]);
  }
}
for (const relation of body.elements.filter((e) => e.type === 'relation')) {
  const members = relation.members ?? [];
  const role = relation.tags?.enforcement === 'average_speed' && !members.some((member) => member.type === 'node' && member.role === 'device') ? 'from' : 'device';
  for (const member of members) {
    const node = member.type === 'node' && member.role === role ? nodes.get(member.ref) : undefined;
    if (!node || node.lat === undefined) continue;
    const existing = cameras.get(node.id);
    const limit = speed(relation.tags?.maxspeed) || existing?.[2] || 0;
    cameras.set(node.id, [node.lat, node.lon, limit, existing?.[3] ?? -1]);
  }
}
const rows = [...cameras.values()].map(([lat, lon, max, dir]) => [Math.round(lat * 1e5), Math.round(lon * 1e5), max, dir]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const date = new Date().toISOString().slice(0, 10);
fs.writeFileSync(output, `// OTOMATİK ÜRETİLDİ: node scripts/build-speed-cameras.mjs · ${date} · © OpenStreetMap katkıcıları (ODbL)
// Satır: [enlem×1e5, boylam×1e5, hız sınırı km/sa (0 = bilinmiyor), yön derece (-1 = bilinmiyor)]
export const speedCameraRows: ReadonlyArray<readonly [number, number, number, number]> = ${JSON.stringify(rows)};
`);
console.log(`${rows.length} kamera (${rows.filter((r) => r[2]).length} hız sınırlı, ${rows.filter((r) => r[3] >= 0).length} yönlü) → ${path.relative(root, output)} (${(fs.statSync(output).size / 1024).toFixed(0)} KB)`);
