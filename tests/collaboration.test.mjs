import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store,digest,now,id} from '../src/db.mjs';
import {Collaboration,mergeValue,mergeTasks} from '../src/collaboration.mjs';

const block=v=>({t:'p',c:[{t:'text',v}]});
const payload=(p,patch={})=>({title:p.title,doc:p.doc,kind:p.kind,tasks:p.tasks,revision:p.revision,mutationId:randomUUID(),...patch});
test('disjoint blocks, character edits, stable tasks and overlap protection',()=>{
 assert.equal(mergeValue('abcd','Abcd','abcD'),'AbcD');
 assert.deepEqual(mergeValue([block('one'),block('two')],[block('new one'),block('two')],[block('one'),block('new two')]),[block('new one'),block('new two')]);
 assert.throws(()=>mergeValue('abcd','aXXd','aYYd'),{code:'merge_conflict'});
 const a={id:'a',label:'Milk',done:false},b={id:'b',label:'Bread',done:false};
 assert.deepEqual(mergeTasks([a,b],[{...a,done:true},b],[a,{...b,done:true}]),[{...a,done:true},{...b,done:true}]);
 assert.throws(()=>mergeTasks([a,b],[b],[{...a,done:true},b]),{code:'merge_conflict'});
 assert.equal(mergeTasks([a],[a,{id:'x'}],[a,{id:'y'}]).length,3);
});
test('durable collaboration snapshots, authorized presence, restart, duplicate mutation and revoke/PIN',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'spdnote-sync-'));let db=new Store(dir);
 try{
  const ownerId=await db.createUser('owner@example.test','Owner','test-password-123',true);
  const invite='synthetic-invite';db.run('INSERT INTO invites(hash,created_by,expires,id,email,created,admin) VALUES(?,?,?,?,?,?,?)',digest(invite),ownerId,Date.now()+60000,id(),'editor@example.test',now(),0);
  const editorId=await db.createUser('editor@example.test','Editor','test-password-123',false,invite);
  const a=db.session(ownerId),b=db.session(editorId),owner=()=>db.sessionAuth(a.s),editor=()=>db.sessionAuth(b.s);
  const bid=id(),sid=id();db.run('INSERT INTO notebooks(id,owner_id,title,colour,position) VALUES(?,?,?,?,?)',bid,ownerId,'Shared','blue',0);
  db.run('INSERT INTO sections(id,book_id,title,position) VALUES(?,?,?,?)',sid,bid,'General',0);
  db.run('INSERT INTO members VALUES(?,?,?)',bid,editorId,'write');
  const milk={id:id(),label:'Milk',done:false},bread={id:id(),label:'Bread',done:false};
  const pid=db.newPage(sid,ownerId,'Shared list','check',[block('first'),block('second')],[milk,bread]);
  let c=new Collaboration(db);
  const initial=c.presence(pid,owner()).page;
  assert.equal(c.presence(pid,editor()).presence.length,2);
  const updateA=payload(initial,{doc:[block('first edited'),block('second')],tasks:[{...milk,done:true},bread]});
  const updateB=payload(initial,{doc:[block('first'),block('second edited')],tasks:[milk,{...bread,done:true}]});
  c.save(pid,owner(),updateA);
  db.close();db=new Store(dir);c=new Collaboration(db);
  const saved=c.save(pid,editor(),updateB);
  assert.deepEqual(saved.doc,[block('first edited'),block('second edited')]);
  assert.deepEqual(saved.tasks.map(t=>[t.done,t.actor]),[[true,ownerId],[true,editorId]]);
  assert.equal(saved.revision,3);assert.equal(c.save(pid,editor(),updateB).revision,3);
  assert.throws(()=>c.save(pid,editor(),{...updateB,title:'reuse'}),{code:'mutation_reused'});
  assert.equal(db.get('SELECT count(*) n FROM versions WHERE page_id=?',pid).n,3);
  c.save(pid,owner(),payload(saved,{doc:[block('other'),block('second edited')]}));
  assert.throws(()=>c.save(pid,editor(),payload(saved,{doc:[block('different'),block('second edited')]})),{code:'merge_conflict'});
  db.run('UPDATE members SET permission=? WHERE book_id=? AND user_id=?','read',bid,editorId);
  assert.throws(()=>c.save(pid,editor(),payload(saved)),{code:'forbidden'});
  db.run('DELETE FROM members WHERE book_id=? AND user_id=?',bid,editorId);
  assert.throws(()=>c.presence(pid,editor()),{code:'not_found'});
  assert.equal(c.presence(pid,owner()).presence.length,1);
  db.run('UPDATE notebooks SET pin=? WHERE id=?','protected',bid);
  assert.throws(()=>c.presence(pid,owner()),{code:'pin_locked'});
  db.run('INSERT INTO unlocks VALUES(?,?,?)',owner().session_hash,bid,Date.now()+60000);
  assert.equal(c.presence(pid,owner()).page.protected,true);
 }finally{try{db.close()}catch{}rmSync(dir,{recursive:true,force:true})}
});

