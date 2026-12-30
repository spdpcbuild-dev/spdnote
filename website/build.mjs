import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here,'..');
const out = join(here,'dist');
const repo='https://github.com/spdpcbuild-dev/spdnote';
const packages='https://github.com/spdpcbuild-dev/spdnote/pkgs/container/spdnote';
const site='https://spdpcbuild-dev.github.io/spdnote/';
const coffee='https://buymeacoffee.com/spdpc';
// Public Google Analytics stream number. Left empty, the page asks for no consent and counts nothing.
const analytics='G-SF6204B0T7';
// Google Search Console ownership tag; public. Do not remove, or the ownership is lost.
const verification='zElXtHDnSFXWJ-QQHRk9IWrNGwsEtZojGMdsuYsUR-I';
const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
const copy=JSON.parse(readFileSync(join(here,'public-content.json'),'utf8'));
if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(pkg.version)) throw Error('Invalid source version');
if (pkg.license!=='GPL-3.0-only') throw Error('Review public license copy before publishing');
const enc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const anchors=['features','install','manual','releases'];
const css=readFileSync(join(here,'page.css'),'utf8');
const js=readFileSync(join(here,'compose.mjs'),'utf8').replace('export function generateCompose','function generateCompose')+'\n'+readFileSync(join(here,'page.js'),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,8);
const rev=hash(css);
const svg={
 coffee:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h2a3 3 0 0 1 0 6h-2M3 22h17M8 5V2M13 5V2"/></svg>',
 github:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .7a11.4 11.4 0 0 0-3.6 22.2c.57.1.79-.25.79-.55v-2.1c-3.2.7-3.86-1.38-3.86-1.38-.52-1.32-1.27-1.67-1.27-1.67-1.05-.72.08-.71.08-.71 1.16.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.22-1.27-5.22-5.68 0-1.25.44-2.27 1.18-3.07-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.14 1.17a10.9 10.9 0 0 1 5.72 0c2.17-1.48 3.13-1.17 3.13-1.17.63 1.58.23 2.75.11 3.04.73.8 1.18 1.82 1.18 3.07 0 4.42-2.68 5.38-5.23 5.67.41.36.78 1.06.78 2.14v3.13c0 .31.21.66.79.55A11.4 11.4 0 0 0 12 .7z"/></svg>'
};
const card=([h,p],i)=>`<article><span class="number" aria-hidden="true">${String(i+1).padStart(2,'0')}</span><h3>${enc(h)}</h3><p>${enc(p)}</p></article>`;
const snippet=(s)=>`<pre tabindex="0"><code>${enc(s)}</code></pre>`;
const compose=`services:
  spdnote:
    image: ghcr.io/spdpcbuild-dev/spdnote:${pkg.version}
    container_name: spdnote
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      BASE_URL: http://localhost:8080
      MAX_UPLOAD_MB: "25"
    volumes:
      - spdnote-data:/data
volumes:
  spdnote-data:
`;
const source='docker compose up --build -d';
const composeForm=t=>{const f=t.composeForm;return `<article class="compose-generator" data-compose data-version="${enc(pkg.version)}" data-invalid="${enc(f.invalid)}" data-copied="${enc(f.copied)}" data-copy-failed="${enc(f.copyFailed)}"><h3>${enc(f.title)}</h3><p>${enc(f.intro)}</p><noscript><p>${enc(f.noJs)}</p></noscript><form hidden class="compose-fields">
<label>${enc(f.port)}<input name="port" type="number" min="1" max="65535" step="1" value="8080" required></label>
<label>${enc(f.bind)}<select name="bind"><option value="127.0.0.1">${enc(f.local)}</option><option value="0.0.0.0">${enc(f.lan)}</option></select></label>
<label class="compose-wide">${enc(f.origin)}<input name="baseUrl" type="url" placeholder="http://localhost:8080" aria-describedby="compose-origin-help"><small id="compose-origin-help">${enc(f.originHelp)}</small></label>
<label>${enc(f.timezone)}<input name="timezone" value="Europe/Warsaw" required></label>
<label>${enc(f.upload)}<input name="upload" type="number" min="1" max="1024" step="1" value="25" required></label>
<label class="compose-wide">${enc(f.storage)}<select name="storage"><option value="volume">${enc(f.volume)}</option><option value="bind">${enc(f.directory)}</option></select></label>
<label class="compose-wide" data-compose-path hidden>${enc(f.path)}<input name="path" placeholder="/srv/spdnote/data" disabled><small>${enc(f.pathHelp)}</small></label>
<p class="compose-wide callout" data-compose-warning hidden>${enc(f.networkWarning)}</p>
</form><div class="compose-result" hidden><label for="compose-output">${enc(f.output)}</label><textarea id="compose-output" rows="16" readonly spellcheck="false"></textarea><div class="actions"><button class="button primary" type="button" data-compose-copy>${enc(f.copy)}</button><button class="button" type="button" data-compose-download>${enc(f.download)}</button></div><p role="status" aria-live="polite" data-compose-status></p></div></article>`;};

