// Run with node scripts/test-navigation-audio.cjs. No credentials or network calls.
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
const original = Module._load;
const speech = [];
const players = [];
const files = new Map();
const playing = [];
const cleanup = [];
const modes = [];
let lang='tr';
const react = {
  useRef: current => ({current}),
  useEffect: fn => {const clean=fn(); if(clean)cleanup.push(clean);},
  useCallback: fn => fn,
};
const speechEngine = {
  VoiceQuality:{Enhanced:'enhanced'},
  getAvailableVoicesAsync:async()=>[{language:'tr-TR',quality:'enhanced',identifier:'voice-id'}],
  speak:(line,opts)=>speech.push({line,...opts}),
  stop: async()=>{},
};
const playerEngine = {
  setIsAudioActiveAsync: async active => assert.equal(active,true),
  setAudioModeAsync: async mode=>{modes.push(mode);},
  createAudioPlayer({uri}) {
    const player = {uri, addListener(_,callback){this.status=callback;},play(){this.playing=true;},
      setPlaybackRate(v){this.rate=v;},pause(){this.playing=false;},
      // iPhone gibi: remove() çalan sesi susturmaz.
      remove(){this.removed=true;}};
    players.push(player);
    return player;
  }
};
Module._load=function(id,...args){
  if(id==='react')return react;
  if(id==='expo-speech')return speechEngine;
  if(id==='expo-audio')return playerEngine;
  if(id==='./modelSpeech'||id==='../services/modelSpeech')return {warmVoice(){},renderedSpeech:t=>files.get(t)};
  if(id==='../i18n')return {currentLocale:()=>lang+'-TR',currentLanguage:()=>lang,t:x=>x};
  if(id==='../services/social/api'||id.endsWith('.webp'))return {};
  return original.call(this,id,...args);
};
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpile(fs.readFileSync(file,'utf8'),
  {esModuleInterop:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}),file);
