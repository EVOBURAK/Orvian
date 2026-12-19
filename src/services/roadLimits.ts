import type { OverpassElement } from './osmPlaces';
import type { GeoPoint } from './geocoding';

type Tags = Record<string,string>;
export type SpeedLimitValue = { limit:number; estimated:boolean };
export function parseMaxspeed(raw?:string){
  const m=raw?.trim().match(/^(\d{1,3})(?:\s*(mph|km\/h|kmh|kph))?$/i);
  if(!m)return;
  const limit=Math.round(Number(m[1])*(m[2]?.toLowerCase()==='mph'?1.609344:1));
  return limit>0 && limit<=200?limit:undefined;
}

// Tags are shared by every segment of a way. Resolve them only for nearby
// ways, and only once per immutable Overpass response.
type SpeedRules = { forward?: number; backward?: number; allowEstimate: boolean };
const speedRules = new WeakMap<Tags, SpeedRules>();
function rulesFor(tags: Tags) {
  const cached = speedRules.get(tags);
  if (cached) return cached;
  const keys = Object.keys(tags);
  const variable = keys.some((key) => /^maxspeed:.*\b(conditional|lanes)\b/.test(key))
    || (!!tags['maxspeed:variable'] && tags['maxspeed:variable'] !== 'no') || !!tags['oneway:conditional'];
  const value = (dir: string) => parseMaxspeed(tags['maxspeed:motorcar:' + dir] ?? tags['maxspeed:motorcar']
    ?? tags['maxspeed:motor_vehicle:' + dir] ?? tags['maxspeed:motor_vehicle']
    ?? tags['maxspeed:' + dir] ?? tags.maxspeed);
  const explicit = keys.some((key) => /^maxspeed:(forward|backward|motor_vehicle|motorcar)(:|$)/.test(key))
    || (!!tags.maxspeed && !/^TR:(URBAN|RURAL|TRUNK|MOTORWAY|LIVING_STREET|WALK)$/i.test(tags.maxspeed.trim()));
  const rules: SpeedRules = variable ? { allowEstimate: false }
    : { forward: value('forward'), backward: value('backward'), allowEstimate: !explicit };
  speedRules.set(tags, rules);
  return rules;
}

function limitFor(tags: Tags, forward: boolean | undefined) {
  const limits = rulesFor(tags);
  if (forward === undefined) return limits.forward === limits.backward ? limits.forward : undefined;
  return forward ? limits.forward : limits.backward;
}

/*
 * YOLA GÖRE HIZ SINIRI (15 Aralık 2026, kullanıcı: "hızları göstermiyor", "yolun türüne göre sağlam bir algoritma").
 * Türkiye'de OSM yollarının çoğunda maxspeed etiketi yok; gösterge yalnız etiketli yollarda sınır gösteriyordu.
 * Sıra: 1) yolun kendi maxspeed etiketi (yön ve araç türüne göre) → kesin; 2) "TR:urban/TR:rural/TR:motorway" gibi
 * bölge etiketi → yasal sınır; 3) yol sınıfı + yerleşim yeri + bölünmüş yol → Karayolları Trafik Yönetmeliği'nin
 * otomobil sınırı (yerleşim içi 50, dışı 90, bölünmüş yol 110, otoyol 120, yaya öncelikli 20, servis 30).
 * Yerleşim yeri: etiket, yoksa adı (Cadde/Sokak/Bulvar/Mahalle Türkiye'de kent içi adlandırmadır), aydınlatma,
 * kaldırım ve çevredeki konut sokağı yoğunluğu. Tahmin "≈" ve kesikli levhayla gösterilir; tahminle sesli/titreşimli
 * hız uyarısı verilmez.
 */
