import { useEffect, useMemo, useRef, useState } from 'react';
import { overpassQuery } from './osmPlaces';
import type { OverpassElement } from './osmPlaces';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

import { limitFromRoadName, pickSpeedLimit, type SpeedLimitValue } from './roadLimits';
export { pickSpeedLimit, parseMaxspeed, type SpeedLimitValue } from './roadLimits';

const roadFilter = '["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]';

export type SpeedCorridor = { key: string; line: GeoPoint[]; elements: OverpassElement[] };

/**
 * ÖNÜNDEKİ 5 KM'NİN HIZ SINIRLARI (2 Aralık 2026): rota boyunca tek bir Overpass sorgusu (her 1 km'de pencere kayar).
 * Sinyal giderse sınır bu bellekten okunur; indirme başarısız olursa eldeki pencere korunur, geride kalan pencere
 * yenisi gelince bellekten silinir.
 */
export function useRouteSpeedLimits(enabled: boolean, slice: { key: string; line: GeoPoint[] } | undefined) {
  const [corridor, setCorridor] = useState<SpeedCorridor | undefined>(undefined);
  // Başarısız indirme yeniden denenir (6 / 15 / 30 sn): eskiden ilk pencere düşerse pencere 1 km kayana kadar sınır yoktu.
  const [retry, setRetry] = useState(0);
  const key = enabled && slice ? slice.key : undefined;
  useEffect(() => { setRetry(0); }, [key]);
  useEffect(() => {
    if (!enabled) { setCorridor(undefined); return undefined; }
    if (!slice) return undefined;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // ~120 m'de bir nokta (en çok 70): Overpass "around" çoklu nokta ile hat çevresini sorar.
    const points: GeoPoint[] = [];
    for (const point of slice.line) if (!points.length || distanceMeters(points[points.length - 1], point) >= 120) points.push(point);
    const end=slice.line[slice.line.length-1];
    if(end && points[points.length-1]!==end)points.push(end);
    if(!points.length)return;
    const step = Math.max(1, Math.ceil(points.length / 70));
    const coords = points.filter((_, index) => index % step === 0 || index === points.length - 1)
      .map((point) => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5)).join(',');
    // Include untagged roads so the closest road wins even without a known limit.
    const query = '[out:json][timeout:25];way(around:55,' + coords + ')' + roadFilter + ';out tags geom;';
    const line = slice.line;
    const sliceKey = slice.key;
    overpassQuery(query, controller.signal, 25_000, 5_000)
      .then((response) => { if(response.remark) throw Error(response.remark); if (!controller.signal.aborted) setCorridor({ key: sliceKey, line, elements: response.elements ?? [] }); })
      .catch(() => {
        if (controller.signal.aborted || retry >= 3) return;
        timer = setTimeout(() => setRetry((value) => value + 1), [6_000, 15_000, 30_000][retry]);
      });
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, retry]);
  // Consecutive 5 km windows overlap. Keep matching their actual segments during
  // refresh, but discard geometry immediately on a route revision or a GPS jump.
  if(!enabled || !key || !corridor)return;
  const [revision,bucket]=key.split(':');
  const [oldRevision,oldBucket]=corridor.key.split(':');
  if(key===corridor.key || (revision===oldRevision && Number(bucket)-Number(oldBucket)===1))return corridor;
  return undefined;
}

// Cache geometry, never a previous sign. Heading and position are always the current fix.
export function useSpeedLimit(enabled:boolean, point:GeoPoint|undefined, heading:number|undefined, road:string|undefined, corridor?:SpeedCorridor) {
  const [nearby,setNearby]=useState<{point:GeoPoint;elements:OverpassElement[]}>();
  const last=useRef<{point:GeoPoint;at:number;abort:AbortController}|undefined>(undefined);
  useEffect(()=>{
    if(!enabled || corridor || !point){
      last.current?.abort.abort();
      last.current=undefined;
      setNearby(undefined);
      return;
    }
    const old=last.current;
    if(old && Date.now()-old.at<6000)return;
    if(old && distanceMeters(old.point,point)<90 && Date.now()-old.at<45000)return;
    old?.abort.abort();
    const abort=new AbortController();
    last.current={point,at:Date.now(),abort};
    const query='[out:json][timeout:8];way(around:180,'+point.latitude.toFixed(5)+','+point.longitude.toFixed(5)+')'+roadFilter+';out tags geom;';
    void overpassQuery(query,abort.signal,8000,3000).then(response=>{
      if(!abort.signal.aborted && !response.remark)setNearby({point,elements:response.elements??[]});
    }).catch(()=>{if(!abort.signal.aborted && last.current)last.current.at-=39000;});
  },[enabled,point?.latitude,point?.longitude,corridor]);
  useEffect(()=>()=>last.current?.abort.abort(),[]);
  const elements=corridor?.elements ?? (point && nearby && distanceMeters(point,nearby.point)<145?nearby.elements:undefined);
  const picked=useMemo(()=>!enabled || !point ? undefined : elements ? pickSpeedLimit(elements,point,heading,road) : limitFromRoadName(road),
    [enabled,point?.latitude,point?.longitude,heading,road,elements]);
  // Kavşakta ya da iki yol arasında seçim bir an boş kalınca levha yanıp sönmesin: son sınır 8 sn / 150 m korunur.
  // Kesin sınır, aynı yerde gelen tahminle ezilmez.
  const held=useRef<{value:SpeedLimitValue;point:GeoPoint;at:number}|undefined>(undefined);
  if(!enabled || !point){ held.current=undefined; return undefined; }
  const now=Date.now();
  const keep=held.current && now-held.current.at<8000 && distanceMeters(held.current.point,point)<150 ? held.current : undefined;
  if(picked && !(keep && !keep.value.estimated && picked.estimated && now-keep.at<3000)){
    held.current={value:picked,point,at:now};
    return picked;
  }
  return keep?.value;
}
