// Network first, but never wait long: after 1.5 s the saved copy opens and the network
// keeps going in the background, so the next launch already has the new version.
const CACHE='finanzas-v4';
const FILES=['./','index.html','prices.json','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
const cached=req=>caches.match(req,{ignoreSearch:true}).then(h=>h||(req.mode==='navigate'?caches.match('index.html'):undefined));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||new URL(req.url).origin!==location.origin)return;
  const net=fetch(req,{cache:'no-store'}).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r});
  e.waitUntil(net.catch(()=>{}));
  e.respondWith(new Promise(resolve=>{
    let done=false;const finish=r=>{if(!done&&r){done=true;resolve(r)}};
    // slow network: answer from the saved copy
    setTimeout(()=>cached(req).then(finish),1500);
    net.then(finish).catch(()=>cached(req).then(h=>{if(h)finish(h);else if(!done){done=true;resolve(Response.error())}}));
  }));
});