const URBAN_NAME=/(?:^|[^\p{L}])(cadde|caddesi|cad|cd|sokak|sokağı|sok|sk|bulvar|bulvarı|blv|bulv|mahalle|mahallesi|mah|meydan|meydanı|çarşı|çarşısı|street|avenue)(?=$|[^\p{L}])/iu;
const ZONE_LIMIT:Record<string,number>={ URBAN:50, RURAL:90, TRUNK:110, MOTORWAY:120, LIVING_STREET:20, WALK:10 };
function zoneOf(tags:Tags){
  for(const raw of [tags.maxspeed, tags['maxspeed:type'], tags['source:maxspeed'], tags['zone:traffic']]){
    const zone=raw?.toUpperCase().match(/^TR:([A-Z_]+)/)?.[1] ?? raw?.toUpperCase().match(/\b(URBAN|RURAL|MOTORWAY|TRUNK|LIVING_STREET)\b/)?.[1];
    if(zone && ZONE_LIMIT[zone])return zone;
  }
}
const divided=(tags:Tags)=>/^(yes|-1|true|1)$/.test(tags.oneway ?? '') || tags.dual_carriageway==='yes'
  || Number(tags['lanes:forward'] ?? 0)>=2 || Number(tags.lanes ?? 0)>=4;
const namedStreet=(tags:Tags)=>URBAN_NAME.test(tags.name ?? '') || URBAN_NAME.test(tags['name:tr'] ?? '');
function legalLimit(tags:Tags, urbanArea:boolean){
  const zone=zoneOf(tags);
  if(zone==='MOTORWAY' || zone==='LIVING_STREET' || zone==='WALK')return ZONE_LIMIT[zone];
  const hint=zone==='URBAN' ? true : zone==='RURAL' || zone==='TRUNK' ? false : undefined;
  const town=hint ?? (namedStreet(tags) || tags.sidewalk==='both' || urbanArea);
  switch(tags.highway){
    case 'motorway': return 120;
    case 'motorway_link': return town ? 50 : 70;
    case 'trunk': return town ? (divided(tags) ? 70 : 50) : divided(tags) || zone==='TRUNK' ? 110 : 90;
    case 'trunk_link': return town ? 50 : 70;
    case 'primary': case 'secondary': return town ? 50 : divided(tags) ? 110 : 90;
    case 'tertiary': case 'unclassified': return town ? 50 : 90;
    case 'primary_link': case 'secondary_link': case 'tertiary_link': return 50;
    case 'residential': return 50;
    case 'living_street': return 20;
    case 'service': return tags.service==='parking_aisle' || tags.service==='driveway' ? 20 : 30;
    case 'road': return town ? 50 : undefined;
    default: return undefined;
  }
}
const townRoads=new Set(['residential','living_street']);
// Yakın çevrede (~±250 m) ayrı konut sokağı / adı sokak olan yol sayısı: kent içinde rotaya onlarca sokak değer.
function looksUrban(grid:Grid,x:number,y:number){
  const seen=new Set<OverpassElement>();
  for(let i=x-2;i<=x+2;i++)for(let j=y-2;j<=y+2;j++)for(const seg of grid.get(cell(i,j)) ?? [])
    if(townRoads.has(seg.tags.highway) || seg.tags.lit==='yes' || namedStreet(seg.tags)){
      seen.add(seg.way);
      if(seen.size>=4)return true;
    }
  return seen.size>=4;
}
/** OSM verisi yokken (Overpass yanıt vermedi) yalnız yol adından: kent içi sokak/cadde 50, otoyol 120. */
export function limitFromRoadName(road?:string):SpeedLimitValue|undefined{
  if(!road)return;
  if(/(?:^|[^\p{L}])(O-?\s?\d+|otoyol|otoyolu)(?=$|[^\p{L}\d])/iu.test(road))return {limit:120,estimated:true};
  if(URBAN_NAME.test(road))return {limit:50,estimated:true};
}

const normalize=(name?:string)=>name?.trim().toLocaleLowerCase('tr-TR')
  .replace(/\b(caddesi|cad)\b/g,'cd').replace(/\b(sokak|sokağı|sok)\b/g,'sk')
  .replace(/[.\s-]/g,'');
type Segment={lat:number;lon:number;dx:number;dy:number;length2:number; bearing:number;
  road?:string; ref?:string; tags:Tags; way:OverpassElement};
