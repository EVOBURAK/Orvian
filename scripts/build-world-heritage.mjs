import { writeFile } from 'node:fs/promises';

const fields = 'id_no,name_en,iso_codes,states_names,category,coordinates,geo_point_2d';
const url = 'https://data.unesco.org/api/explore/v2.1/catalog/datasets/whc001/exports/json?select=' + encodeURIComponent(fields);
const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
if (!response.ok) throw new Error('UNESCO veri yanıtı: ' + response.status);
const sites = await response.json();
if (!Array.isArray(sites) || sites.length < 1000) throw new Error('UNESCO dışa aktarımı eksik.');

function validPoint(point) {
  return Array.isArray(point) && point.length >= 2 && point.slice(0, 2).every(Number.isFinite)
    && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
}

function pinsFor(site) {
  const geometry = site.coordinates?.geometry;
  const pins = geometry?.type === 'Point' ? [geometry.coordinates] : geometry?.type === 'MultiPoint' ? geometry.coordinates : [];
  const points = [];
  for (const point of pins.filter(validPoint)) {
    if (!points.some(([lon, lat]) => Math.hypot((point[0] - lon) * Math.cos(lat * Math.PI / 180), point[1] - lat) < 0.12)) points.push(point);
    if (points.length === 12) break;
  }
  if (!points.length && validPoint([site.geo_point_2d?.lon, site.geo_point_2d?.lat])) {
    points.push([site.geo_point_2d.lon, site.geo_point_2d.lat]);
  }
  return points.map(([lon, lat]) => [Number(lat.toFixed(5)), Number(lon.toFixed(5))]);
}

const rows = sites.flatMap((site) => {
  const coordinates = pinsFor(site);
  if (!Number.isInteger(Number(site.id_no)) || Number(site.id_no) <= 0 || !site.name_en || !coordinates.length) return [];
  return [[Number(site.id_no), site.name_en, site.category, site.iso_codes ?? [], site.states_names ?? [], coordinates]];
});
rows.sort(([first], [second]) => first - second);
await writeFile(new URL('../src/data/unesco-sites.json', import.meta.url), JSON.stringify(rows) + '\n');
console.log(rows.length + ' UNESCO alanı, ' + rows.reduce((total, row) => total + row[5].length, 0) + ' harita noktası.');

