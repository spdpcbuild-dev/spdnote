import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('B1 checkpoint: health, first admin, authenticated notebook and page creation/read',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'spdnote-test-'));const app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 try {
  let res=await fetch(base+'/');assert.equal(res.status,200);assert.match(await res.text(),/SPDnote/);res=await fetch(base+'/app.js');assert.equal(res.status,200);assert.match(res.headers.get('content-type'),/javascript/);res=await fetch(base+'/api/v1/health');assert.equal(res.status,200);assert.equal((await res.json()).status,'ok');
  res=await fetch(base+'/api/v1/bootstrap');assert.equal(res.status,200);assert.deepEqual(await res.json(),{setup:true,version:'0.9.5-beta.1'});
  res=await fetch(base+'/api/v1/setup',{method:'POST',headers:{'Content-Type':'application/json',origin:'https://untrusted.example'},body:JSON.stringify({name:'Other',email:'other@example.test',password:'test-password-123'})});assert.equal(res.status,403);
  res=await fetch(base+'/api/v1/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Tester',email:'tester@example.test',password:'test-password-123'})});assert.equal(res.status,201);const {csrf,user}=await res.json();assert.equal(user.admin,true);const cookie=res.headers.get('set-cookie').split(';')[0];
  res=await fetch(base+'/api/v1/bootstrap');assert.equal(res.status,200);assert.deepEqual(await res.json(),{setup:false,version:'0.9.5-beta.1'});
  res=await fetch(base+'/api/v1/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Other',username:'other',password:'test-password-123'})});assert.equal(res.status,409);
  const headers={'Content-Type':'application/json',cookie,'x-spdnote-csrf':csrf};
  res=await fetch(base+'/api/v1/notebooks',{method:'POST',headers,body:JSON.stringify({title:'Test',colour:'blue'})});assert.equal(res.status,201);const b=await res.json();
  res=await fetch(base+'/api/v1/sections/'+b.sectionId+'/pages',{method:'POST',headers,body:JSON.stringify({title:'Test page',kind:'note'})});assert.equal(res.status,201);const p=await res.json();
  res=await fetch(base+'/api/v1/pages/'+p.id,{headers:{cookie}});assert.equal(res.status,200);const original=await res.json();assert.equal(original.title,'Test page');
  const task={id:'12345678-1234-4234-8234-123456789012',label:'Milk',done:true,quantity:'2',unit:'l',category:'Food',note:''};
  res=await fetch(base+'/api/v1/pages/'+p.id,{method:'PATCH',headers,body:JSON.stringify({revision:original.revision,title:'Shopping',doc:[{t:'p',c:[{t:'text',v:'A real note'}]}],kind:'shopping',tasks:[task]})});assert.equal(res.status,200);const saved=await res.json();assert.equal(saved.title,'Shopping');assert.equal(saved.tasks[0].done,true);
  res=await fetch(base+'/api/v1/api-keys',{method:'POST',headers,body:JSON.stringify({label:'widget',scopes:['summary:read','tasks:read']})});assert.equal(res.status,201);const {key}=await res.json();
  res=await fetch(base+'/api/v1/widget/summary',{headers:{authorization:'Bearer '+key}});assert.equal(res.status,200);assert.deepEqual((await res.json()).tasks,{completed:1,pending:0,total:1});
  res=await fetch(base+'/api/v1/pages/'+p.id);assert.equal(res.status,401);
  res=await fetch(base+'/api/v1/pages/'+p.id,{method:'PATCH',headers,body:JSON.stringify({revision:original.revision,title:'stale',doc:[],kind:'note',tasks:[]})});assert.equal(res.status,409);
 }finally{await app.close();rmSync(dir,{recursive:true,force:true})}
});

test('Concurrent first-run setup creates exactly one admin',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'spdnote-setup-'));const app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 try {
  const create=(username)=>fetch(base+'/api/v1/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:username,email:username+'@example.test',password:'test-password-123'})});
  const result=await Promise.all([create('one'),create('two')]);assert.deepEqual(result.map(r=>r.status).sort(),[201,409]);await Promise.all(result.map(r=>r.json()));
  const res=await fetch(base+'/api/v1/bootstrap');assert.equal((await res.json()).setup,false);
 }finally{await app.close();rmSync(dir,{recursive:true,force:true})}
});
