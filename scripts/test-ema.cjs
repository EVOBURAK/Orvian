// node scripts/test-ema.cjs — GPS replay with simulated React hooks and audio output.
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
let language = 'en';
const played = [];
const refs = [];
const deps = [];
let index = 0, stops = 0;
// Saat elle ilerler: reklam, bir önceki cümleden sonra SPONSOR_GAP_MS (1,8 sn) sessizlik bekler.
let clock=1_790_000_000_000;
Date.now=()=>clock;
let slow=false, busy=false, advertising=false, onPlaying;
function finish(){busy=false;advertising=false;onPlaying(false);}
const audio = {
  play(ids,interrupt=true,ad=false,onStart) {
    if(busy && !interrupt && !advertising)return false;
    if(slow){busy=true;advertising=ad;onPlaying(true);}
    onStart?.();played.push(ids.filter(Boolean)); return true;
  },
  stopSponsor(){if(advertising)finish();},
  stop() { stops++; if(busy)finish(); },

};
const react = {
  useRef(value) { return refs[index++] ??= { current: value }; },
  useState(value) {
    const pos=index++;
    const state=refs[pos]??={value,set(v){state.value=v;}};
    return [state.value,state.set];
  },
  useEffect(fn, values) {
    const i = index++;
    if (deps[i] && values.every((v, k) => deps[i][k] === v)) return;
    deps[i] = values;
    fn()?.();
  },
  useLayoutEffect(fn, values) { react.useEffect(fn, values); },
  useCallback(fn) { index++; return fn; },
  useMemo(fn) { index++; return fn(); },
};
const original = Module._load;
Module._load = function(id, ...args) {
  if (id === './index' && args[0]?.filename.endsWith('navigation.ts')) return {currentLanguage:()=>language};
  if (id === '../i18n') return {currentLanguage:()=>language};
  if (id === 'react') return react;
  if (id === '../features/storage') return { useStored: () => ['1', null, true] };
  if (id === './modelSpeech') return { warmVoice(){},renderedSpeech:t=>!!t };
  if (id === './navigationAudio') return { useNavigationAudio: (_,opts) => {onPlaying=opts.onPlaying;return audio;} };
  return original.call(this, id, ...args);
};
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpile(fs.readFileSync(file, 'utf8'),
  { esModuleInterop:true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }), file);
