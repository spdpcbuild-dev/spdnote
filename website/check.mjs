import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const out=join(dirname(fileURLToPath(import.meta.url)),'dist');
const expected=['.nojekyll','LICENSE.txt','assets/demo.png','assets/logo.svg','assets/spd-web-logo.webp','index.html','page.css','pl/index.html','robots.txt','sitemap.xml'];
function walk(dir){return readdirSync(dir).flatMap(name=>{const p=join(dir,name);return statSync(p).isDirectory()?walk(p):[relative(out,p)]})}
assert.deepEqual(walk(out).sort(),expected.sort(),'artifact allowlist');
for(const lang of ['en','pl']){
 const file=join(out,lang==='pl'?'pl/index.html':'index.html');
 const html=readFileSync(file,'utf8');
 assert.ok(html.includes('<html lang="'+lang+'">'));
 assert.match(html, /<a href="https:\/\/spdweb\.pl">Designed by <img src="(?:\.\.\/|\.\/)assets\/spd-web-logo\.webp" width="20" height="20" alt="SPD web"><\/a>/);
 assert.doesNotMatch(html, /https:\/\/spdpc\.pl|assets\/spdpc\.png/);
 assert.ok(html.includes('https://buymeacoffee.com/spdpc'));
 assert.ok(html.includes('https://github.com/spdpcbuild-dev/spdnote'));
 for(const anchor of ['content','features','install','manual','releases','license']) assert.ok(html.includes('id="'+anchor+'"'));
 assert.doesNotMatch(html,/<script|<iframe|STATUS\.md|PLAN\.md|bloki\.md|\.local|192\.168\.|@gmail\.com/i);
 for(const [,value] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)){
  if(/^https:\/\//.test(value)) continue;
  const [path,fragment]=value.replace(/\?[^#]+/,'').split('#');
  if(!path){assert.ok(html.includes('id="'+fragment+'"'),'broken anchor '+value);continue}
  let dest=resolve(dirname(file),path);
  assert.ok(dest.startsWith(out+'/')||dest===out,'escaped root');
  if(existsSync(dest)&&statSync(dest).isDirectory())dest=join(dest,'index.html');
  assert.ok(existsSync(dest),'missing local link '+value);
 }
}
console.log('Website checks passed: bilingual language/anchors, safe artifact allowlist and relative links.');
