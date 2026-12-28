import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('Widget API end-to-end: scope, notebook allowlist, PIN exclusion, ordering, key rotation/revocation', async()=>{
 const dir=mkdtempSync(join(tmpdir(),'spdnote-widget-contract-'));
 const app=createApp({dataDir:dir});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+app.server.address().port;
 const call=async(path,method='GET',data,headers={})=>{
  const response=await fetch(origin+'/api/v1'+path,{method,headers:{...(data===undefined?{}:{'content-type':'application/json'}),...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});
  return {status:response.status, data:await response.json(),headers:response.headers};
 };
 try {
  const setup=await call('/setup','POST',{email:'widget@example.test',name:'Widget Test',password:'fake-password-123'});
  assert.equal(setup.status,201);
  const auth={cookie:setup.headers.get('set-cookie').split(';')[0],'x-spdnote-csrf':setup.data.csrf};
  const book=async title=>{
   const b=await call('/notebooks','POST',{title,colour:'blue'},auth); assert.equal(b.status,201);
   const p=await call('/sections/'+b.data.sectionId+'/pages','POST',{title:title+' page',kind:'note'},auth); assert.equal(p.status,201);
   return {id:b.data.id,section:b.data.sectionId,page:p.data.id};
  };
  const pub=await book('Visible'), secret=await book('Secret'), ignored=await book('Ignored');
  assert.equal((await call('/notebooks/'+secret.id+'/pin','PUT',{pin:'123456',minutes:5},auth)).status,200);
  assert.equal((await call('/notebooks/'+secret.id+'/unlock','POST',{pin:'123456'},auth)).status,200);
  assert.equal((await call('/pages/'+pub.page+'/preferences','PATCH',{favourite:true,pinned:true},auth)).status,200);
  const key=await call('/api-keys','POST',{label:'Dashboard',books:[pub.id,secret.id],scopes:['summary:read','notes:read','tasks:read','status:read']},auth);
  assert.equal(key.status,201);
  const bearer=key=>({authorization:'Bearer '+key});
  const get=path=>call(path,'GET',undefined,bearer(key.data.key));
  const summary=await get('/widget/summary');
  assert.equal(summary.status,200);assert.equal(summary.data.notebooks,1);assert.equal(summary.data.pages,1);assert.equal(summary.data.sharedNotebooks,0);
  assert.deepEqual(summary.data.tasks,{completed:0,pending:0,total:0});
  assert.match(summary.headers.get('cache-control'),/no-store/);
  const recent=await get('/widget/recent?limit=1');assert.equal(recent.status,200);
  assert.deepEqual(recent.data.items.map(x=>x.id),[pub.page]);
  assert.equal(recent.data.items[0].href,origin+'/notebooks/'+pub.id+'/sections/'+pub.section+'/pages/'+pub.page);
  assert.equal(recent.data.items[0].title,'Visible page');
  assert.deepEqual((await get('/widget/favourites')).data.items.map(x=>[x.id,x.favourite,x.pinned]),[[pub.page,true,true]]);
  assert.equal((await get('/widget/recent?limit=51')).status,422);
  assert.deepEqual((await get('/widget/tasks')).data,{completed:0,pending:0,total:0});
  assert.deepEqual((await get('/status')).data,{status:'ok',version:'0.9.5-beta.1'});
  assert.equal((await call('/widget/summary')).status,401);
  assert.equal((await call('/pages/'+ignored.page,'GET',undefined,bearer(key.data.key))).status,401);
  assert.equal((await call('/widget/tasks','POST',{},bearer(key.data.key))).status,405);
  const limited=await call('/api-keys','POST',{label:'Stats only',scopes:['summary:read']},auth);
  const minimal=await call('/widget/summary','GET',undefined,bearer(limited.data.key));
  assert.equal(minimal.status,200);assert.equal(Object.hasOwn(minimal.data,'tasks'),false);
  assert.equal((await call('/widget/recent','GET',undefined,bearer(limited.data.key))).status,403);
  const rotated=await call('/api-keys/'+key.data.id+'/rotate','POST',{},auth);assert.equal(rotated.status,200);
  assert.equal((await get('/widget/summary')).status,401);
  assert.equal((await call('/widget/summary','GET',undefined,bearer(rotated.data.key))).status,200);
  assert.equal((await call('/api-keys/'+key.data.id,'DELETE',{},auth)).status,200);
  assert.equal((await call('/widget/summary','GET',undefined,bearer(rotated.data.key))).status,401);
 } finally {await app.close();rmSync(dir,{recursive:true,force:true});}
});
