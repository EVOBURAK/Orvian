import { createAudioPlayer } from 'expo-audio';
import { applyAudioMode, keepGuidanceAudible } from './audioMode';
import { renderedSpeech } from './modelSpeech';
import { canSpeak, loadPhoneVoices, speakGuidance } from './phoneVoice';
import { useCallback, useEffect, useRef } from 'react';
import { currentLanguage, type Language } from '../i18n';
import type { NavigationVoiceSpeed } from '../data/navigationAudio';

/*
 * İKİ SES ÜST ÜSTE BİNMEZ (30 Aralık 2026): iPhone'da `player.remove()` sesi DURDURMAZ, yalnız kayıttan düşürür; reklam,
 * çöp toplayıcı oynatıcıyı bırakana kadar dönüş uyarısının altında konuşmayı sürdürüyordu. Oynatıcı her zaman önce susturulur.
 * Kesilen reklamdan sonra yönlendirme kısa bir sessizlikle başlar; acil olmayan bilgiler ('patient') reklamı kesmez, bekler.
 */
const AFTER_AD_MS = 240;

// A preview is never allowed to interrupt live navigation. A maneuver can preempt a sponsor.
let owner: { session:symbol; stop:()=>void; preview:boolean } | undefined;
export function useNavigationAudio(speed: NavigationVoiceSpeed, {enabled,onPlaying,preview=false,locale,onVoiceError}: {
  enabled:boolean; onPlaying?:(value:boolean)=>void; preview?:boolean; locale?: Language; onVoiceError?: () => void;
}) {
  const session = useRef(Symbol('directions'));
  const version = useRef(0);
  const advertising = useRef(false);
  const language = locale ?? currentLanguage();
  const release = useRef<(()=>void)|undefined>(undefined);
  const error=useRef(onVoiceError);
  error.current=onVoiceError;
  const notify=useRef(onPlaying);
  notify.current=onPlaying;
  useEffect(()=>{
    if(!enabled)return;
    if (canSpeak(language)) void loadPhoneVoices();
    if(!preview)return keepGuidanceAudible();
    void applyAudioMode().catch(()=>{});
  },[enabled,preview,language]);
  const stop = useCallback(() => {
    version.current++;
    if (owner?.session !== session.current) return;
    owner=undefined;
    advertising.current=false;
    release.current?.();
    notify.current?.(false);
  }, []);
  useEffect(() => stop, [enabled, language, speed, stop]);
  const stopSponsor = useCallback(()=>{ if(advertising.current)stop(); }, [stop]);

  const play = useCallback((parts: readonly string[], interrupt: boolean | 'patient'=true, sponsor=false, onStart?:()=>void) => {
    if (!enabled || (owner && (owner.session !== session.current ? preview || !owner.preview : interrupt!==true && (interrupt==='patient' || sponsor || !advertising.current)))) return false;
    const queue=parts.filter(Boolean).map(text=>({text,source:renderedSpeech(text,language)}));
    const phone=canSpeak(language);
    if (!queue.length || (!phone && queue.some(item=>!item.source)))return false;
    const cutAd=advertising.current;
    owner?.stop();
    const id=++version.current;
    owner={session:session.current,stop,preview};
    advertising.current=sponsor;
    notify.current?.(true);
    const valid=()=>id===version.current && owner?.session===session.current;
    let started=false;
    if(phone){
      const quiet=setTimeout(()=>{if(valid())stop();},Math.max(16000,queue.reduce((sum,item)=>sum+item.text.length,0)*250));
      const silence=speakGuidance(queue.map(item=>item.text),language,sponsor?1:Number(speed),{
        start:()=>{if(valid())onStart?.();},
        failed:()=>{if(valid())error.current?.();},
        ended:()=>{clearTimeout(quiet);if(valid())stop();},
      });
      if(!silence){clearTimeout(quiet);stop();return false;}
      release.current=()=>{clearTimeout(quiet);release.current=undefined;silence();};
      return true;
    }
    const start = ():boolean => {
      if (!valid())return false;
      const clip=queue.shift();
      if(!clip?.source){stop();return true;}
      try{
        const player=createAudioPlayer(typeof clip.source==='number'?clip.source:{uri:clip.source},{updateInterval:80});
        let disposed=false;
        const fail=()=>{if(!disposed && valid())stop();};
        const loading=setTimeout(fail,3500);
        const expiry=setTimeout(fail,Math.max(16000,clip.text.length*250));
        release.current=()=>{
          disposed=true;
          clearTimeout(loading);clearTimeout(expiry);
          release.current=undefined;
          try{player.volume=0;player.pause();}catch{/* already unloaded */}
          try{player.remove();}catch{/* already unloaded */}
        };
        player.addListener('playbackStatusUpdate',state=>{
          if(disposed || !valid())return;
          if(state.playing || state.didJustFinish){
            clearTimeout(loading);
            if(!started){started=true;onStart?.();}
          }
          if(state.didJustFinish){release.current?.();start();}
        });
        player.setPlaybackRate(sponsor?1:Number(speed));
        player.play();
        return true;
      }catch{stop();return false;}
    };
    if(!cutAd)return start();
    const breath=setTimeout(()=>{release.current=undefined;start();},AFTER_AD_MS);
    release.current=()=>{clearTimeout(breath);release.current=undefined;};
    return true;
  }, [enabled, language, preview, speed, stop]);
  return { play, stop, stopSponsor };
}
