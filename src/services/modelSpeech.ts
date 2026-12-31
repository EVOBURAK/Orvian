import { Directory, File, Paths } from 'expo-file-system';
import { currentLanguage } from '../i18n';
import { modelClips } from '../data/modelClips';
import { navText } from '../i18n/navigation';
import { canSpeak } from './phoneVoice';
import { api, apiBase, apiToken } from './social/api';

type Part = {id:string;text:string;ready:boolean};
const files = new Map<string,string>();
const pending = new Set<string>();
const listeners = new Map<string, Set<()=>void>>();
const key = (lang:string,text:string)=>lang+'|'+text;

/*
 * HAZIR KAYITLAR (15 Aralık 2026): Expo güncellemesi en çok 1000 dosya taşıyabildiği için sesli yönlendirme kayıtları
 * artık uygulama paketinde değil. `modelClips` yalnız cümle → sunucu kimliği listesi; kayıtlar
 * GET /v1/guidance/<kimlik> adresinden (kimliksiz, Cloudflare önbelleğinde) indirilip belgeler klasöründe kalıcı saklanır.
 * Uygulama açıldıktan biraz sonra o dilin bütün kayıtları arka planda iner (~7 MB, bir kez); rotadaki cümleler öne alınır.
 * Kaydı henüz inmemiş cümle çalınmaz (sesli yönlendirme genel cümleye düşer ya da o uyarıyı atlar), sırası öne alınır.
 */
let folder: Directory | undefined;
function clipFolder() {
  if (!folder) {
    folder = new Directory(Paths.document, 'orvian-voice');
    try { if (!folder.exists) folder.create({ intermediates: true, idempotent: true }); } catch { /* sonraki indirmede yeniden denenir */ }
  }
  return folder;
}
const onDisk = new Map<string, string | null>();
function clipUri(id: string) {
  const known = onDisk.get(id);
  if (known !== undefined) return known ?? undefined;
  try {
    const file = new File(clipFolder(), id + '.mp3');
    const uri = file.exists && file.size > 500 ? file.uri : null;
    onDisk.set(id, uri);
    return uri ?? undefined;
  } catch { return undefined; }
}
const queued: string[] = [];
const queuedSet = new Set<string>();
const failedAt = new Map<string, number>();
let workers = 0;
function enqueue(ids: readonly string[], first = false) {
  // An initial preload may already have queued the next turn behind hundreds of clips.
  if (first && queued.length) {
    const wanted = new Set(ids);
    for (let i = queued.length - 1; i >= 0; i--) {
      if (!wanted.has(queued[i])) continue;
      queuedSet.delete(queued[i]);
      queued.splice(i, 1);
    }
  }
  const fresh = [...new Set(ids)].filter((id) => !clipUri(id) && !queuedSet.has(id) && Date.now() - (failedAt.get(id) ?? 0) > 60_000);
  fresh.forEach((id) => queuedSet.add(id));
  if (first) queued.unshift(...fresh); else queued.push(...fresh);
  while (workers < 3 && queued.length) {
    workers += 1;
    void work().finally(() => { workers -= 1; });
  }
}
async function work() {
  for (let id = queued.shift(); id; id = queued.shift()) {
    const file = new File(clipFolder(), id + '.mp3');
    try {
      if (file.exists) file.delete();
      await File.downloadFileAsync(apiBase + '/v1/guidance/' + id, file, { idempotent: true });
      if (file.exists && file.size > 500) onDisk.set(id, file.uri);
      else { failedAt.set(id, Date.now()); try { file.delete(); } catch { /* yok */ } }
    } catch { failedAt.set(id, Date.now()); }
    queuedSet.delete(id);
  }
}
/** O dilin bütün hazır kayıtlarını arka planda indirir (inmiş olanları atlar). */
export function preloadVoice(lang: string = currentLanguage()) {
  if (!apiBase) return;
  if (lang !== 'tr' && lang !== 'en') return;
  const prefix = lang + '|';
  enqueue(Object.entries(modelClips).filter(([text, id]) => id && text.startsWith(prefix)).map(([, id]) => id!));
}
/** Bu cümlelerin kayıtlarını sıranın başına alır. */
export function prioritizeVoice(texts: readonly string[], lang: string = currentLanguage()) {
  if (!apiBase || (lang !== 'tr' && lang !== 'en')) return;
  enqueue(texts.map((text) => modelClips[key(lang, text)]).filter((id): id is string => Boolean(id)), true);
}

