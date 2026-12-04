"use client";

/**
 * Tell the service worker what's been seen, so those notifications leave the tray and the number
 * on the app icon goes down. `group` is a notification group (a chat: `chat-<room>`); with neither,
 * it just passes on the new number for the app icon (`badge`).
 */
export function markSeen(what: { path?: string; group?: string; badge?: number } = {}) {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "seen", ...what });
  } catch {
    // No service worker here: nothing to clear.
  }
}
