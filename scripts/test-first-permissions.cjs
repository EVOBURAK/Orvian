// Exercise the actual first-run coordinator with native dialogs replaced by in-memory fakes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const file = require.resolve('../src/services/firstPermissions.ts');
const code = ts.transpileModule(fs.readFileSync(file,'utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2021, esModuleInterop:true}
}).outputText;
function device(os,version,{preference,answers={},skipPush=false,fail='',background=false}={}) {
  const asked=[],changes=[],storage=new Map();
  let asking=false,resume;
  const state={currentState:background?'background':'active',
    addEventListener(event,listener){ resume=()=>{state.currentState='active';listener('active');};return {remove(){resume=null;}}; }};
  const get=async name=>({granted:answers[name]==='granted',status:answers[name]||'undetermined',canAskAgain:true});
  let overlapping=false;
  async function ask(name){
    if(asking || state.currentState!=='active')overlapping=true;
    asking=true;
    asked.push(name);
    await new Promise(resolve=>setImmediate(resolve));
    asking=false;
    if(fail===name)throw Error('unavailable');
    return 'granted';
  }
  const native={
    '@react-native-async-storage/async-storage':{getItem:async k=>storage.get(k),setItem:async(k,v)=>storage.set(k,v)},
    'react-native':{Platform:{OS:os,Version:version},AppState:state,PermissionsAndroid:{
      PERMISSIONS:{READ_EXTERNAL_STORAGE:'legacy'},check:async()=>false,request:()=>ask('legacy'),
    }},
    './pushNotifications':{configureNotifications(){},loadPushPreference:async()=>preference,pushAvailable:()=>!skipPush,
      requestPushPermission:async()=>{await ask('push');return answers.push||'granted';},
      setPushPreference:value=>changes.push(value)},
    'expo-location':{getForegroundPermissionsAsync:()=>get('location'),requestForegroundPermissionsAsync:()=>ask('location')},
    'expo-camera':{Camera:{getCameraPermissionsAsync:()=>get('camera'),requestCameraPermissionsAsync:()=>ask('camera')}},
    'expo-sensors':{DeviceMotion:{isAvailableAsync:async()=>true,getPermissionsAsync:()=>get('motion'),requestPermissionsAsync:()=>ask('motion')}},
    'expo-image-picker':{getMediaLibraryPermissionsAsync:()=>get('photos'),requestMediaLibraryPermissionsAsync:()=>ask('photos')},
  };
  const api={};
  new Function('exports','require','setTimeout','__DEV__',code)(api,x=>native[x],fn=>setImmediate(fn),false);
  return {api,asked,changes,run:async()=>{
    assert.equal(await api.needsAccessSetup(),true);
    let fired=false;
    const unmount=api.startAccessSetup(()=>{},()=>{fired=true;});
    unmount();
    const done = new Promise(resolve=>api.startAccessSetup(()=>{},resolve));
    if(background){
      await new Promise(resolve=>setImmediate(resolve));
      assert.deepEqual(asked,[]);
      resume();
    }
    await done;
    assert.equal(fired,false);
    assert.equal(overlapping,false);
    assert.equal(await api.needsAccessSetup(),false);
  }};
}
(async()=>{
 const ios=device('ios',26,{answers:{push:'denied'},background:true,fail:'camera'});
 await ios.run();
 assert.deepEqual(ios.asked,['push','location','camera','photos','motion']);
 assert.deepEqual(ios.changes,['off']);
 const grants=device('ios',26,{answers:{photos:'granted',location:'granted',camera:'denied'}});
 await grants.run();
 assert.deepEqual(grants.asked,['push','motion']);
 assert.deepEqual(grants.changes,['on']);
 const android=device('android',36,{preference:'off'});
 await android.run();
 assert.deepEqual(android.asked,['location','camera']);
 assert.deepEqual(android.changes,[]);
 const legacy=device('android',31,{skipPush:true});
 await legacy.run();
 assert.deepEqual(legacy.asked,['location','camera','legacy']);
 assert.equal(await device('web',1).api.needsAccessSetup(),false);
 console.log('First-run permissions passed: sequence, remounts, background, opt-out, decline, native failures, Android picker, legacy storage and iOS.');
})().catch(error=>{console.error(error);process.exitCode=1;});