rmSync(out,{force:true,recursive:true});mkdirSync(out,{recursive:true});
mkdirSync(join(out,'assets'));mkdirSync(join(out,'pl'));
for(const file of ['logo.svg','spd-web-logo.webp','demo-en.png','demo-pl.png']) copyFileSync(join(here,'assets',file),join(out,'assets',file));
copyFileSync(join(root,'LICENSE'),join(out,'LICENSE.txt'));
writeFileSync(join(out,'page.css'),css);writeFileSync(join(out,'page.js'),js);writeFileSync(join(out,'.nojekyll'),'');
for(const lang of ['en','pl']){
 const t=copy[lang],up=lang==='pl'?'../':'./';
 const local=lang==='pl'?'pl/':'';
 const release=copy.release.version===pkg.version?copy.release[lang]:[];
 const imageTag=enc(pkg.version);
 const body=`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${enc(t.title)}</title><meta name="description" content="${enc(t.description)}">
<meta name="theme-color" content="#101a28">
${local?'':`<meta name="google-site-verification" content="${verification}">
`}<link rel="canonical" href="${site+local}"><link rel="alternate" hreflang="en" href="${site}"><link rel="alternate" hreflang="pl" href="${site}pl/">
<link rel="icon" href="${up}assets/logo.svg" type="image/svg+xml"><link rel="stylesheet" href="${up}page.css?v=${rev}">
</head>
<body><a class="skip" href="#content">${enc(t.skip)}</a>
<header><div class="wrap top">
<a class="brand" href="${up+local}"><img width="40" height="40" src="${up}assets/logo.svg" alt=""><span><strong>SPD</strong><b>note</b><small>SELF-HOSTED NOTEBOOK</small></span></a>
<nav aria-label="${lang==='pl'?'Menu główne':'Main navigation'}">${anchors.map((a,i)=>`<a href="#${a}">${enc(t.nav[i])}</a>`).join('')}<a href="${repo}">GitHub</a></nav>
<div class="language" aria-label="Language"><a lang="en" hreflang="en" href="${up}"${lang==='en'?' aria-current="page"':''}>EN</a><a lang="pl" hreflang="pl" href="${up}pl/"${lang==='pl'?' aria-current="page"':''}>PL</a></div>
</div></header>
<main id="content" class="wrap">
<section class="hero"><div class="hero-text"><span class="eyebrow">SELF-HOSTED · OPEN SOURCE · v${imageTag}</span><h1>${enc(t.hero)}</h1><p class="lead">${enc(t.intro)}</p><div class="actions"><a class="button primary" href="#install">${enc(t.main)}</a><a class="button" href="#manual">${enc(t.secondary)}</a></div></div><figure><a href="${up}assets/demo-${lang}.png"><img src="${up}assets/demo-${lang}.png" width="1280" height="770" alt="${enc(t.caption)}"></a><figcaption>${enc(t.caption)}</figcaption></figure></section>
<section id="features"><h2>${enc(t.nav[0])}</h2><div class="features">${t.features.map(card).join('')}</div></section>
<section id="install"><h2>${enc(t.nav[1])}</h2><p class="section-lead">${enc(t.installLead)}</p><div class="install-grid"><article><h3>${enc(t.imageTitle)}</h3><p>${enc(t.imageLead)}</p><p><a href="${packages}">${enc(t.packageLink)}</a></p>${snippet(compose)}${snippet('docker compose pull && docker compose up -d')}</article><article><h3>${enc(t.sourceTitle)}</h3><p>${enc(t.sourceLead)}</p>${snippet('git clone --branch beta '+repo+'.git\ncd spdnote\n'+source)}<p class="callout">${enc(t.config)}</p></article>${composeForm(t)}</div></section>
<section id="manual"><h2>${enc(t.nav[2])}</h2><p class="section-lead">${enc(t.manualLead)}</p><div class="manual">${t.manual.map(card).join('')}</div></section>
<section id="releases"><h2>${enc(t.nav[3])}</h2><article class="release"><span class="badge">v${imageTag} · ${lang==='pl'?'wersja kodu':'source version'}</span><p>${enc(t.releaseLead)}</p>${release.length?'<ul>'+release.map(s=>'<li>'+enc(s)+'</li>').join('')+'</ul>':''}<p><a href="${repo}/releases">${enc(t.releaseLink)}</a></p></article></section>
<section id="license" class="license"><h2>${enc(t.license)}</h2><p>${enc(t.licenseLead)} <a href="${up}LICENSE.txt">GPL-3.0-only</a> · <a href="${repo}/blob/beta/NOTICE.md">NOTICE</a> · <a href="${repo}/issues">${enc(t.contact)}</a></p></section>
</main><footer><div class="wrap footer"><a href="${coffee}">${svg.coffee}Buy me a coffee</a><a href="https://spdweb.pl">${enc(t.footer)} <img src="${up}assets/spd-web-logo.webp" width="20" height="20" alt="SPD web"></a><a href="${repo}">${svg.github}SPDnote v${imageTag}</a>${analytics?`<button type="button" data-consent-again hidden>${enc(t.consent.again)}</button>`:''}</div></footer>
${analytics?`<section class="consent" data-stream="${analytics}" aria-label="${enc(t.consent.title)}" hidden><h2>${enc(t.consent.title)}</h2><p>${enc(t.consent.text)}</p><div><button type="button" class="button" data-consent="yes">${enc(t.consent.yes)}</button><button type="button" class="button" data-consent="no">${enc(t.consent.no)}</button></div></section>
<script src="${up}page.js?v=${hash(js)}" defer></script>`:''}
</body></html>`;
 writeFileSync(join(out,local,'index.html'),body);
}
writeFileSync(join(out,'robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+site+'sitemap.xml\n');
writeFileSync(join(out,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site}</loc></url><url><loc>${site}pl/</loc></url></urlset>`);
console.log('Built bilingual public-only SPDnote website:',pkg.version);
