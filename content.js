// content.js — runs at document_start on every page.
// If a staged session matches this origin, write localStorage/sessionStorage
// before the page's own scripts run, then reload once so the app picks it up.

const PENDING_KEY = "pendingInjection";
const DONE_MARKER = "__session_restorer_done";

(async () => {
  // Guard against reload loops (sessionStorage survives a same-tab reload).
  let alreadyDone = false;
  try {
    alreadyDone = sessionStorage.getItem(DONE_MARKER) === "1";
    if (alreadyDone) sessionStorage.removeItem(DONE_MARKER);
  } catch (e) {}
  if (alreadyDone) return;

  let pending;
  try {
    const data = await chrome.storage.local.get(PENDING_KEY);
    pending = data && data[PENDING_KEY];
  } catch (e) {
    return;
  }

  if (!pending) return;
  if (location.origin !== pending.origin) return;

  // Clear then write localStorage.
  try {
    localStorage.clear();
    for (const [key, value] of Object.entries(pending.localStorage || {})) {
      localStorage.setItem(key, String(value));
    }
  } catch (e) {}

  // Clear then write sessionStorage.
  try {
    sessionStorage.clear();
    for (const [key, value] of Object.entries(pending.sessionStorage || {})) {
      sessionStorage.setItem(key, String(value));
    }
    sessionStorage.setItem(DONE_MARKER, "1");
  } catch (e) {}

  // Consume the staged payload so the next load does not loop.
  try {
    await chrome.storage.local.remove(PENDING_KEY);
  } catch (e) {}

  // Reload so the app reads the restored session.
  try {
    location.reload();
  } catch (e) {}
})();

// Respond to capture requests from the popup by returning this page's storage.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "capture-storage") return;

  const out = { localStorage: {}, sessionStorage: {} };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      out.localStorage[key] = localStorage.getItem(key);
    }
  } catch (e) {}
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      out.sessionStorage[key] = sessionStorage.getItem(key);
    }
  } catch (e) {}

  sendResponse(out);
});
