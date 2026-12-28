import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../src/server.mjs';
import {createAbout,versionParts,compareVersion,selectRelease} from '../src/about.mjs';
const release=(tag,prerelease=tag.includes('-'),draft=false)=>({tag_name:tag,prerelease,draft,html_url:'https://evil.invalid'});
test('SemVer selection respects channel, drafts, numeric prerelease precedence, stable upgrade and safe link',()=>{
 const releases=[release('v2.0.0-dev'),release('v1.0.0-beta.2'),release('v1.0.0-beta.10'),release('v1.1.0',false,true),release('v0.9.9'),release('bad')];
 const beta=selectRelease('0.9.5-beta',releases);assert.equal(beta.latest,'v1.0.0-beta.10');assert.equal(beta.state,'update_available');assert.equal(beta.url,'https://github.com/spdpcbuild-dev/spdnote/releases/tag/v1.0.0-beta.10');
 assert.equal(selectRelease('0.9.5',releases).latest,'v0.9.9');
 assert.equal(selectRelease('0.9.5-beta',[release('0.9.5')]).state,'update_available');
 assert.equal(selectRelease('0.9.5-beta',[release('0.9.5-beta')]).state,'up_to_date');
 assert.equal(selectRelease('0.9.5-beta',[release('0.9.4')]).state,'up_to_date');
 assert.equal(selectRelease('0.9.5-beta',[release('99.0.0',false,true)]),null);
 assert.equal(versionParts('01.0.0'),null);assert.equal(versionParts('1.0.0-beta.01'),null);
 assert.equal(compareVersion(versionParts('1.0.0-beta.10'),versionParts('1.0.0-beta.2')),1);
 assert.equal(compareVersion(versionParts('1.0.0+build.2'),versionParts('1.0.0+build.1')),0);
});
test('manual checker returns honest offline/private/rate-limit/no-release, success cache only',async()=>{
 for(const [status,state] of [[404,'unavailable'],[429,'rate_limited'],[403,'rate_limited'],[503,'unavailable']]){
  const a=createAbout('0.9.5-beta',{releaseFetch:async()=>new Response('',{status})});
  assert.equal((await a.check()).state,state);assert.equal(a.facts().update,null);
 }
 const no=createAbout('0.9.5-beta',{releaseFetch:async()=>Response.json([])});assert.equal((await no.check()).state,'no_release');
 let calls=0;const offline=createAbout('0.9.5-beta',{releaseFetch:()=>{calls++;throw Error('offline')}});
 assert.equal((await offline.check()).state,'unavailable');assert.equal((await offline.check()).state,'unavailable');assert.equal(calls,2);
 const a=createAbout('0.9.5-beta',{releaseFetch:async()=>{calls++;return Response.json([release('0.9.6-beta')])}});
 const before=calls;assert.equal(a.facts().update,null);const [x,y]=await Promise.all([a.check(),a.check()]);assert.deepEqual(x,y);assert.deepEqual(await a.check(),x);assert.equal(calls,before+1);
});
test('About API requires session and CSRF, never calls upstream without explicit request, returns safe facts only',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'spdnote-about-'));let calls=0;
 const app=createApp({dataDir:dir,releaseFetch:async(url,options)=>{
  calls++;assert.equal(url,'https://api.github.com/repos/spdpcbuild-dev/spdnote/releases?per_page=100');
  assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert.ok(options.signal);
  assert.deepEqual(Object.keys(options.headers).sort(),['Accept','User-Agent']);assert.equal(options.body,undefined);
  return Response.json([release('0.9.6-beta')]);
 }});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port+'/api/v1';
 const request=(path,method='GET',auth=null)=>fetch(base+path,{method,headers:{...(auth?{cookie:'spdnote_session='+auth.s,'x-spdnote-csrf':auth.csrf}:{}),...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:'{}'}:{})});
 try{
  assert.equal(calls,0);assert.equal((await request('/about')).status,401);const uid=await app.db.createUser('test@example.test','Tester','test-password-123',true),auth=app.db.session(uid);
  const a=await request('/about','GET',auth);assert.equal(a.status,200);assert.equal(a.headers.get('cache-control'),'private, no-store');const facts=await a.json();
  assert.deepEqual(Object.keys(facts).sort(),['architecture','license','links','node','platform','update','uptimeSeconds','version']);
  assert.equal(facts.license,'GPL-3.0-only');assert.equal(facts.update,null);assert.equal(calls,0);
  assert.equal((await request('/about/updates','POST',{...auth,csrf:'invalid'})).status,403);assert.equal(calls,0);
  const result=await (await request('/about/updates','POST',auth)).json();assert.equal(result.state,'update_available');assert.equal(result.latest,'0.9.6-beta');assert.equal(calls,1);
  assert.deepEqual((await (await request('/about','GET',auth)).json()).update,result);assert.equal(calls,1);
 }finally{await app.close();rmSync(dir,{recursive:true,force:true})}
});
