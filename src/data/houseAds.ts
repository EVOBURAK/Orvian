import { useEffect, useMemo, useState } from 'react';
import { api, apiBase, apiEnabled } from '../services/social/api';
import { prepareSponsor, warmVoice } from '../services/modelSpeech';
import { currentLanguage, t } from '../i18n';
import type { ImageSourcePropType } from 'react-native';

export type HouseAd = {
  id: string;
  /** Kartta büyük başlık. */
  title: string;
  /** Kısa açıklama (Geziler kartında başlığın altında, Keşfet'te konum satırında). */
  subtitle: string;
  /** Düğme metni (Geziler kartı). */
  action: string;
  source: ImageSourcePropType;
  url: string;
  speech?: string;
  province?: string;
  lang?: string;
};

/** Web adresi değil: ExternalLinkProvider bunu görünce işletme başvuru formunu açar. */
export const SPONSOR_FORM_URL = 'orvian:sponsor';

export const houseAds: readonly HouseAd[] = [
  {
    id: 'ad-orvian-partner',
    title: 'İşletmeni gezginlere tanıt',
    subtitle: 'Bu alanda otelini, restoranını ya da turunu göster.',
    action: 'Reklam ver',
    source: require('../../assets/experience/veyora-road-trip.webp'),
    url: SPONSOR_FORM_URL,
  },
];

export const isAdId = (id: string) => id.startsWith('ad-');

/** Reklamın yayın yeri; sürücü ekranındaki banner Keşfet reklamlarını kullanır. */
export type AdSlot = 'discover' | 'trips' | 'feed';
type Campaign = {slots?:AdSlot[]; id:string; title:string; subtitle:string; url:string; image:string; speech?:string; lang?:string; province?:string};
let cache:Campaign[] = [];
let refreshed = 0;
let inflight: Promise<Campaign[]> | undefined;
function load(fresh=false) {
  if (!fresh && Date.now()-refreshed<60000) return Promise.resolve(cache);
  return inflight ??= api<{ads:Campaign[]}>('/v1/campaigns?v=3',{auth:false,timeoutMs:6500}).then(({ads})=>{
    cache=ads.filter(ad=>ad.url.startsWith('https://') && ad.image.startsWith('https://'));
    refreshed=Date.now();
    return cache;
  }).finally(()=>{inflight=undefined;});
}
export function forRegion(ads:Campaign[],province?:string) {
  return ads.filter(ad=>!ad.province||ad.province===province)
    .sort((a,b)=>Number(Boolean(b.province))-Number(Boolean(a.province)));
}
export function campaignVoice(ads:Campaign[],province?:string){
  const lang=currentLanguage();
  const pool=forRegion(ads,province).filter(ad=>ad.speech?.trim() && ad.lang===lang);
  const matched=pool.filter(ad=>Boolean(ad.province)===Boolean(pool[0]?.province));
  const item=matched.length?matched[Math.floor(Date.now()/900000)%matched.length]:undefined;
  const prefix=lang==='tr'?'Sponsor mesajı':lang==='en'?'Sponsored message':t('Sponsor mesajı');
  return item?.speech ? prefix+'. '+item.speech : undefined;
}

export function preloadNavigationSponsor(province?:string) {
  if(!apiEnabled)return;
  void load().then(items=>{
    const speech=campaignVoice(items,province);
    if(speech)warmVoice([],speech);
  }).catch(()=>{});
}

// Refresh for each navigation session, even when Discover is still using its banner cache.
export function useNavigationSponsor(active:boolean,province?:string){
  const [ads,setAds]=useState<Campaign[]>([]);
  useEffect(()=>{
    if(!apiEnabled||!active){ setAds([]);return; }
    let live=true;
    void load(true).then(items=>{if(live)setAds(items);}).catch(()=>{
      if(live)setAds(Date.now()-refreshed<180000?cache:[]);
    });
    return ()=>{live=false;};
  },[active]);
  const lang=currentLanguage();
  const line=useMemo(()=>active?campaignVoice(ads,province):undefined,[active,ads,province,lang]);
  const [prepared,setPrepared]=useState<string>();
  useEffect(()=>{
    if(!line){setPrepared(undefined);return;}
    return prepareSponsor(line,()=>setPrepared(line));
  },[line]);
  return prepared===line ? line : undefined;
}
export function useCampaigns(active:boolean,province?:string,slot:AdSlot='discover'){
  const [ads,setAds]=useState(cache);
  useEffect(()=>{
    if(!apiEnabled||!active)return;
    let live=true;
    function sync(){void load().then(items=>{if(live)setAds(items);}).catch(()=>{if(live)setAds([]);});}
    if(refreshed)setAds(cache);
    sync();
    const interval=setInterval(sync,120000);
    return ()=>{live=false;clearInterval(interval);};
  },[active]);
  return useMemo(()=>{
    const valid=forRegion(ads,province).filter(ad=>ad.slots?ad.slots.includes(slot):slot!=='feed');
    if(slot==='feed'&&!valid.length)return [];
    return valid.length?valid.map(ad=>({id:'ad-'+ad.id,title:ad.title,subtitle:ad.subtitle,action:t('İncele'),url:ad.url,source:{uri:ad.image===apiBase+'/v1/campaigns/'+ad.id?ad.image+'?v=2':ad.image}})):houseAds.map(ad=>({...ad,title:t(ad.title),subtitle:t(ad.subtitle),action:t(ad.action)}));
  },[ads,province,slot]);
}
