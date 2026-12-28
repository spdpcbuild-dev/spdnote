/** Real-browser knowledge UI acceptance, isolated local server, no catalog or cloud. */
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../src/server.mjs';

const dir=mkdtempSync(join(tmpdir(),'spdnote-knowledge-ui-'));
const app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+app.server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.SPDNOTE_CHROMIUM_PATH?{executablePath:process.env.SPDNOTE_CHROMIUM_PATH,args:['--no-sandbox']}: {})});
 const context=await browser.newContext({viewport:{width:1440,height:900}});const page=await context.newPage();
 page.setDefaultTimeout(12000);
 const errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error'&&m.text().includes('Content Security Policy'))errors.push(m.text().slice(0,200))});
 await page.route('**/*',async route=>{
  if(route.request().url().startsWith(url+'/')){
   // Deliberately slow the real assignee endpoint to expose overlapping hub/detail controls.
   if(route.request().url().includes('/api/v1/knowledge/assignees/'))await new Promise(r=>setTimeout(r,350));
   return route.continue();
  }
  external.push(route.request().url());return route.abort();
 });
 await page.goto(url);await page.locator('#auth-username').fill('knowledge@example.test');
 await page.locator('#auth-name').fill('Knowledge owner');await page.locator('#auth-password').fill('knowledge-test-password');
 await page.locator('#auth-confirm').fill('knowledge-test-password');await page.locator('#auth form button[type=submit]').click();
 await page.getByRole('button',{name:'Utwórz pierwszy notes'}).click();await page.locator('#modal-form input[name=title]').fill('Synthetic knowledge');
 const submit=()=>page.locator('#modal-form button[type=submit]').click();
 await submit();await page.getByRole('button',{name:'Lista zakupów',exact:true}).click();
 await page.locator('#modal-form input[name=title]').fill('Synthetic list');await submit();
 await page.locator('#title').waitFor();
 await page.locator('#body').fill('Local knowledge marker');
 await page.locator('#task-form input[name=label]').fill('Synthetic milk');
 await page.locator('#task-form button[type=submit]').click();
 await page.getByRole('button',{name:'Tagi',exact:true}).click();
 await page.locator('#modal-form input[name=tag]').fill('FixtureTag');await submit();
 await page.locator('.knowledge-row').filter({hasText:'FixtureTag'}).waitFor();
 await page.locator('[data-knowledge=search-tag]').click();
 await page.locator('.knowledge-card').filter({hasText:'Synthetic list'}).waitFor();
 const close=()=>page.locator('#modal .dialog-title button').click();
 await close();
 await page.locator('[data-action=knowledge-capture]').click();
 await page.locator('#modal-form input[name=title]').fill('Synthetic captured');
 await page.locator('#knowledge-capture-text').fill('Captured locally');
 await page.locator('#modal-form input[name=source]').fill('https://example.test/no-network');
 await submit();
 await page.waitForFunction(()=>document.querySelector('#title')?.textContent==='Synthetic captured');
 assert.match(await page.locator('#body').textContent(),/Captured locally/);
 await page.locator('[data-action=knowledge-links]').click();
 await page.locator('#modal-form input[name=q]').fill('Synthetic list');await submit();
 const target=page.locator('.knowledge-row').filter({hasText:'Synthetic list'});
 await target.locator('[data-knowledge=link-add]').click();
 await page.locator('[data-knowledge=link-remove]').waitFor();
 await page.locator('#modal-body [data-knowledge=open]').first().click();
 await page.waitForFunction(()=>document.querySelector('#title')?.textContent==='Synthetic list');
 await page.locator('[data-action=knowledge-links]').click();
 await page.locator('#modal-body').getByText('Synthetic captured',{exact:true}).waitFor();await close();
 await page.locator('[data-action=knowledge-tasks]').click();
 let task=page.locator('.knowledge-card').filter({hasText:'Synthetic milk'});
 await task.waitFor();
 const oldLookup=page.waitForResponse(r=>r.url().includes('/api/v1/knowledge/assignees/'));
 await task.locator('[data-knowledge=task-edit]').click();
 // The hub filter must disappear at once, even before the assignee response.
 assert.equal(await page.locator('#modal-title').textContent(),'Szczegóły zadania');
 assert.equal(await page.locator('#modal-form select[name=status]').count(),0);
 // Back during an in-flight lookup must cancel the view, not resurrect it.
 await page.locator('[data-knowledge=task-back]').click();
 await (await oldLookup).finished();
 await page.locator('.knowledge-card').filter({hasText:'Synthetic milk'}).waitFor();
 assert.equal(await page.locator('#modal-title').textContent(),'Centrum zadań');
 await task.locator('[data-knowledge=task-edit]').click();
 await page.locator('#modal-form input[name=due]').waitFor();
 await page.locator('#modal-form select[name=priority]').selectOption('high');
 await page.locator('#modal-form input[name=due]').fill('2026-12-30');
 const taskForm=page.locator('#modal-form');
 assert.equal(await taskForm.locator('[name=priority]').inputValue(),'high','priority input value before submit');
 assert.equal(await taskForm.locator('[name=due]').inputValue(),'2026-12-30','due input value before submit');
 assert.equal(await taskForm.evaluate(f=>f.checkValidity()),true,'valid task form before submit');
 const savedDetails=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().includes('/api/v1/knowledge/tasks/'));
 await submit();
 const saved=await savedDetails;assert.equal(saved.status(),200,await saved.text());
 const body=await saved.json();assert.equal(body.priority,'high');assert.equal(body.due,'2026-12-30');
 task=page.locator('.knowledge-card').filter({hasText:'Synthetic milk'});
 try{await task.getByText('Wysoki',{exact:true}).waitFor()}catch(e){console.error('Task metadata is saved but hub did not refresh:',await page.locator('#modal-title').textContent(),await page.locator('#modal-error').textContent(),await page.locator('#modal-body').innerText());throw e}
 assert.equal(await task.getByText('2026-12-30',{exact:true}).isVisible(),true);
 await task.locator('[data-knowledge=task-toggle]').click();
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.knowledge-card')).some(e=>e.textContent.includes('Synthetic milk')));
 await page.locator('#modal-form select[name=status]').selectOption('done');await submit();
 task=page.locator('.knowledge-card').filter({hasText:'Synthetic milk'});
 await task.locator('.knowledge-done').waitFor();
 await task.locator('[data-knowledge=repeat]').click();
 await page.locator('#modal-form input[name=title]').fill('Synthetic next run');await submit();
 await page.waitForFunction(()=>document.querySelector('#title')?.textContent==='Synthetic next run');
 assert.equal(await page.getByRole('checkbox',{name:'Synthetic milk'}).isChecked(),false);
 await page.locator('[data-action=knowledge-ocr]').click();
 await page.getByText('Brak obrazów i plików PDF.',{exact:true}).waitFor();await close();
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Notesy',exact:true}).click();
 await page.locator('[data-action=knowledge-tasks]').click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
 await close();
 const captureTab=await page.context().newPage();await captureTab.setViewportSize({width:390,height:844});
 captureTab.setDefaultTimeout(12000);
 captureTab.on('pageerror',e=>errors.push(String(e)));
 await captureTab.route('**/*',route=>{if(route.request().url().startsWith(url+'/'))return route.continue();external.push(route.request().url());return route.abort()});
 await captureTab.goto(url+'/#capture');await captureTab.locator('#knowledge-capture-text').waitFor();
 assert.equal(await captureTab.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
 await captureTab.close();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('Knowledge browser smoke passed: real tags/search, clipboard capture, outgoing/backlinks, task priority/due, toggle and repeat, OCR panel, mobile layouts and bookmarklet capture route.');
}finally{await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true})}
