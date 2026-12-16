// Synthetic accounts and an in-memory SQLite database only. Node 24+.
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({load(url,context,next){
  if(/\.(?:jpg|gif|png)$/.test(url))return {format:'module',source:'export default new ArrayBuffer(0)',shortCircuit:true};
  return next(url,context);
}});
// Cloudflare kenar önbelleği Node'da yok: boş bir taklit.
globalThis.caches??={default:{match:async()=>undefined,put:async()=>undefined}};
const {default:worker}=await import('./worker.js');
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const DB={prepare(query){
 const numbered=/\?\d/.test(query);
 const stmt=sql.prepare(query);let args=[];
 return {query,bind(...v){args=numbered?[Object.fromEntries(v.map((x,i)=>[String(i+1),x]))]:v;return this;},
   first:async()=>{const row=stmt.get(...args);if(row?.audio)row.audio=Array.from(row.audio);return row;},all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})};
},batch:items=>items.map(item=>/^SELECT/i.test(item.query)?item.all():item.run())};
const secret='a'.repeat(64),admin='c'.repeat(64);
const hash=s=>createHash('sha256').update(s).digest('hex');
sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run('me',hash(secret),'demo123','Derya','derya',17);
sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run('else',hash('b'),'taken','Test','test',22);
sql.prepare('INSERT INTO console_keys VALUES(?,0)').run(hash(admin));
const request=(route,method='GET',body=undefined,extra={})=>worker.fetch(new Request('https://local/v1/'+route,{method,body:JSON.stringify(body),headers:{Authorization:'Bearer '+(route.includes('console/')?admin:secret),...extra}}),{DB},{waitUntil:()=>{}});
assert.equal((await (await request('me')).json()).user.chosen,false);
assert.equal((await request('me','PATCH',{handle:'a.'})).status,400);
assert.equal((await request('me','PATCH',{handle:'taken'})).status,409);
assert.equal((await (await request('me','PATCH',{handle:'gezgin_2026'})).json()).user.chosen,true);
assert.equal((await (await request('me')).json()).user.handle,'gezgin_2026');
for (const [lang,phrase] of [['tr','Sağa dönün'],['en','Turn right']]) {
 const queue=async()=>await (await request('guidance','POST',{texts:[phrase,'PRIVATE PLACE'],lang})).json();
 const {items}=await queue();
 assert.equal(items.length,1);
 assert.equal(items[0].ready,false);
 const {rows}=await (await request('console/voice')).json();
 assert.equal(rows.length,1);assert.equal(rows[0].phrase,phrase);
 const audio='ID3'+'a'.repeat(680);
 assert.equal((await request('console/render','POST',{id:rows[0].id,mp3:btoa(audio)})).status,200);
 assert.equal((await queue()).items[0].ready,true);
 assert.equal(await (await request('guidance/'+rows[0].id)).text(),audio);
}
const chosen=(await (await request('me')).json()).user;
const profile=(await (await request('me','PATCH',{name:'Derya Demo'})).json()).user;
assert.equal(profile.handle,chosen.handle);
assert.equal(profile.chosen,true);
assert.equal(profile.name,'Derya Demo');
assert.equal((await request('me','PATCH',{handle:'taken'})).status,409);
assert.equal((await (await request('me')).json()).user.handle,chosen.handle);
const data={v:1,keys:{'roamly.discovery.v1':'{"savedPlaceIds":["42"]}'}};
assert.equal((await request('backup','PUT',data,{'X-Revision':'0'})).status,200);
assert.equal((await request('backup','PUT',{keys:{}},{'X-Revision':'0'})).status,409);
assert.deepEqual((await (await request('backup')).json()).data,data);
const demoAd=await request('console/publish','POST',{title:'Test',subtitle:'Test',jpeg:'/9j/2Q==',url:'https://example.org',speech:'Deneme.',lang:'tr'});
assert.equal(demoAd.status,200);
const sponsor='Sponsor mesajı. Deneme.';
const advertised=await (await request('guidance','POST',{texts:[sponsor],lang:'tr'})).json();
assert.equal(advertised.items[0].id,hash('sponsor-v2:tr:'+sponsor).slice(0,32));
assert.equal(sql.prepare('SELECT count(*) n FROM voice_work WHERE phrase=?').get(sponsor).n,1);
console.log('OK – unique username, TR/EN voice queue, no free text, revision checks, backup round trip');
const userAction=(name,params={},extra)=>request('console/'+name,'POST',{target:'user:me',...params},extra);
assert.equal((await userAction('erase-account',{handle:'gezgin_2026'},{Authorization:'Bearer '+secret})).status,403);
assert.equal((await userAction('erase-account',{handle:'wrong'})).status,409);
assert.equal((await userAction('change-password',{password:'random-test-password'})).status,409);
sql.exec("INSERT INTO email_logins VALUES('user@example.test','me','oldhash','abc',1,1);INSERT INTO tokens VALUES('otherdevice','me',0);");
assert.equal((await userAction('change-password',{password:'short'})).status,400);
assert.equal((await userAction('change-password',{password:'random-test-password'})).status,200);
assert.equal(sql.prepare('SELECT count(*) n FROM tokens').get().n,0);
assert.equal((await request('me')).status,401);
const saved=sql.prepare('SELECT hash,salt,verified FROM email_logins').get();
assert.equal(saved.verified,1);
assert(saved.hash!=='oldhash' && saved.hash!=='random-test-password' && saved.salt!=='abc');
assert.equal((await userAction('revoke-sessions')).status,200);
assert.equal((await userAction('erase-account',{handle:'gezgin_2026'})).status,200);
for(const tab of ['backups','backup_parts','chosen_handles','email_logins','tokens'])
  assert.equal(sql.prepare('SELECT count(*) n FROM '+tab).get().n,0);
assert.equal(sql.prepare('SELECT id FROM users').get().id,'else');
assert.equal(sql.prepare('SELECT count(*) n FROM console_keys').get().n,1);
assert(!JSON.stringify(sql.prepare('SELECT * FROM moderation_log').all()).includes('random-test-password'));
console.log('OK – admin only, email only, password validation, revoke, isolated delete');
assert.equal((await request('users','POST',{name:'Closed session'})).status,410);
