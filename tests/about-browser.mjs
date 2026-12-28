import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../src/server.mjs';
const dir=mkdtempSync(join(tmpdir(),'spdnote-about-browser-'));let requests=0;
const app=createApp({dataDir:dir,releaseFetch:async()=>{requests++;return Response.json([{tag_name:'0.9.6-beta',draft:false,prerelease:true}])}});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+app.server.address().port;let browser;
try{
 const uid=await app.db.createUser('tester@example.test','Tester','test-password-browser',true),auth=app.db.session(uid);
 browser=await chromium.launch({headless:true,...(process.env.SPDNOTE_CHROMIUM_PATH?{executablePath:process.env.SPDNOTE_CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const ctx=await browser.newContext({permissions:['clipboard-read','clipboard-write']});await ctx.addCookies([{name:'spdnote_session',value:auth.s,url,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();page.on('pageerror',e=>console.error(e.message));
 await page.goto(url);await page.locator('#user-menu-toggle').waitFor({state:'visible'});await page.locator('#user-menu-toggle').click();assert.equal(await page.locator('#user-menu [data-action=about] svg').count(),1);await page.locator('#user-menu [data-action=about]').click();await page.getByText('SPDnote v0.9.5-beta.1',{exact:true}).last().waitFor();
 await page.locator('#about-check').waitFor();assert.equal(requests,0);
 assert.match(await page.locator('#modal-body').innerText(),/GPL-3\.0-only/);assert.match(await page.locator('#modal-body').innerText(),/Node\.js/);assert.ok(!(await page.locator('#modal-body').innerText()).includes('127.0.0.1'));
 await page.locator('#about-check').click();await page.getByText(/Dostępne nowsze wydanie: 0.9.6-beta/).waitFor();assert.equal(requests,1);assert.equal(await page.locator('#about-update-link a').getAttribute('href'),'https://github.com/spdpcbuild-dev/spdnote/releases/tag/0.9.6-beta');
 await page.locator('#about-copy').click();const copied=await page.evaluate(()=>navigator.clipboard.readText());assert.match(copied,/SPDnote\nWersja: 0\.9\.5-beta\.1/);assert.ok(!copied.includes('127.0.0.1'));assert.ok(!copied.includes('tester@example.test'));
 await ctx.close();console.log('PASS browser: About menu, safe facts, manual update, safe copy');
}finally{await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true})}
