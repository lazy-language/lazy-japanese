const BUILD = "20270101130601";
const PAGES = "pages-" + BUILD;     // меняется с каждой сборкой
const MEDIA = "media-v1";           // картинки, звук, видео: хранятся постоянно
const SHELL = ["index.html", "archive.html", "style.css", "site.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "mask-192.png", "mask-512.png", "media/0000.jpg", "media/0000.mp3", "hiragana.html", "katakana.html", "about.html"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(PAGES).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: "reload"})))));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== PAGES && k !== MEDIA) await caches.delete(k);
  await self.clients.claim();
})()));

// Картинки и звук карточек не меняются: сначала память телефона, сеть только если там нет.
async function fromMedia(url) {
  const c = await caches.open(MEDIA);
  let res = await c.match(url);
  if (!res) {
    res = await fetch(url);
    if (res.status === 200) await c.put(url, res.clone());
  }
  return res;
}

// Страницы, стили, скрипты: сразу из памяти, свежая версия подтягивается в фоне.
async function fromPages(url, e) {
  const c = await caches.open(PAGES);
  const hit = await c.match(url);
  const fresh = fetch(url, {cache: "no-cache"}).then(async r => {
    if (r.status === 200) await c.put(url, r.clone());
    return r;
  });
  if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
  return fresh;
}

// Плеер просит звук и видео кусками (Range): берём файл целиком и отрезаем нужный кусок.
async function respond(e) {
  let url = e.request.url.split("?")[0];
  if (url.endsWith("/")) url += "index.html";
  const res = /\/media\/.+\.(jpg|mp3|mp4)$/.test(url) ? await fromMedia(url) : await fromPages(url, e);
  const range = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get("range") || "");
  if (!range || res.status !== 200) return res;
  const data = await res.arrayBuffer();
  const from = +range[1];
  const to = range[2] ? Math.min(+range[2], data.byteLength - 1) : data.byteLength - 1;
  return new Response(data.slice(from, to + 1), {status: 206, headers: {
    "Content-Type": res.headers.get("Content-Type") || "audio/mpeg",
    "Content-Range": "bytes " + from + "-" + to + "/" + data.byteLength,
    "Content-Length": String(to - from + 1)}});
}

self.addEventListener("fetch", e => {
  if (e.request.method === "GET" && e.request.url.startsWith(self.registration.scope))
    e.respondWith(respond(e));
});
