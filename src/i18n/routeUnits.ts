import { currentLanguage, currentLocale, numberFirst, t } from './index';
import { arrivalTime as arrival, durationDelta as delta, formatDistance as distance,formatDuration as duration, maneuverDistance as turn } from '../routing';
const units={
  tr:['sa','dk'], en:['h','min'], de:['Std.','Min.'], fr:['h','min'], it:['h','min'], es:['h','min'],
  az:['saat','dəq'], ru:['ч','мин'], ko:['시간','분'], ja:['時間','分'], zh:['小时','分钟'], ar:['س','د'],
} as const;
export function localTimeUnit(unit:string){return units[currentLanguage()][unit==='sa'?0:1];}
export function localNumber(s:string){
  return ['en','ko','ja','zh','ar'].includes(currentLanguage())?s.replace(',','.'):s;
}
/** Uzaklık birimi: Rusçada "км" / "м", Arapçada "كم" / "م", diğer dillerde aynı. */
export function localDistanceUnit(unit:string){const code=currentLanguage();return code==='ru'?unit==='km'?'км':'м':code==='ar'?unit==='km'?'كم':'م':unit;}
const local=(s:string)=>numberFirst(localNumber(s).replace(/\b(km|m)$/,localDistanceUnit));
export const formatDistance=(n:number)=>local(distance(n));
export const maneuverDistance=(n:number)=>local(turn(n));
/** Hız birimi: "km/sa", "km/h", "км/ч". */
export function speedUnit(){const code=currentLanguage();return code==='tr'?'km/sa':code==='ru'?'км/ч':code==='az'?'km/saat':code==='zh'?'公里/时':code==='ar'?'كم/س':'km/h';}
/** Kayıtlı rotadaki hazır metin ("46,9 km", "1 sa 12 dk") seçili dilin birimleriyle. */
export const localRouteText=(s:string)=>numberFirst(localNumber(s).replace(/\b(sa|dk)\b/g,localTimeUnit).replace(/\b(km|m)\b/g,localDistanceUnit)
  .replace(/(sürüş|yürüyüş)$/,(word)=>t(word)));
/** Kuruş tutarı seçili dilin sayı biçimiyle: "1.234,50 ₺" / "1,234.50 ₺". */
export const localLira=(value:number)=>(value/100).toLocaleString(currentLocale(),{minimumFractionDigits:2,maximumFractionDigits:2})+' ₺';
export const formatDuration=(n:number)=>numberFirst(duration(n).replace(/\b(sa|dk)\b/g,localTimeUnit));
/** Tahminî varış saati: "08:20", ertesi gün "08:20 (yarın)", sonrası "08:20 (+2 gün)". */
export function arrivalTime(seconds:number,from?:Date){
  const text=arrival(seconds,from), later=/^(\S+) \((?:yarın|\+(\d+) gün)\)$/.exec(text);
  return later?later[1]+' ('+(later[2]?t('+{n} gün',{n:later[2]}):t('yarın'))+')':text;
}
/** Arapça satırda baştaki işaret sayının yanlış yanına geçer ("4+"): yön işareti sayıyla birlikte tutar. */
const signed=(s:string)=>currentLanguage()==='ar'&&/^[+−-]/.test(s)?'\u200E'+s:s;
/** İki rotanın süre farkı: "+4 dk" ya da "aynı süre". */
export const durationDelta=(seconds:number,baseline:number)=>signed(t(delta(seconds,baseline)).replace(/\b(sa|dk)\b/g,localTimeUnit));
/** Rota seçeneğinin adı; "Alternatif 2" sayılı olduğundan kalıpla çevrilir. */
export function routeLabel(label:string){
  const n=/^Alternatif (\d+)$/.exec(label)?.[1];
  return n?t('Alternatif {n}',{n}):t(label);
}
