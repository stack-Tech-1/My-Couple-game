/* Amah service worker.
 * - Navigations: network first; offline falls back to a friendly /offline page.
 * - /_next/static: cache first (content-hashed, immutable).
 * - Everything else (API, Supabase, realtime, auth): never cached. Private data must stay live.
 */
const VERSION = "amah-v2";
const OFFLINE = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll([OFFLINE, "/icon.svg"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
/* Push notifications. The payload is JSON: { title, body, url, tag }. */

/** Chat messages each get their own notification (up to this many a chat), so the count goes up. */
const STACK = 20;

/**
 * The number on the app icon: how many Amah notifications are waiting. iPhone (from the home
 * screen) and computers show it; on Android the launcher counts the notifications itself.
 */
async function updateBadge() {
  try {
    const n = (await self.registration.getNotifications()).length;
    if (!self.navigator.setAppBadge) return;
    if (n) await self.navigator.setAppBadge(n);
    else await self.navigator.clearAppBadge();
  } catch {
    // No badges here.
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Amah";
  const group = data.tag || "amah";
  const stack = group.startsWith("chat-");
  event.waitUntil(
    (async () => {
      if (stack) {
        // Keep the newest few; the oldest go.
        const same = (await self.registration.getNotifications()).filter((n) => n.data && n.data.group === group);
        for (const n of same.slice(0, Math.max(0, same.length - STACK + 1))) n.close();
      }
      await self.registration.showNotification(title, {
        body: data.body || "",
        // Messages stack, one each. Everything else replaces the last of its kind (one per game).
        tag: stack ? group + ":" + Date.now() : group,
        // Quiet updates (a game moving on) replace the notification without buzzing again.
        renotify: !stack && !!data.tag && !data.quiet,
        icon: "/icons/192",
        badge: "/icons/192",
        data: { url: data.url || "/room", group },
      });
      await updateBadge();
    })(),
  );
});

/**
 * The app says what's been seen: a chat that's open (its group), or the page you're on (any
 * notification that pointed there). Those go from the tray, and the number goes down.
 */
self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type !== "seen") return;
  event.waitUntil(
    (async () => {
      for (const n of await self.registration.getNotifications()) {
        const d = n.data || {};
        let path = "";
        try {
          const u = new URL(d.url || "", self.location.origin);
          path = u.pathname + u.search;
        } catch {
          path = "";
        }
        if ((msg.group && d.group === msg.group) || (msg.path && path === msg.path)) n.close();
      }
      await updateBadge();
    })(),
  );
});

self.addEventListener("notificationclose", (event) => {
  event.waitUntil(updateBadge());
});

/* Tapping a notification: reuse an open Amah window if there is one, else open a new one. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(updateBadge());
  const target = new URL(event.notification.data?.url || "/room", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) {
          return w.focus().then((f) => (f && "navigate" in f ? f.navigate(target) : f));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
