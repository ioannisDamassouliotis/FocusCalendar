/* Focus Events — service worker
   Keeps a copy of the app so it opens offline.
   - HTML, CSS & JS modules: network first (always get the newest version when
     reachable, avoiding mismatched cached scripts), falling back to cache offline.
   - Fonts, icons, backgrounds & manifest: cache first for instant load.
   Bump VERSION whenever the shell file list changes. */
const VERSION = "focus-events-v4";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./fonts/AnakGedong-Regular.woff2",
  "./backgrounds/cafe.jpg",
  "./backgrounds/library.jpg",
  "./backgrounds/forest.jpg",
  "./backgrounds/rainy.jpg",
  "./css/tokens.css",
  "./css/base.css",
  "./css/bento.css",
  "./css/components.css",
  "./css/responsive.css",
  "./js/main.js",
  "./js/utils.js",
  "./js/state.js",
  "./js/storage/db.js",
  "./js/storage/sync.js",
  "./js/storage/backup.js",
  "./js/media/audio.js",
  "./js/media/steam.js",
  "./js/features/clock.js",
  "./js/features/favicon.js",
  "./js/features/dialog.js",
  "./js/features/pwa.js",
  "./js/features/settings.js",
  "./js/features/notifications.js",
  "./js/features/sessions.js",
  "./js/features/exams.js",
  "./js/features/calendar.js",
  "./js/features/progress.js",
  "./js/features/templates.js",
  "./js/features/stickers.js",
  "./js/features/timer.js",
  "./js/features/schedule.js",
  "./js/features/focusStage.js",
  "./js/features/eventModal.js"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== VERSION; })
            .map(function (k) { return caches.delete(k); })
      );
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then(function (res) {
        const copy = res.clone();
        if (res.ok) caches.open(VERSION).then(function (c) { c.put("./index.html", copy); });
        return res;
      }).catch(function () {
        return caches.match("./index.html").then(function (r) { return r || caches.match("./"); });
      })
    );
    return;
  }

  // Network-first for CSS & JS modules so updates always stay in sync with index.html
  if (url.pathname.endsWith(".js") || url.pathname.endsWith(".css")) {
    e.respondWith(
      fetch(req).then(function (res) {
        const copy = res.clone();
        if (res.ok) caches.open(VERSION).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req);
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    })
  );
});

// Clicking a notification brings the app window to the front
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (const c of list) { if ("focus" in c) return c.focus(); }
      return self.clients.openWindow("./");
    })
  );
});