export function renderedSpeech(text:string,lang:string=currentLanguage()) {
  const id = modelClips[key(lang,text)];
  if (id) {
    const uri = clipUri(id);
    if (!uri && apiBase) enqueue([id], true);
    return uri;
  }
  return files.get(key(lang,text));
}

// Only the optional sponsor can wait for the model. A turn never waits for I/O.
export function prepareSponsor(text:string,ready:()=>void){
  const lang=currentLanguage();
  if(canSpeak(lang) || renderedSpeech(text)){
    ready();
    return;
  }
  if(!apiToken() || (lang!=='tr' && lang!=='en'))return;
  const id=key(lang,text);
  const callbacks=listeners.get(id) ?? new Set<()=>void>();
  listeners.set(id,callbacks);
  function cancel(){
    clearTimeout(timeout);
    callbacks.delete(finish);
    if(!callbacks.size)listeners.delete(id);
  }
  function finish(){cancel();ready();}
  const timeout=setTimeout(cancel,60000);
  callbacks.add(finish);
  warmVoice([],text);
  return cancel;
}

// Only generic directions and public sponsor copy. No coordinates, personal names or addresses.
export function warmVoice(cues:string[],sponsor?:string,meters?:number) {
  const lang=currentLanguage();
  prioritizeVoice([meters?navText('distance',meters):'',...cues.map(c=>navText(c))].filter(Boolean),lang);
  if(!apiToken() || (lang!=='tr' && lang!=='en'))return;
  const texts=[...new Set([sponsor??'',meters?navText('distance',meters):'',...cues.map(c=>navText(c))])].filter(text=>text&&!modelClips[key(lang,text)]&&!renderedSpeech(text,lang)&&!pending.has(key(lang,text))).slice(0,12);
  if(!texts.length)return;
  texts.forEach(text=>pending.add(key(lang,text)));
  async function request(){
    let queue=texts;
    for(const delay of [0,1400,3000,5500,9000,15000]){
      if(!queue.length || currentLanguage()!==lang || !apiToken())break;
      if(delay)await new Promise<void>(resolve=>setTimeout(resolve,delay));
      if(currentLanguage()!==lang || !apiToken())break;
      const result=await api<{items:Part[]}>('/v1/guidance',{method:'POST',body:{texts:queue,lang},timeoutMs:5500}).catch(()=>null);
      if(!result)continue;
      const items=result.items.filter(item=>queue.includes(item.text));
      queue=[];
      for(const item of items){
        if(!/^[a-f0-9]{32}$/.test(item.id))continue;
        const file=new File(Paths.cache,'orv-'+item.id+'.mp3');
        if(!file.exists || file.size<500){
          if(!item.ready){queue.push(item.text);continue;}
          // Skip cached empty responses from the old binary endpoint. A failed download
          // must not mark the clip ready or prevent other turns from being cached.
          try{
            await File.downloadFileAsync(apiBase+'/v1/guidance/'+item.id+'?v=2',file,{idempotent:true});
            if(!file.exists || file.size<500){queue.push(item.text);continue;}
          }catch{queue.push(item.text);continue;}
        }
        const id=key(lang,item.text);
        files.set(id,file.uri);
        listeners.get(id)?.forEach(notify=>notify());
      }
    }
  }
  void request().catch(()=>{}).finally(()=>texts.forEach(text=>pending.delete(key(lang,text))));
}
