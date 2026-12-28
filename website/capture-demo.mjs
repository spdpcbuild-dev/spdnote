import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { createApp } from '../src/server.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const fixtures={
  en:{book:'Projects',section:'General',page:'Weekend plan',h:'Small lab project',p:'Notes, instructions and tasks in one place.',todo:'To do',items:['Prepare the configuration plan','Verify backups','Organize documentation'],end:'All example data is fictional.',language:'Language',theme:'Theme'},
  pl:{book:'Projekty',section:'Ogólne',page:'Plan weekendu',h:'Projekt małego laboratorium',p:'Notatki, instrukcje i zadania w jednym miejscu.',todo:'Do zrobienia',items:['Przygotować plan konfiguracji','Sprawdzić kopie zapasowe','Uporządkować dokumentację'],end:'Wszystkie przykładowe dane są fikcyjne.',language:'Język',theme:'Motyw'}
};
const textNode=(t,v)=>({t,c:[{t:'text',v}]});
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.env.SPDNOTE_CHROMIUM_PATH?{executablePath:process.env.SPDNOTE_CHROMIUM_PATH,args:['--no-sandbox']}: {})});
  for(const [lang,f] of Object.entries(fixtures)){
    const dir=mkdtempSync(join(tmpdir(),'spdnote-website-demo-'));
    const app=createApp({dataDir:dir});
    try {
    await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+app.server.address().port;
    const uid=await app.db.createUser('demo-'+lang+'@example.test','Demo',randomUUID(),true);
    app.db.run('UPDATE users SET locale=?,theme=? WHERE id=?',lang,'dark',uid);
    const bid=randomUUID(),sid=randomUUID();
    app.db.run('INSERT INTO notebooks(id,owner_id,title,colour,position) VALUES(?,?,?,?,?)',bid,uid,f.book,'#3979ED',0);
    app.db.run('INSERT INTO sections(id,book_id,title,position) VALUES(?,?,?,0)',sid,bid,f.section);
    const doc=[textNode('h2',f.h),textNode('p',f.p),textNode('h2',f.todo),{t:'ul',c:f.items.map(item=>textNode('li',item))},textNode('p',f.end)];
    const pid=app.db.newPage(sid,uid,f.page,'note',doc);
    const auth=app.db.session(uid);
    const ctx=await browser.newContext({viewport:{width:1280,height:770},deviceScaleFactor:1,locale:lang==='pl'?'pl-PL':'en-US',timezoneId:'UTC'});
    try {
      await ctx.addCookies([{name:'spdnote_session',value:auth.s,url,httpOnly:true,sameSite:'Strict'}]);
      const page=await ctx.newPage(),errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      await page.goto(url+'/notebooks/'+bid+'/sections/'+sid+'/pages/'+pid);
      await page.locator('#title').waitFor({state:'visible'});
      await page.waitForFunction(title=>document.querySelector('#title')?.textContent===title,f.page);
      await page.getByText(f.end,{exact:true}).waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('.top [data-action=language]').getAttribute('aria-label'),f.language);
      assert.equal(await page.locator('.top [data-action=theme]').getAttribute('aria-label'),f.theme);
      assert.equal(await page.locator('#body').isVisible(),true);
      assert.ok(await page.locator('#body').textContent().then(t=>f.items.every(item=>t.includes(item))));
      await page.evaluate(async()=>{await document.fonts.ready;document.activeElement?.blur();});
      await page.screenshot({path:join(here,'assets','demo-'+lang+'.png'),animations:'disabled',caret:'hide'});
      assert.deepEqual(errors,[]);
      console.log('Captured real SPDnote '+lang+' at 1280×770, using isolated synthetic data');
    } finally {await ctx.close();}
    } finally {await app.close();rmSync(dir,{recursive:true,force:true});}
  }
} finally {await browser?.close();}