type Grid=Map<number,Segment[]>;
const memo=new WeakMap<OverpassElement[],Grid>();
const cell=(x:number,y:number)=>y*500000+x;
// Bucket segments once per response. A GPS tick looks up only the local cell.
function index(roads:OverpassElement[]) {
  const cached=memo.get(roads);
  if(cached)return cached;
  const grid:Grid=new Map();
  for(const way of roads){
    const points=way.geometry, tags=way.tags;
    if(!tags || !points)continue;
    const road=normalize(tags.name), ref=normalize(tags.ref);
    for(let i=1;i<points.length;i++){
      const a=points[i-1], b=points[i];
      if(!a || !b || ![a.lat,b.lat,a.lon,b.lon].every(Number.isFinite))continue;
      const dx=b.lon-a.lon, dy=b.lat-a.lat;
      const sx=dx*Math.cos(a.lat*Math.PI/180), length2=sx*sx+dy*dy;
      if(!length2)continue;
      const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*2000);
      if(steps>20000)continue;
      const seg={lat:a.lat,lon:a.lon,dx,dy,length2,bearing:Math.atan2(sx,dy)*180/Math.PI,road,ref,tags,way};
      let last=NaN;
      for(let n=0;n<=steps;n++){
        const k=cell(Math.floor((a.lon+dx*n/steps)*1000),Math.floor((a.lat+dy*n/steps)*1000));
        if(k===last)continue;
        last=k;
        const bucket=grid.get(k);
        if(bucket)bucket.push(seg);else grid.set(k,[seg]);
      }
    }
  }
  memo.set(roads,grid);
  return grid;
}

export function pickSpeedLimit(elements:OverpassElement[],point:GeoPoint,heading?:number,road?:string):SpeedLimitValue|undefined{
  const grid=index(elements), name=normalize(road);
  const x=Math.floor(point.longitude*1000), y=Math.floor(point.latitude*1000);
  const cos=Math.cos(point.latitude*Math.PI/180);
  const directed=heading!=null && heading>=0 && Number.isFinite(heading);
  const candidates=new Map<OverpassElement,{score:number;limit?:number;conflict:boolean;tags:Tags}>();
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
    const bucket=grid.get(cell(i,j));
    if(!bucket)continue;
    for(const seg of bucket){
      const px=(point.longitude-seg.lon)*cos, py=point.latitude-seg.lat, dx=seg.dx*cos;
      const t=Math.min(1,Math.max(0,(px*dx+py*seg.dy)/seg.length2));
      const gap=Math.hypot(px-dx*t,py-seg.dy*t)*111320;
      if(gap>17)continue;
      const delta=directed?Math.abs(((heading-seg.bearing+540)%360)-180):0;
      const angle=Math.min(delta,180-delta);
      if(angle>42)continue;
      const oneWay=seg.tags.oneway;
      const forward=directed?delta<90:undefined;
      if((forward===false && /^(yes|true|1)$/.test(oneWay)) || (forward===true && oneWay==='-1'))continue;
      const match=name && (name===seg.road || name===seg.ref);
      const conflict=Boolean(name && seg.road && !match);
      // Select by geometry, never by availability of a speed tag. An untagged
      // ramp must block a tagged parallel carriageway even if it has no name.
      const score=gap+angle*.26-(match?2:0);
      const previous=candidates.get(seg.way);
      if(!previous || score<previous.score)candidates.set(seg.way,{score,limit:limitFor(seg.tags,forward),conflict,tags:seg.tags});
    }
  }
  const ranked=[...candidates.values()].sort((a,b)=>a.score-b.score);
  const best=ranked[0];
  if(!best || best.conflict)return;
  if(best.limit){
    if(ranked.some(c=>c.score-best.score<3 && c.limit!==best.limit))return;
    return {limit:best.limit,estimated:false};
  }
  // Etiketsiz: yakın bir yol etiketliyse (paralel kol) ya da yol sınıfları belirsizse tahmin verme.
  // A missing direction, an unsupported explicit limit or a conditional
  // restriction is evidence of uncertainty. Do not replace it with a guess.
  if (!rulesFor(best.tags).allowEstimate) return;
  if (ranked.some((other) => other !== best && other.score - best.score < 8 && !rulesFor(other.tags).allowEstimate)) return;
  const urban=looksUrban(grid,x,y);
  const estimate=legalLimit(best.tags,urban);
  if(!estimate || ranked.some(c=>c!==best && c.score-best.score<3 && (c.limit || legalLimit(c.tags,urban)!==estimate)))return;
  return {limit:estimate,estimated:true};
}
