"use client";

/**
 * Tell the service worker what's been seen, so those notifications leave the tray and the number
 * on the app icon goes down. `group` is a notification group (a chat: `chat-<room>`); with neither,
 * it just recounts.
 */
export function markSeen(what: { path?: string; group?: string } = {}) {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "seen", ...what });
  } catch {
    // No service worker here: nothing to clear.
  }
}
