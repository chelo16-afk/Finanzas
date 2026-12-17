// Network first, but never wait long: after 1.5 s the saved copy opens and the network
// keeps going in the background, so the next launch already has the new version.
const CACHE='finanzas-v7';
const FILES=['./','index.html','prices.json','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const cached=req=>caches.match(req,{ignoreSearch:true}).then(h=>h||(req.mode==='navigate'?caches.match('index.html'):undefined));
self.addEventListener('fetch',e=>{
  const req=e.request;
  const u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('/version.json'))return;
  // prices: always try the network (no 1.5 s shortcut), the saved copy only when offline
  if(u.pathname.endsWith('/prices.json')){e.respondWith(fetch(req,{cache:'no-store'}).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put('prices.json',c))}return r}).catch(()=>caches.match('prices.json')));return}
  const net=fetch(req.mode==='navigate'?new Request(req.url,{cache:'no-store',credentials:'same-origin'}):new Request(req,{cache:'no-store'})).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r});
  e.waitUntil(net.catch(()=>{}));
  e.respondWith(new Promise(resolve=>{
    let done=false;const finish=r=>{if(!done&&r){done=true;resolve(r)}};
    // slow network: answer from the saved copy
    setTimeout(()=>cached(req).then(finish),1500);
    net.then(finish).catch(()=>cached(req).then(h=>{if(h)finish(h);else if(!done){done=true;resolve(Response.error())}}));
  }));
});
