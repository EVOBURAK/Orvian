import { currentLanguage } from './index';
import { formatDistance as distance,formatDuration as duration, maneuverDistance as turn } from '../routing';
const units={
  tr:['sa','dk'], en:['h','min'], de:['Std.','Min.'], fr:['h','min'], it:['h','min'], es:['h','min'],
  az:['saat','dəq'], ru:['ч','мин'], ko:['시간','분'], ja:['時間','分'], zh:['小时','分钟'],
} as const;
export function localTimeUnit(unit:string){return units[currentLanguage()][unit==='sa'?0:1];}
export function localNumber(s:string){
  return ['en','ko','ja','zh'].includes(currentLanguage())?s.replace(',','.'):s;
}
export const formatDistance=(n:number)=>localNumber(distance(n));
export const maneuverDistance=(n:number)=>localNumber(turn(n));
export const formatDuration=(n:number)=>duration(n).replace(/\b(sa|dk)\b/g,localTimeUnit);