const { useVoiceGuidance } = require('../src/services/voiceGuidance.ts');
const options = { enabled: true, speedMs: 10, driving: true, walking: false, routeRevision: 0, destination: 'Manisa' };
function tick(stepIndex, toManeuver, cue, extra = {}, progress = {}) {
  index = 0;
  const n = played.length;
  useVoiceGuidance({ ...options, progress: { stepIndex, toManeuver, next: { cue }, ...progress }, ...extra });
  return played.slice(n);
}
/** Cümle bittikten sonraki ilk anda reklam susar, ara dolunca başlar (başlıyorsa). */
function settled(...args) {
  const wait = global.setTimeout;
  global.setTimeout = () => 0;
  assert.deepEqual(tick(...args), []);
  global.setTimeout = wait;
  clock += 2_000;
  return tick(...args);
}
assert.deepEqual(tick(0, 200, 'right', {}, { next: { cue: 'right', road: 'Avni Gemicioğlu Caddesi' } }), [['In 200 metres','Turn right']]);
assert.deepEqual(tick(0, 160, 'right'), []);
assert.deepEqual(tick(0, 40, 'right', {camera: {key:'1'}}, { next: { cue: 'right', distanceMeters: 45 }, after: { cue: 'left' } }), [['Turn right','Then','Turn left']]);
assert.deepEqual(tick(0, 20, 'right'), []);
assert.deepEqual(tick(1, 18, 'left'), [['Turn left']]);
assert.deepEqual(tick(2, 17, 'right', {enabled:false}), []);
const before = stops;
assert.deepEqual(tick(2, 17, 'right', {}, {offRoute:true}), []);
assert(stops > before);
assert.deepEqual(tick(2, 17, 'right', {rerouting:true}), [['Recalculating route']]);
options.routeRevision++;
assert.deepEqual(tick(0, 15, 'exit-left'), [['Take the left exit']]);
assert.deepEqual(tick(1, 10, 'left', {alertsOnly:true, report:{kind:'ice',key:'ice',distance:300}}), [['Ice ahead']]);
assert.deepEqual(tick(2, 50, 'left', {walking:true, driving:false, speedMs:1}), [['In 50 metres','Turn left']]);
assert.deepEqual(tick(3, 500, 'fork-left', {speedMs:25}, { next: {cue:'fork-left',toward:'MANİSA, İzmir'} }), [['In 500 metres','At the fork keep left']]);
assert.deepEqual(tick(4, 0, 'arrival', {}, {arrived:true}), [['You have arrived']]);
assert.deepEqual(tick(4, 0, 'arrival', {}, {arrived:true}), []);
// A slow fetch, a stationary car and an immediate first turn each used to lose the campaign.
const fresh=()=>{deps.length=refs.length=0;slow=true;busy=advertising=false;};
const sponsor='Sponsored message. Sample';
fresh();
assert.equal(tick(0,800,'right').length,1);
assert.deepEqual(tick(0,800,'right',{sponsor}),[]);
finish();
assert.deepEqual(settled(0,800,'right',{sponsor}),[[sponsor]]);
assert.deepEqual(tick(0,800,'right',{sponsor,report:{kind:'ice',key:'snow',distance:160}}),[['Ice ahead']]);
finish();
assert.deepEqual(tick(0,800,'right',{sponsor}),[]);
fresh();
assert.deepEqual(tick(0,18,'right',{sponsor}),[['Turn right']]);
finish();
assert.deepEqual(tick(0,17,'right',{sponsor}),[]);
assert.deepEqual(settled(1,400,'left',{sponsor,signal:{key:'x',distance:520}}),[[sponsor]]);
assert.deepEqual(tick(1,13,'left',{sponsor}),[['Turn left']]);
fresh();
assert.deepEqual(tick(0,900,'right',{sponsor,alertsOnly:true}),[]);
assert.deepEqual(tick(0,900,'right',{sponsor,enabled:false}),[]);
assert.deepEqual(tick(0,900,'right',{sponsor}),[['Voice guidance on']]);
finish();
assert.deepEqual(tick(0,900,'right',{sponsor}),[]);
fresh();
assert.deepEqual(tick(0,175,'right',{sponsor}),[['In 175 metres','Turn right']]);
finish();
assert.deepEqual(settled(0,175,'right',{sponsor}),[[sponsor]]);
assert.equal(tick(0,900,'left',{routeRevision:5,sponsor}).length,1);
finish();
assert.deepEqual(tick(0,900,'left',{routeRevision:5,sponsor}),[]);
const {navText, turnSentence}=require('../src/i18n/navigation.ts');
const {navigationPhrases}=require('../src/routing/maneuvers.ts');
for (language of ['en','tr','de','fr','es','it','az','ru','zh','ko','ja','ar']) {
  for (const cue of Object.keys(navigationPhrases).filter(c=>c!=='nearby')) assert(navText(cue), language+cue);
  assert(turnSentence('right', 135, 'Orvian Avenue').includes('135'));
  assert(turnSentence('right', 135, 'Orvian Avenue').includes('Orvian Avenue'));
  assert(navText('roundabout-6').includes('6'));
  if(language!=='tr')assert(!navText('walk-start').includes('Yürüyüş'));
}
const {latitudeIndex}=require('../src/services/latitudeIndex.ts');
const pts=Array.from({length:16115},(_,i)=>({latitude:36+(i%7000)/1000}));
const band=latitudeIndex(pts,p=>p.latitude);
for(const center of [36,37.05,38.612,40,41.555,42.88]){
  for(const radius of [.002,.05,.1,4]){
    const test=p=>Math.abs(p.latitude-center)<=radius;
    assert.deepEqual(band(center,radius).filter(test),pts.filter(test));
  }
}
console.log('GPS replay, 11 languages and latitude index passed.');
