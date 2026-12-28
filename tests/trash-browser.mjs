import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../src/server.mjs';
import {id,now} from '../src/db.mjs';
const dir=mkdtempSync(join(tmpdir(),'spdnote-trash-browser-')),app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+app.server.address().port;
const db=app.db;let browser;
try{
 const uid=await db.createUser('tester@example.test','Tester','test-password-browser',true),auth=db.session(uid),bid=id(),sid=id();
 db.run('INSERT INTO notebooks(id,owner_id,title,colour,position) VALUES(?,?,?,?,?)',bid,uid,'Browser','blue',0);
 db.run('INSERT INTO sections(id,book_id,title,position) VALUES(?,?,?,?)',sid,bid,'General',0);
 const pid=db.newPage(sid,uid,'Active','note'),gone=db.newPage(sid,uid,'Trash fixture','note');db.run('UPDATE pages SET deleted=? WHERE id=?',now(),gone);
 browser=await chromium.launch({headless:true,...(process.env.SPDNOTE_CHROMIUM_PATH?{executablePath:process.env.SPDNOTE_CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const ctx=await browser.newContext();await ctx.addCookies([{name:'spdnote_session',value:auth.s,url,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();
 page.on('pageerror',e=>console.error(e.message));
 await page.goto(url+'/notebooks/'+bid+'/sections/'+sid+'/pages/'+pid);
 await page.locator('#body').waitFor({state:'visible'});
 await page.locator('[data-action=trash]').click();await page.getByText('Trash fixture',{exact:true}).waitFor();await page.locator('#trash-empty').waitFor();assert.equal(await page.locator('#trash-empty').isEnabled(),true);
 page.once('dialog',d=>d.dismiss());await page.locator('#trash-empty').click();assert.ok(db.get('SELECT 1 FROM pages WHERE id=?',gone));
 page.once('dialog',d=>d.accept());await page.locator('#trash-empty').click();await page.getByText('Kosz pusty.').waitFor();assert.ok(!db.get('SELECT 1 FROM pages WHERE id=?',gone));assert.ok(db.get('SELECT 1 FROM pages WHERE id=?',pid));
 await page.locator('#trash-policy-button').click();let enabled=page.locator('input[name=enabled]'),days=page.locator('input[name=days]');await enabled.waitFor();assert.equal(await enabled.isChecked(),false);assert.equal(await days.inputValue(),'30');assert.equal(await days.getAttribute('min'),'7');assert.equal(await days.getAttribute('max'),'90');
 await days.fill('6');assert.equal(await days.evaluate(e=>e.validity.valid),false);await days.fill('90');await enabled.check();
 page.once('dialog',d=>d.accept());await page.locator('#modal-form button[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#modal').classList.contains('open'));
 await page.reload();await page.locator('#body').waitFor({state:'visible'});await page.locator('#user-menu-toggle').click();await page.locator('[data-action=settings]').click();await page.locator('[data-action=trash-policy]').click();
 await page.locator('input[name=enabled]').waitFor();assert.equal(await page.locator('input[name=enabled]').isChecked(),true);assert.equal(await page.locator('input[name=days]').inputValue(),'90');
 await ctx.close();console.log('PASS browser: trash confirmation, no active removal, account retention controls, default OFF, persistence after reload');
}finally{await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true})}