test('HTTP collaboration uses session, CSRF, read ACL, fresh PIN state and no-store',async()=>{
 const {createApp}=await import('../src/server.mjs');
 const dir=mkdtempSync(join(tmpdir(),'spdnote-sync-http-'));const app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const call=(path,method='GET',data,auth=null)=>fetch(base+'/api/v1'+path,{method,headers:{...(auth?{cookie:auth.cookie,'x-spdnote-csrf':auth.csrf}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});
 async function auth(res){const v=await res.json();return {cookie:res.headers.get('set-cookie').split(';')[0],csrf:v.csrf,user:v.user}}
 try{
  const owner=await auth(await call('/setup','POST',{email:'owner@example.test',name:'Owner',password:'test-password-123'}));
  const invitation=await (await call('/invites','POST',{email:'editor@example.test'},owner)).json();
  const raw=new URL(invitation.link).hash.slice(8);
  const editor=await auth(await call('/register','POST',{email:'editor@example.test',name:'Editor',password:'test-password-123',invite:raw}));
  const book=await (await call('/notebooks','POST',{title:'Shared',colour:'blue'},owner)).json();
  const page=await (await call('/sections/'+book.sectionId+'/pages','POST',{title:'Concurrent',doc:[block('one'),block('two')]},owner)).json();
  const path='/pages/'+page.id;
  assert.equal((await call(path+'/sync','POST',{},editor)).status,404);
  assert.equal((await call('/notebooks/'+book.id+'/members','PUT',{userId:editor.user.id,permission:'write'},owner)).status,200);
  const initial=await (await call(path,'GET',null,owner)).json();
  const syn=await call(path+'/sync','POST',{},editor);assert.equal(syn.status,200);assert.equal(syn.headers.get('cache-control'),'private, no-store');assert.ok((await syn.json()).page.draftKey);
  const a=await call(path,'PATCH',payload(initial,{doc:[block('ONE'),block('two')]}),owner);assert.equal(a.status,200);
  const b=await call(path,'PATCH',payload(initial,{doc:[block('one'),block('TWO')]}),editor);assert.equal(b.status,200);assert.deepEqual((await b.json()).doc,[block('ONE'),block('TWO')]);
  assert.equal((await call(path+'/sync','POST',{}, {...editor,csrf:'invalid'})).status,403);
  assert.equal((await call('/notebooks/'+book.id+'/pin','PUT',{pin:'1234',minutes:1},owner)).status,200);
  assert.equal((await call(path+'/sync','POST',{},editor)).status,423);
  assert.equal((await call('/notebooks/'+book.id+'/unlock','POST',{pin:'1234'},editor)).status,200);
  assert.equal((await call(path+'/sync','POST',{},editor)).status,200);
  assert.equal((await call('/notebooks/'+book.id+'/lock','POST',{},editor)).status,200);
  assert.equal((await call(path+'/sync','POST',{},editor)).status,423);
  // The sync endpoint must not expose drafts, presence, or snapshots after lock/revoke.
  const locked=await call(path+'/sync','POST',{},editor);assert.deepEqual(await locked.json(),{error:'pin_locked'});
  assert.equal((await call(path+'/versions','GET',null,editor)).status,423);
  assert.equal((await call('/notebooks/'+book.id+'/unlock','POST',{pin:'1234'},owner)).status,200);
  assert.equal((await call('/notebooks/'+book.id+'/unlock','POST',{pin:'1234'},editor)).status,200);
  const current=await (await call(path,'GET',null,editor)).json();
  const fakeAttachment={t:'attachment',attachmentId:randomUUID(),display:'file',width:480,caption:'',c:[]};
  const invalidAttachment=await call(path,'PATCH',payload(current,{doc:[fakeAttachment]}),editor);
  assert.ok([403,404,422].includes(invalidAttachment.status));
  // Downgrade and revoke also invalidate pending mutations including duplicates.
  const m=payload(current,{title:'Editor change'});
  assert.equal((await call(path,'PATCH',m,editor)).status,200);
  assert.equal((await call('/notebooks/'+book.id+'/members','PUT',{userId:editor.user.id,permission:'read'},owner)).status,200);
  assert.equal((await call(path,'PATCH',m,editor)).status,403);
  const view=await (await call(path+'/sync','POST',{},editor)).json();assert.equal(view.page.permission,'read');
  assert.equal((await call('/notebooks/'+book.id+'/members','DELETE',{userId:editor.user.id},owner)).status,200);
  assert.equal((await call(path+'/sync','POST',{},editor)).status,404);
  assert.equal((await call(path,'PATCH',m,editor)).status,404);
  assert.equal((await (await call(path+'/sync','POST',{},owner)).json()).presence.length,1);
  assert.equal((await call('/logout','POST',{},editor)).status,200);
  assert.equal((await call(path+'/sync','POST',{},editor)).status,401);
  assert.equal((await call(path+'/versions','GET',null,editor)).status,401);
  const sw=await fetch(base+'/offline-worker.js');assert.equal(sw.status,200);assert.match(await sw.text(),/u\.pathname\.startsWith\('\/api\/'\)/);
  assert.match((await fetch(base+'/manifest.webmanifest')).headers.get('content-type'),/manifest\+json/);
 }finally{await app.close();rmSync(dir,{recursive:true,force:true})}
});
