/* GSM service worker: makes the game installable and keeps the heavy images on the phone.

   Images (club logos, trophies, backdrops) are cached on first view and then refreshed in the
   background on every later view, so an asset that is replaced in the repo reaches every device
   on its next visit instead of being pinned to whatever it cached the first time. Pages and data
   always come from the network, so a new version of the game is never stuck behind an old cache.

   The cache name carries a version. Bumping it drops every previously cached image on activate,
   which is what clears a logo that was replaced before this worker was in place. */

const CACHE = "gsm-images-v2";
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

  event.respondWith(
    caches.open(CACHE).then((cache) => {
      const hit = cache.match(req);
      // always revalidate: the cached copy is served at once, the fresh one replaces it
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit.then((cached) => cached || fresh);
    })
  );
});
