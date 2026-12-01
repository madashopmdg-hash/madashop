const CACHE = "mada-shop-v159";
const ASSETS = ["./", "./index.html", "./manifest.json", "./logo.png",
  "./icon-192.png", "./icon-512.png"];
const NET_TIMEOUT = 2500; // ms : au-delà, on sert la version en cache (évite le chargement interminable)

self.addEventListener("install", e => {
  // Chaque fichier est ajouté séparément : un fichier manquant ne doit pas bloquer l'installation
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(a => c.add(new Request(a, { cache: "reload" })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Firebase/Firestore et autres sites externes : laisser passer (Firebase gère sa synchro)
  if (url.origin !== location.origin) return;

  const fromCache = () => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html"));

  const isPage = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");
  const store = res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); } return res; };

  if (isPage) {
    // La page : réseau d'abord (toujours la dernière version), repli sur le cache après 2,5 s ou hors ligne
    e.respondWith(new Promise(resolve => {
      let done = false;
      const t = setTimeout(() => fromCache().then(r => { if (r && !done) { done = true; resolve(r); } }), NET_TIMEOUT);
      fetch(req, { cache: "no-cache" }).then(res => {
        clearTimeout(t);
        if (res && res.ok) { store(res); if (!done) { done = true; resolve(res); } }
        else if (!done) fromCache().then(r => { done = true; resolve(r || res); });
      }).catch(() => { clearTimeout(t); if (!done) fromCache().then(r => { done = true; resolve(r || Response.error()); }); });
    }));
    return;
  }

  // Autres fichiers (logo, icônes...) : cache d'abord, mise à jour en arrière-plan
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(cached => {
    const net = fetch(req).then(store).catch(() => null);
    if (cached) { e.waitUntil(net); return cached; }
    return net.then(r => r || fromCache() || Response.error());
  }));
});

self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(l=>l.length?l[0].focus():clients.openWindow("./")))});
