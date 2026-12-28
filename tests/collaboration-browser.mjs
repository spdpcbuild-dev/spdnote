import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../src/server.mjs';
import {id,hashSecret} from '../src/db.mjs';
const dir=mkdtempSync(join(tmpdir(),'spdnote-sync-browser-')),app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+app.server.address().port;
const db=app.db;let browser;
try{
 const uid=await db.createUser('browser@example.test','Tester','test-password-browser',true),auth=db.session(uid),bid=id(),sid=id();
 db.run('INSERT INTO notebooks(id,owner_id,title,colour,position) VALUES(?,?,?,?,?)',bid,uid,'Browser','blue',0);
 db.run('INSERT INTO sections(id,book_id,title,position) VALUES(?,?,?,?)',sid,bid,'General',0);
 const pid=db.newPage(sid,uid,'Browser test','note',[{t:'p',c:[{t:'text',v:'Initial'}]}],[]);
 browser=await chromium.launch({headless:true,...(process.env.SPDNOTE_CHROMIUM_PATH?{executablePath:process.env.SPDNOTE_CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const context=await browser.newContext();await context.addCookies([{name:'spdnote_session',value:auth.s,url,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();page.on('pageerror',error=>console.error('Browser error:',error.message));
 await page.goto(url+'/notebooks/'+bid+'/sections/'+sid+'/pages/'+pid);await page.locator('#body').waitFor({state:'visible'});assert.match(await page.locator('#body').innerText(),/Initial/);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await context.setOffline(true);await page.locator('#body').fill('offline-unique-secret-text');
 await page.waitForFunction(async()=>{const req=indexedDB.open('spdnote-drafts-v1',1);const db=await new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=no});try{return await new Promise(ok=>{const r=db.transaction('drafts').objectStore('drafts').count();r.onsuccess=()=>ok(r.result>0)})}finally{db.close()}});
 const persisted=await page.evaluate(async()=>{const req=indexedDB.open('spdnote-drafts-v1',1),db=await new Promise(ok=>req.onsuccess=()=>ok(req.result));try{const rows=await new Promise(ok=>{const r=db.transaction('drafts').objectStore('drafts').getAll();r.onsuccess=()=>ok(r.result)});return rows.map(r=>({iv:r.iv.length,cipher:new TextDecoder().decode(r.cipher),keys:Object.keys(r)}))}finally{db.close()}});
 assert.equal(persisted.length,1);assert.equal(persisted[0].iv,12);assert.ok(!persisted[0].cipher.includes('offline-unique-secret-text'));assert.deepEqual(persisted[0].keys.sort(),['cipher','iv']);
 const cached=await page.evaluate(async()=>{const keys=await caches.keys();return (await Promise.all(keys.map(async k=>(await (await caches.open(k)).keys()).map(x=>x.url)))).flat()});assert.ok(cached.length>5);assert.ok(!cached.some(x=>x.includes('/api/')));assert.ok(cached.some(x=>x.endsWith('/knowledge.js')));
 await context.setOffline(false);await page.waitForFunction(async pid=>{const p=await (await fetch('/api/v1/pages/'+pid)).json();return JSON.stringify(p.doc).includes('offline-unique-secret-text')},pid,{timeout:20000});
 // Confirmed lock must hide the open editor and never reveal plaintext from cache.
 const pin=await hashSecret('1234');db.run('UPDATE notebooks SET pin=? WHERE id=?',pin,bid);
 const session=db.sessionAuth(auth.s);db.run('DELETE FROM unlocks WHERE book_id=?',bid);
 await page.waitForFunction(()=>!document.querySelector('#body')?.textContent?.includes('offline-unique-secret-text'),{},{timeout:15000});
 const denied=await page.evaluate(async pid=>(await fetch('/api/v1/pages/'+pid)).status,pid);assert.equal(denied,423);
 await context.setOffline(true);assert.equal(await page.evaluate(async pid=>{try{await fetch('/api/v1/pages/'+pid);return false}catch{return true}},pid),true);
 await context.setOffline(false);db.run('INSERT INTO unlocks VALUES(?,?,?)',session.session_hash,bid,Date.now()+60000);
 await page.reload();await page.locator('#body').waitFor({state:'visible'});assert.match(await page.locator('#body').innerText(),/offline-unique-secret-text/);
 await context.setOffline(true);await page.locator('#body').fill('pending-protected-draft');
 await page.waitForFunction(()=>!document.querySelector('#body')?.textContent?.includes('pending-protected-draft'),{},{timeout:24000});
 const draftCount=await page.evaluate(async()=>{const req=indexedDB.open('spdnote-drafts-v1',1),db=await new Promise(ok=>req.onsuccess=()=>ok(req.result));try{return await new Promise(ok=>{const r=db.transaction('drafts').objectStore('drafts').count();r.onsuccess=()=>ok(r.result)})}finally{db.close()}});
 assert.equal(draftCount,1,'encrypted protected draft survives unverified network outage');
 await context.close();console.log('PASS browser: encrypted offline draft, reconnect, static-only PWA, PIN lock and offline API denial');
}finally{await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true})}
