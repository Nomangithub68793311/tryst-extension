// lib/normalize.js — converts a raw session export into the extension's
// internal schema. Exposed as a global for the popup.
(function (global) {
  const SAMESITE_MAP = {
    None: "no_restriction",
    Lax: "lax",
    Strict: "strict",
    no_restriction: "no_restriction",
    lax: "lax",
    strict: "strict",
    unspecified: "unspecified",
  };

  function toRecord(list) {
    const out = {};
    if (Array.isArray(list)) {
      for (const item of list) {
        if (item && typeof item.name === "string") {
          out[item.name] = item.value == null ? "" : String(item.value);
        }
      }
    }
    return out;
  }

  function normalize(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Invalid export: expected a JSON object");
    }

    const rawCookies = Array.isArray(raw.cookies) ? raw.cookies : [];
    const origins = Array.isArray(raw.origins) ? raw.origins : [];
    const firstOrigin = origins[0] || {};

    const cookies = rawCookies
      .filter((c) => c && typeof c.name === "string" && typeof c.domain === "string")
      .map((c) => ({
        name: c.name,
        value: c.value == null ? "" : String(c.value),
        domain: c.domain,
        path: typeof c.path === "string" && c.path ? c.path : "/",
        secure: !!c.secure,
        httpOnly: !!c.httpOnly,
        sameSite: SAMESITE_MAP[c.sameSite] || "unspecified",
        expires: typeof c.expires === "number" ? c.expires : undefined,
      }));

    // Determine the target origin.
    let origin = null;
    if (typeof firstOrigin.origin === "string" && firstOrigin.origin) {
      origin = firstOrigin.origin.replace(/\/+$/, "");
    }
    if (!origin && cookies.length) {
      origin = "https://" + cookies[0].domain.replace(/^\./, "");
    }
    if (!origin) throw new Error("Could not determine a target origin");

    // localStorage: prefer origins[0].localStorage (array or object),
    // then fall back to the flattened clientLocalStorage.
    let localStorage = {};
    if (firstOrigin.localStorage != null) {
      localStorage = Array.isArray(firstOrigin.localStorage)
        ? toRecord(firstOrigin.localStorage)
        : firstOrigin.localStorage;
    }
    if (
      !Object.keys(localStorage).length &&
      raw.clientLocalStorage &&
      typeof raw.clientLocalStorage === "object"
    ) {
      localStorage = raw.clientLocalStorage;
    }

    // sessionStorage: prefer origins[0].sessionStorage, else clientSessionStorage.
    let sessionStorage = {};
    if (firstOrigin.sessionStorage != null) {
      sessionStorage = Array.isArray(firstOrigin.sessionStorage)
        ? toRecord(firstOrigin.sessionStorage)
        : firstOrigin.sessionStorage;
    }
    if (
      !Object.keys(sessionStorage).length &&
      raw.clientSessionStorage &&
      typeof raw.clientSessionStorage === "object"
    ) {
      sessionStorage = raw.clientSessionStorage;
    }

    return { origin, cookies, localStorage, sessionStorage };
  }

  global.SessionNormalize = { normalize };
})(typeof window !== "undefined" ? window : self);