const {useNavigationAudio}=require('../src/services/navigationAudio.ts');
const {modelClips} = require('../src/data/modelClips.ts');
const {replayPrompt} = require('../src/services/replayGuidance.ts');
// These clips are streamed by id, not bundled as local mp3 files.
const clips = new Set(Object.keys(modelClips));
for(const [line,id] of Object.entries(modelClips))assert.match(id,/^[a-f0-9]{32}$/,line);
assert.equal(replayPrompt(NaN,25,100,false,false),undefined);
assert.equal(replayPrompt(-1,25,100,false,false),undefined);
assert.deepEqual(replayPrompt(25,25,100,false,false),{kind:'turn'});
assert.deepEqual(replayPrompt(74,25,100,false,false),{kind:'metres',amount:75});
assert.deepEqual(replayPrompt(423,25,100,false,false),{kind:'metres',amount:420});
assert.deepEqual(replayPrompt(985,25,100,false,false),{kind:'kilometres',amount:1});
assert.equal(replayPrompt(15,12,50,false,false).kind,'continue');
assert.equal(replayPrompt(5,25,100,true,false).kind,'approach-arrival');
assert.equal(replayPrompt(4000,25,100,false,false).kind,'continue');
assert.equal(replayPrompt(100,25,100,false,true).kind,'continue');
for(const language of ['tr','en']){
  const dict=require('../src/i18n/navigation-west.json')[language];
  for (const cue of ['start','walk-start','bike-start','arrival','left','right','reroute','updated','speeding','continue','then','gps-lost','gps-back']){
    assert(clips.has(language+'|'+dict[cue]),cue);
  }
  for(let meters=20;meters<=520;meters+=5){
    const step=meters>225?10:5;
    assert(clips.has(language+'|'+dict.distance.replace('#',Math.round(meters/step)*step)),String(meters));
  }
  for (const distance of [1,2,3,5]) {
    const prompt = distance === 1 ? dict['distance-1km'] : dict['distance-km'].replace('#',distance);
    assert(clips.has(language+'|'+prompt),prompt);
  }
  for(let exit=1;exit<=12;exit++)assert(clips.has(language+'|'+dict.circle.replace('#',exit)),String(exit));
}
console.log(clips.size+' confirmed model clips.');
// Ekran kilitliyken yalnız canlı yönlendirme sürer; önizleme bunu ne açar ne kapatır.
{
  const before=cleanup.length;
  const inBackground=()=>modes.at(-1).shouldPlayInBackground;
  useNavigationAudio('1',{enabled:true,preview:true});
  assert.equal(inBackground(),false);
  useNavigationAudio('1',{enabled:false});
  assert.equal(inBackground(),false);
  useNavigationAudio('1',{enabled:true});
  assert.equal(inBackground(),true);
  useNavigationAudio('1',{enabled:true,preview:true});
  assert.equal(inBackground(),true,'önizleme navigasyon sesini arka planda susturmamalı');
  cleanup.splice(before).forEach(fn=>fn());
  assert.equal(inBackground(),false);
}
const {campaignVoice}=require('../src/data/houseAds.ts');
async function test(){
  const ads=[{lang:'tr',speech:'Türkiye'},{province:'Manisa',lang:'tr',speech:'Manisa'},{lang:'en',speech:'English'}];
  assert.equal(campaignVoice(ads,'Manisa'),'Sponsor mesajı. Manisa');
  assert.equal(campaignVoice(ads,'İzmir'),'Sponsor mesajı. Türkiye');
  lang='en';assert.equal(campaignVoice(ads,'Manisa'),'Sponsored message. English');
  lang='fr';assert.equal(campaignVoice(ads),undefined);
  lang='tr';
  const a=useNavigationAudio('1',{enabled:true,onPlaying:b=>playing.push(b)});
  const b=useNavigationAudio('1',{enabled:true,preview:true});
  assert(!a.play(['Özel adres']));
  assert(!a.play(['Sponsor mesajı. Manisa'],false,true));
  for(const item of ['Başla','Sponsor mesajı. Manisa','Önizleme','Buzlanma','Sağa dönün'])files.set(item,item+'.mp3');
  assert(b.play(['Önizleme']));
  assert(a.play(['Başla']));
  assert(players[0].removed);
  assert(!b.play(['Önizleme']));
  assert(!a.play(['Sponsor mesajı. Manisa'],false,true));
  players.at(-1).status({didJustFinish:true});
  let heard=0;
  assert(a.play(['Sponsor mesajı. Manisa'],false,true,()=>heard++));
  assert.equal(heard,0);
  const sponsor=players.at(-1);
  sponsor.status({playing:true});sponsor.status({playing:true});
  assert.equal(heard,1);
  assert(!a.play(['Sağa dönün'],'patient'), 'acil olmayan bilgi reklamı kesmez');
  assert(sponsor.playing);
  assert(a.play(['Buzlanma'],false));
  assert(sponsor.removed);
  assert(!sponsor.playing,'kesilen reklam susmalı');
  assert.equal(players.at(-1),sponsor,'uyarı reklamın üstüne binmez');
  await new Promise(done=>setTimeout(done,300));
  assert.equal(players.at(-1).uri,'Buzlanma.mp3');
  assert.equal(players.filter(item=>item.playing).length,1);
  assert(!a.play(['Sağa dönün'],false), 'manual replay must not interrupt a warning');
  assert(!a.play(['Eksik mesafe','Sağa dönün'],false), 'never omit a missing distance');
  sponsor.status({didJustFinish:true});
  assert.equal(playing.at(-1),true);
  assert(a.play(['Başla','Sağa dönün']));
  players.at(-1).status({didJustFinish:true});
  assert.equal(players.at(-1).uri,'Sağa dönün.mp3');
  players.at(-1).status({didJustFinish:true});
  assert(a.play(['Sponsor mesajı. Manisa'],false,true));
  a.stopSponsor();
  assert(players.at(-1).removed);
  assert.equal(players.filter(item=>item.playing).length,0);
  assert.equal(playing.at(-1),false);
  assert.equal(speech.length,0);
  const {loadPhoneVoices,canSpeak}=require('../src/services/phoneVoice.ts');
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const east=require('../src/i18n/navigation-east.json');
  const west=require('../src/i18n/navigation-west.json');
  await loadPhoneVoices();
  for(const [code,words] of Object.entries({...west,...east})){
    if(code==='tr' || code==='en'){assert(!canSpeak(code));continue;}
    lang=code;
    assert(canSpeak(code),'incomplete voice inventory must not silence '+code);
    const voice=useNavigationAudio('0.85',{enabled:true});
    const before=speech.length;
    assert(voice.play([words.distance.replace('#','200'),words.right]));
    await tick();
    assert.equal(speech.length,before+1);
    const line=speech.at(-1);
    assert(line.language.startsWith(code==='az'?'tr':code),code);
    assert.equal(line.useApplicationAudioSession,true);
    assert.equal(line.rate,.85);
    line.onStart();line.onDone();
    voice.stop();
  }
  lang='fr';
  speechEngine.getAvailableVoicesAsync=async()=>[{language:'fr_FR',identifier:'fr-local',quality:'Enhanced'}];
  await loadPhoneVoices();
  const fr=useNavigationAudio('1',{enabled:true});
  fr.play(['Tournez à droite']);
  await tick();
  const bad=speech.at(-1);
  assert.equal(bad.voice,'fr-local');
  bad.onError();
  await tick();
  assert.equal(speech.at(-1).voice,undefined);
  assert.equal(speech.at(-1).language,'fr-FR');
  bad.onDone();
  assert(!fr.play(['Late'],false));
  speech.at(-1).onDone();
  const count=speech.length;
  fr.play(['Obsolete']);fr.play(['Now']);await tick();
  assert.equal(speech.length,count+1);
  assert.equal(speech.at(-1).line,'Now');
  fr.stop();
  console.log('10 device voice languages, locale fallback, audio session and cancellation passed.');
  console.log('Regional ads, model-only audio, priority, previews and stale callbacks passed.');
}
test().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>cleanup.forEach(fn=>fn()));
