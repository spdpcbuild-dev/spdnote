import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const dir=resolve('website/dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{try {let path=resolve(dir,'.'+new URL(req.url,'http://localhost').pathname);if(path!==dir&&!path.startsWith(dir+sep))throw Error();if((await stat(path)).isDirectory())path=resolve(path,'index.html');res.setHeader('content-type',mime[extname(path)]||'application/octet-stream');res.end(await readFile(path));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/`;
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
 for(const [lang,width] of [['en',1440],['pl',1440],['en',390],['pl',390]]) {
  const context=await browser.newContext({viewport:{width,height:900},permissions:['clipboard-read','clipboard-write'],acceptDownloads:true});const page=await context.newPage();
  const errors=[];const outside=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:'))outside.push(r.url());});
  await page.goto(base+(lang==='pl'?'pl/':''));await page.locator('[data-consent="no"]').click();
  await page.locator('#install').scrollIntoViewIfNeeded();const g=page.locator('[data-compose]');const out=g.locator('textarea');
  assert.equal(await g.locator('h3').textContent(),lang==='en'?'Compose generator':'Generator Compose');assert.match(await out.inputValue(),/127\.0\.0\.1:8080:8080/);
  await g.locator('[name=port]').fill('12345');assert.match(await out.inputValue(),/localhost:12345/);
  await g.locator('[name=storage]').selectOption('bind');assert.equal(await g.locator('[data-compose-copy]').isDisabled(),true);
  await g.locator('[name=path]').fill('/srv/notes test');await g.locator('[name=bind]').selectOption('0.0.0.0');await g.locator('[name=baseUrl]').fill('https://notes.example.test');await g.locator('[name=upload]').fill('30');
  const expected=await out.inputValue();assert.match(expected,/BASE_URL: "https:\/\/notes.example.test"/);assert.match(expected,/source: "\/srv\/notes test"/);assert.match(expected,/MAX_UPLOAD_MB: "30"/);
  assert.equal(await g.locator('[data-compose-warning]').isVisible(),true);await g.locator('[data-compose-copy]').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected);
  const [download]=await Promise.all([page.waitForEvent('download'),g.locator('[data-compose-download]').click()]);assert.equal(download.suggestedFilename(),'compose.yaml');assert.equal(await readFile(await download.path(),'utf8'),expected);
  if (process.env.CI) {const config=JSON.parse(execFileSync('docker',['compose','-f','-','config','--format','json'],{input:expected,encoding:'utf8'}));assert.equal(config.services.spdnote.volumes[0].source,'/srv/notes test');assert.equal(config.services.spdnote.ports[0].published,'12345');}
  await g.locator('[name=baseUrl]').fill('https://notes.example.test/foo');assert.equal(await out.inputValue(),'');assert.equal(await g.locator('[data-compose-download]').isDisabled(),true);
  await g.locator('[name=baseUrl]').fill('https://notes.example.test');assert.equal(await g.locator('[data-compose-download]').isDisabled(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true,'no horizontal page overflow');assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  await context.close();console.log(`${lang} ${width}px generator, clipboard, download, validation and privacy passed`);
 }
}finally{await browser?.close();server.close();}
