const CACHE = "forms-v2";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png"];
// 文件掃描頁需要的程式檔（只有程式，不含任何照片或 PDF）
const SCAN = ["scan.html", "lib/pdf-lib.min.js", "lib/jscanify.js", "lib/opencv.js"];
const isLib = url => /\/lib\/[^/]+$/.test(url.pathname);
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // 掃描頁的套件檔（lib/）內容固定且很大：手機裡有就直接用，沒有才上網抓。日後更換套件時要換檔名。
  if (isLib(url)) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    })));
    return;
  }
  // 其他：先抓網路上最新的（每次都向伺服器確認有沒有新版，不用瀏覽器暫存的舊版）；沒網路時才用手機裡存的舊資料
  e.respondWith(fetch(new Request(e.request, { cache: "no-cache" })).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
// 掃描頁開啟時會送來這個訊息：把掃描頁的程式檔補齊到手機裡，之後離線也能用
self.addEventListener("message", e => {
  if (!e.data || e.data.type !== "cache-scan") return;
  e.waitUntil(caches.open(CACHE).then(async c => {
    let ok = true;
    for (const u of SCAN) {
      try {
        if (isLib(new URL(u, location.href)) && await c.match(u)) continue;
        const r = await fetch(u, { cache: "no-cache" });
        if (r.ok) await c.put(u, r); else ok = false;
      } catch (err) { if (!(await c.match(u))) ok = false; }
    }
    if (e.source) e.source.postMessage({ type: "scan-cached", ok });
  }));
});
