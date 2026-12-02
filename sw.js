const CACHE_NAME = "nookab-cache-v20";
const STATIC_ASSETS = [
  "./",
  "./site.webmanifest",
  "./css/style.css",
  "./js/i18n.js",
  "./js/script.js",
  "./js/vendor/gsap.min.js",
  "./js/vendor/ScrollTrigger.min.js",
  "./js/vendor/lenis.min.js",
  "./images/app/dashboard.webp",
  "./images/GooglePlay_Badge.svg",
  "./media/promo-poster.webp",
  "./pages/terms",
  "./pages/privacy",
  "./fonts/Inter-latin.woff2",
  "./icons/favicon.ico",
  "./icons/icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE_NAME)
      // one missing file must not stop the worker from installing
      .then((cache) => Promise.all(STATIC_ASSETS.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Pages, scripts, styles and the manifest change with every deploy: fetch them fresh and
// use the cache only when offline, so visitors never get an old page (or an old video ID).
// Images, fonts and media rarely change: serve them from the cache for speed.
function isFresh(request) {
  if (request.mode === "navigate") return true;
  if (["document", "script", "style", "manifest"].includes(request.destination)) return true;
  return /\.(html|js|css|webmanifest|xml)$/.test(new URL(request.url).pathname);
}

function store(request, response) {
  // Cloudflare Pages redirects /index.html → / and /x.html → /x;
  // never cache those redirect results, or anything that is not a plain 200.
  if (!response || response.status !== 200 || response.redirected) return response;
  const clone = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
  return response;
}

function fromCache(request) {
  return caches.match(request).then((cached) =>
    // Browsers refuse a redirected response for a page navigation (blank page),
    // so hand back a clean copy if one was ever stored.
    cached && cached.redirected ? cleanCopy(cached) : cached,
  );
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (!e.request.url.startsWith("http")) return;
  // Let the browser stream video with range requests directly
  if (e.request.headers.has("range")) return;
  // Only handle this site's own files; third-party requests go straight to the network
  if (new URL(e.request.url).origin !== self.location.origin) return;

  if (isFresh(e.request)) {
    // network first, cache as offline fallback. cache: "no-cache" makes the browser check with
    // the server every time (a cheap 304 when nothing changed) instead of reusing its HTTP cache.
    // A navigation request cannot be re-initialised, so pages are fetched by URL.
    const fresh = e.request.mode === "navigate"
      ? fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" })
      : fetch(e.request, { cache: "no-cache" });
    e.respondWith(
      fresh
        .then((response) => store(e.request, response))
        .catch(() => fromCache(e.request).then((cached) => cached || Response.error())),
    );
    return;
  }

  // cache first for images, fonts and media
  e.respondWith(
    fromCache(e.request).then((cached) => cached || fetch(e.request).then((response) => store(e.request, response))),
  );
});

function cleanCopy(response) {
  return response.blob().then(
    (body) =>
      new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      }),
  );
}
