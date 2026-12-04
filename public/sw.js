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
/* Push notifications. The payload is JSON: { title, body, url, tag, quiet, actions, room, badge }. */

/** Chat messages each get their own notification (up to this many a chat), so the count goes up. */
const STACK = 20;

/**
 * The number on the app icon: everything waiting for this person. The server works it out and
 * sends it with each notification (and the open app sets it as things are seen). Without one, it
 * falls back to counting the notifications in the tray. iPhone (from the home screen) and
 * computers show it; on Android the launcher counts the notifications itself.
 */
async function setBadge(n) {
  try {
    if (!self.navigator.setAppBadge) return;
    if (typeof n !== "number") n = (await self.registration.getNotifications()).length;
    if (n > 0) await self.navigator.setAppBadge(n);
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
  const actions = Array.isArray(data.actions) ? data.actions.slice(0, 2) : [];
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
        actions: actions.map((a) => ({ action: a.id, title: a.title })),
        data: { url: data.url || "/room", group, room: data.room || null },
      });
      await setBadge(data.badge);
    })(),
  );
});

/**
 * The app says what's been seen: a chat that's open (its group), or the page you're on (any
 * notification that pointed there). Those go from the tray. It sends the new number too.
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
      if (typeof msg.badge === "number") await setBadge(msg.badge);
    })(),
  );
});

/*
 * Tapping a notification, or one of its buttons:
 * - "heart": sends a heart back to that room, right from the tray, without opening Amah;
 * - "later": just closes it;
 * - anything else: opens its page, reusing an open Amah window if there is one.
 * Swiping one away leaves the number alone: whatever it was about is still waiting.
 */
self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  n.close();
  const d = n.data || {};
  if (event.action === "later") return;
  if (event.action === "heart" && d.room) {
    event.waitUntil(
      fetch("/api/push/act", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ act: "heart", room: d.room }) })
        .then((res) => (res.ok ? self.registration.showNotification("Heart sent", { body: "They'll feel it.", tag: "heart-sent", icon: "/icons/192", badge: "/icons/192", silent: true, data: { url: "/room/" + d.room, group: "heart-sent" } }) : null))
        .catch(() => null),
    );
    return;
  }
  const target = new URL(d.url || "/room", self.location.origin).href;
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
