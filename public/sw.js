/* GSM service worker: makes the game installable and keeps the heavy images on the phone.

   Images (club logos, trophies, backdrops) are cached on first view and then refreshed in the
   background on every later view, so an asset that is replaced in the repo reaches every device
   on its next visit instead of being pinned to whatever it cached the first time. Pages and data
   always come from the network, so a new version of the game is never stuck behind an old cache.

   The cache name carries a version. Bumping it drops every previously cached image on activate,
   which is what clears a logo that was replaced before this worker was in place. */

const CACHE = "gsm-images-v3";
const IMAGE_PATHS = ["/club-logos/", "/league-logos/", "/trophies/", "/studio/", "/icons/"];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!IMAGE_PATHS.some((p) => url.pathname.startsWith(p))) return;

  /* The network answers first, and the cache is only a fallback for being offline.

     Serving the cached copy first is what a player sees as "the crest never changed":
     a crest replaced in the repo was still the old picture on the phone until some
     later visit happened to revalidate it. Crests are small and the browser still
     revalidates them with their ETag, so asking the network costs a 304 and never a
     stale badge. */
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cache.match(req).then((cached) => cached || Response.error()))
    )
  );
});
