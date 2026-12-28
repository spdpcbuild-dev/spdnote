import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../src/server.mjs';
const dir=mkdtempSync(join(tmpdir(),'spdnote-header-browser-')),app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+app.server.address().port;let browser;
try{
 const uid=await app.db.createUser('tester@example.test','Tester','test-password-browser',true),auth=app.db.session(uid);
 browser=await chromium.launch({headless:true,...(process.env.SPDNOTE_CHROMIUM_PATH?{executablePath:process.env.SPDNOTE_CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const ctx=await browser.newContext({viewport:{width:1440,height:900}});await ctx.addCookies([{name:'spdnote_session',value:auth.s,url,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();page.on('pageerror',e=>console.error(e.message));
 await page.goto(url);await page.locator('#user-menu-toggle').waitFor({state:'visible'});
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:800});
  const search=page.locator(width>650?'header label.search:visible':'header button[data-action=search]:visible'),language=page.locator('.top [data-action=language]'),theme=page.locator('.top [data-action=theme]'),user=page.locator('#user-menu-toggle');
  await language.waitFor({state:'visible'});await search.waitFor({state:'visible'});const [s,l,t,u]=await Promise.all([search.boundingBox(),language.boundingBox(),theme.boundingBox(),user.boundingBox()]);assert.ok(s.x<l.x&&l.x<t.x&&t.x<u.x,'header order at '+width);
  assert.ok(await page.locator('.top').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'header overflow at '+width);
  assert.equal(await language.getAttribute('aria-label'),'Język');assert.equal(await theme.getAttribute('aria-label'),'Motyw');
  assert.equal(await language.locator('svg').count(),1);assert.equal(await theme.locator('svg').count(),1);
 }
 await page.locator('.top [data-action=theme]').click();assert.deepEqual(await page.locator('[name=theme] option').allTextContents(),['Ciemny','Jasny']);await page.locator('[name=theme]').selectOption('light');await page.locator('#modal-form button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('#spd-app').dataset.theme==='light');
 await page.locator('.top [data-action=language]').click();assert.deepEqual(await page.locator('[name=locale] option').allTextContents(),['Angielski','Polski']);await page.locator('[name=locale]').selectOption('en');await page.locator('#modal-form button[type=submit]').click();await page.waitForFunction(()=>document.documentElement.lang==='en');
 await page.reload();await page.locator('#user-menu-toggle').waitFor({state:'visible'});assert.equal(await page.locator('#spd-app').getAttribute('data-theme'),'light');assert.equal(await page.locator('.top [data-action=language]').getAttribute('aria-label'),'Language');assert.equal(await page.locator('.top [data-action=theme]').getAttribute('aria-label'),'Theme');
 await page.locator('#user-menu-toggle').click();assert.equal(await page.locator('#user-menu [data-action=about] svg').count(),1);
 await page.locator('#user-menu [data-action=settings]').click();assert.equal(await page.locator('#modal-body select[name=theme],#modal-body select[name=locale]').count(),0);assert.equal(await page.locator('#modal-body [data-action=about] svg').count(),1);
 await ctx.close();console.log('PASS browser: header order desktop/mobile 320px, accessible controls, persisted language/theme and About icons');
}finally{await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true})}
