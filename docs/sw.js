// 文件掃描：離線機制。存進手機的只有程式檔，不含任何照片或 PDF。
// 同一個網域（github.io 帳號）底下還有其他網站，快取空間是共用的，
// 所以快取名稱帶上本站的路徑，而且清理舊快取時只清自己的，絕不動到別的網站（例如表格查詢）的快取。
const PREFIX = "docscan:" + new URL(self.registration.scope).pathname + ":";
const CACHE = PREFIX + "v1";
const LEGACY = ["scan-v1"];   // 本站早期測試版用過的名稱
// 安裝時先存小檔；10 MB 的套件由頁面開啟後再補齊（見最下面的 message），避免下載中斷造成安裝失敗
const SHELL = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const ALL = ["./", "scan.html", "manifest.webmanifest", "icon-192.png", "icon-512.png",
             "lib/pdf-lib.min.js", "lib/jscanify.js", "lib/opencv.js"];
const isLib = url => /\/lib\/[^/]+$/.test(url.pathname);
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith(PREFIX) && k !== CACHE) || LEGACY.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // 套件檔（lib/）內容固定且很大：手機裡有就直接用，沒有才上網抓。日後更換套件時要換檔名。
  if (isLib(url)) {
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    })));
    return;
  }
  // 其他：先抓網路上最新的（每次都向伺服器確認有沒有新版）；沒網路時才用手機裡存的
  e.respondWith(fetch(new Request(e.request, { cache: "no-cache" })).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.open(CACHE).then(c => c.match(e.request))));
});
// 頁面開啟時會送來這個訊息：把所有程式檔補齊到手機裡，完成後回報，頁面就會顯示「已可離線使用」
self.addEventListener("message", e => {
  if (!e.data || e.data.type !== "cache-scan") return;
  e.waitUntil(caches.open(CACHE).then(async c => {
    let ok = true;
    for (const u of ALL) {
      try {
        if (isLib(new URL(u, location.href)) && await c.match(u)) continue;
        const r = await fetch(u, { cache: "no-cache" });
        if (r.ok) await c.put(u, r); else ok = false;
      } catch (err) { if (!(await c.match(u))) ok = false; }
    }
    if (e.source) e.source.postMessage({ type: "scan-cached", ok });
  }));
});
