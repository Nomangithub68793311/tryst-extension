// background.js — service worker
// Orchestrates cookie clear/set and navigation, and stages the storage payload
// that content.js will write into the page before the page's own scripts run.

const PENDING_KEY = "pendingInjection";

function cookieUrl(cookie) {
  const host = cookie.domain.replace(/^\./, "");
  const scheme = cookie.secure ? "https" : "http";
  let path = cookie.path || "/";
  if (!path.startsWith("/")) path = "/" + path;
  return `${scheme}://${host}${path}`;
}

async function clearCookiesForDomains(domains) {
  for (const domain of domains) {
    const cleanDomain = domain.replace(/^\./, "");
    try {
      const existing = await chrome.cookies.getAll({ domain: cleanDomain });
      await Promise.all(
        existing.map((c) =>
          chrome.cookies
            .remove({
              url:
                (c.secure ? "https" : "http") +
                "://" +
                c.domain.replace(/^\./, "") +
                (c.path || "/"),
              name: c.name,
            })
            .catch(() => {})
        )
      );
    } catch (e) {
      // Ignore per-domain errors (e.g. domain not present yet).
    }
  }
}

async function setCookies(cookies) {
  const results = [];
  for (const cookie of cookies) {
    const details = {
      url: cookieUrl(cookie),
      name: cookie.name,
      value: cookie.value,
      path: cookie.path || "/",
      secure: !!cookie.secure,
      httpOnly: !!cookie.httpOnly,
      sameSite: cookie.sameSite || "unspecified",
    };
    // A leading-dot domain creates a domain-wide cookie (matches .tryst.link).
    if (cookie.domain.startsWith(".")) {
      details.domain = cookie.domain;
    }
    if (typeof cookie.expires === "number" && cookie.expires > 0) {
      details.expirationDate = cookie.expires;
    }
    try {
      const set = await chrome.cookies.set(details);
      results.push({ name: cookie.name, ok: !!set });
    } catch (e) {
      results.push({
        name: cookie.name,
        ok: false,
        error: String((e && e.message) || e),
      });
    }
  }
  return results;
}

async function findTabForOrigin(origin) {
  const tabs = await chrome.tabs.query({});
  return tabs.find((t) => t.url && t.url.startsWith(origin)) || null;
}

function serializeCookie(c) {
  const out = {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path || "/",
    secure: !!c.secure,
    httpOnly: !!c.httpOnly,
    sameSite: c.sameSite || "unspecified",
  };
  // Session cookies have `session: true` and no expirationDate.
  if (!c.session && typeof c.expirationDate === "number") {
    out.expires = c.expirationDate;
  }
  return out;
}

async function handleCapture() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || !tab.url || !/^https?:/i.test(tab.url)) {
    throw new Error("Open an http(s) page (e.g. app.tryst.link) to capture.");
  }
  const origin = new URL(tab.url).origin;

  // getAll({url}) returns every cookie sent to that URL, including httpOnly
  // and domain-wide cookies (e.g. .tryst.link) — exactly what we need.
  const cookies = await chrome.cookies.getAll({ url: tab.url });

  // Page storage must be read in page context via the content script.
  let localStorage = {};
  let sessionStorage = {};
  try {
    const res = await chrome.tabs.sendMessage(tab.id, {
      type: "capture-storage",
    });
    if (res && res.localStorage) localStorage = res.localStorage;
    if (res && res.sessionStorage) sessionStorage = res.sessionStorage;
  } catch (e) {
    // Content script unavailable (e.g. chrome:// or not yet injected) — keep empty.
  }

  const payload = {
    cookies: cookies.map(serializeCookie),
    origins: [
      {
        origin,
        localStorage: Object.keys(localStorage).map((name) => ({
          name,
          value: String(localStorage[name]),
        })),
        sessionStorage: Object.keys(sessionStorage).map((name) => ({
          name,
          value: String(sessionStorage[name]),
        })),
      },
    ],
  };

  return { payload };
}

async function handleRestore(payload) {
  const { origin, cookies, localStorage, sessionStorage } = payload;
  if (!origin) throw new Error("Missing target origin");

  // 1. Stage the storage payload BEFORE any navigation so content.js sees it.
  await chrome.storage.local.set({
    [PENDING_KEY]: {
      origin,
      localStorage: localStorage || {},
      sessionStorage: sessionStorage || {},
    },
  });

  // 2. Clear then set cookies.
  const domains = Array.from(
    new Set((cookies || []).map((c) => c.domain).filter(Boolean))
  );
  await clearCookiesForDomains(domains);
  const cookieResults = await setCookies(cookies || []);

  // 3. Open / reload a tab on the target origin.
  const existing = await findTabForOrigin(origin);
  if (existing && existing.id != null) {
    if (existing.url === origin || existing.url === origin + "/") {
      await chrome.tabs.reload(existing.id);
    } else {
      await chrome.tabs.update(existing.id, { active: true, url: origin });
    }
  } else {
    await chrome.tabs.create({ url: origin, active: true });
  }

  return { cookieResults };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || (message.type !== "restore" && message.type !== "capture")) {
    return;
  }
  const job =
    message.type === "capture" ? handleCapture() : handleRestore(message.payload);
  job
    .then((res) => sendResponse({ ok: true, ...res }))
    .catch((err) =>
      sendResponse({ ok: false, error: String((err && err.message) || err) })
    );
  return true; // keep the message channel open for the async response
});
