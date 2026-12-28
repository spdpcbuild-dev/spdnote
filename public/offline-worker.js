const CACHE='spdnote-shell-0.9.5-beta.1-v2';
const ASSETS=['/','/index.html','/app.css','/app.js','/icons.js','/logo.svg','/spdpc.png','/notebook-colors.js','/collaboration.js','/portability.js','/i18n.js','/knowledge.js','/knowledge.css','/manifest.webmanifest','/offline-worker.js'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('spdnote-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
 const navigation=req.mode==='navigate'&&(u.pathname==='/'||/^\/notebooks\/[^/]+\/sections\/[^/]+\/pages\/[^/]+$/.test(u.pathname));
 if(!navigation&&!ASSETS.includes(u.pathname))return;
 event.respondWith(fetch(req).then(response=>{if(response.ok&&!navigation&&!u.search&&response.type==='basic'){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(u.pathname,copy)))}return response}).catch(async()=>await caches.match(navigation?'/index.html':u.pathname)||Response.error()));
});
