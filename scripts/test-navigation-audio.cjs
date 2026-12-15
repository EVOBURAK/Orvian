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
  setAudioModeAsync: async()=>{},
  createAudioPlayer({uri}) {
    const player = {uri, addListener(_,callback){this.status=callback;},play(){this.playing=true;},
      setPlaybackRate(v){this.rate=v;},remove(){this.playing=false;this.removed=true;}};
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
const path = require('node:path');
const index=path.resolve(__dirname,'../src/data/modelClips.ts');
const source=fs.readFileSync(index,'utf8');
const clips=new Set();
for(const [,phrase,file] of source.matchAll(/  (".+?"): require\('(.+?\.mp3)'\)/g)){
  const contents=fs.readFileSync(path.resolve(path.dirname(index),file));
  assert(contents.length>500 && contents.subarray(0,3).toString()==='ID3',file);
  clips.add(JSON.parse(phrase));
}
for(const language of ['tr','en']){
  const dict=require('../src/i18n/navigation-west.json')[language];
  for (const cue of ['start','walk-start','bike-start','arrival','left','right','reroute','updated','speeding','continue','then','gps-lost','gps-back']){
    assert(clips.has(language+'|'+dict[cue]),cue);
  }
  for(let meters=20;meters<=520;meters+=5){
    const step=meters>225?10:5;
    assert(clips.has(language+'|'+dict.distance.replace('#',Math.round(meters/step)*step)),String(meters));
  }
  for(let exit=1;exit<=12;exit++)assert(clips.has(language+'|'+dict.circle.replace('#',exit)),String(exit));
}
console.log(clips.size+' confirmed model clips.');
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
  assert(a.play(['Buzlanma'],false));
  assert(sponsor.removed);
  sponsor.status({didJustFinish:true});
  assert.equal(playing.at(-1),true);
  assert(a.play(['Başla','Sağa dönün']));
  players.at(-1).status({didJustFinish:true});
  assert.equal(players.at(-1).uri,'Sağa dönün.mp3');
  players.at(-1).status({didJustFinish:true});
  assert(a.play(['Sponsor mesajı. Manisa'],false,true));
  a.stopSponsor();
  assert(players.at(-1).removed);
  assert.equal(playing.at(-1),false);
  assert.equal(speech.length,0);
  console.log('Regional ads, model-only audio, priority, previews and stale callbacks passed.');
}
test().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>cleanup.forEach(fn=>fn()));
