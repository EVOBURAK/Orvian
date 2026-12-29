import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {consoleRoute} from './moderation.js';
const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
sql.exec(`INSERT INTO console_keys VALUES('digest',0);
INSERT INTO users(id,name,handle,token_hash,search,created_at) VALUES('a','Alice','alice','t','alice',0);
INSERT INTO posts(id,author,title,kind,visibility,created_at) VALUES('b','a','Test','trip','public',1);
INSERT INTO comments(id,post,author,text,created_at) VALUES('c','b','a','comment',1);
INSERT INTO flags VALUES('post:b','a','test',10),('comment:c','a','spam',11);`);
const db={prepare(text){const s=sql.prepare(text);let args=[];return {bind(...v){args=v;return this},first:()=>{const row=s.get(...args);if(row?.banner)row.banner=Array.from(row.banner);return row;},all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}},batch:all=>all.map(s=>s.run())};
const deps={json:o=>o,fail:status=>({status}),cleanText:s=>s,fold:s=>s,newId:()=> 'xyz',sha256:()=> 'digest'};
const call=(path,body,auth=true)=>consoleRoute(new Request('https://local/v1/console/'+path,{headers:auth?{Authorization:'Bearer '+'a'.repeat(64)}:{},method:body?'POST':'GET',body:JSON.stringify(body)}),db,deps);
assert.equal((await call('flags',undefined,false)).status,403);
assert.equal((await call('flags')).rows.length,2);
assert.equal((await call('posts')).rows[0].member,'a');
assert.equal((await call('users?q=alice')).rows.length,1);
for(const action of ['ban','unban']){
 assert((await call(action,{target:'user:a',note:'test'})).ok);
 assert.equal(!!(await call('users')).rows[0].banned,action==='ban');
}
assert((await call('dismiss',{target:'comment:c'})).ok);
assert((await call('delete',{target:'post:b'})).ok);
assert.equal((await call('flags')).rows.length,0);
assert.equal((await call('posts')).rows.length,0);
assert.equal((await call('publish',{title:'title',subtitle:'test',image:'https://example.org/test',url:'file:///'})).status,400);
assert((await call('publish',{title:'title',subtitle:'test',image:'https://example.org/test',url:'https://example.org/'})).ok);
assert.equal((await call('ads')).rows.length,1);
assert((await call('withdraw',{target:'ad:xyz'})).ok);
assert.equal((await call('ads')).rows.length,0);
for(const [lang,speech] of [['en','Keyifli yolculuklar diler'],['de','Gute Reise']]){
  assert.equal((await call('publish',{title:'title',subtitle:'test',image:'https://example.org/test',url:'https://example.org/',lang,speech})).status,400);
}
assert((await call('publish',{title:'title',subtitle:'test',jpeg:'/9j/2Q==',url:'https://example.org/',province:'Manisa',speech:'Test',lang:'tr'})).ok);
assert.equal((await call('ads')).rows[0].province,'Manisa');
const publicGet=url=>consoleRoute(new Request('https://local/v1/campaigns'+url),db,deps);
assert.equal((await publicGet('')).ads.length,0);
assert.equal((await publicGet('?v=2')).ads[0].speech,'Test');
assert.equal(sql.prepare('SELECT phrase FROM voice_work WHERE language=?').get('tr').phrase,'Sponsor mesajı. Test');
const photo=await publicGet('/xyz');
assert.equal(photo.headers.get('Content-Type'),'image/jpeg');
assert.deepEqual([...new Uint8Array(await photo.arrayBuffer())],[255,216,255,217]);
assert((await call('withdraw',{target:'ad:xyz'})).ok);
assert.equal((await publicGet('/xyz')).status,404);
// Haritadaki sponsorlu yerler
const spot={name:'Örnek Lokanta',kind:'food',detail:'Ev yemekleri',url:'https://example.org/',latitude:38.61,longitude:27.42,jpeg:'/9j/2Q=='};
const spots=url=>consoleRoute(new Request('https://local/v1/sponsored-places'+url),db,deps);
for(const bad of [{latitude:0},{latitude:null},{kind:'x'},{url:'http://example.org/'},{url:''},{phone:'abc'},{endsAt:5}])
  assert.equal((await call('publish-place',{...spot,...bad})).status,400,JSON.stringify(bad));
assert.equal((await call('publish-place',spot,false)).status,403);
assert((await call('publish-place',spot)).ok);
const listed=(await spots('')).places[0];
assert.deepEqual([listed.name,listed.latitude,listed.image],['Örnek Lokanta',38.61,'https://local/v1/sponsored-places/xyz']);
assert.equal((await spots('/xyz')).headers.get('Content-Type'),'image/jpeg');
assert.equal((await call('places')).rows[0].target,'place:xyz');
sql.exec('UPDATE sponsored_places SET ends_at=5');
assert.equal((await spots('')).places.length,0);
assert.equal((await call('delete',{target:'place:xyz'})).status,400);
assert((await call('withdraw',{target:'place:xyz'})).ok);
assert.equal((await call('places')).rows.length,0);
console.log('Console routes passed');