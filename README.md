# Session Restorer

A Manifest V3 Chrome extension that restores a saved browser session — cookies,
`localStorage`, and `sessionStorage` — into a target site so it logs in
automatically.

## How it works

1. Open the popup. It pre-loads the bundled export from `data/session.json`, or
   you can paste a fresh export into the textarea.
2. Click **Inject & Login**.
3. The extension clears existing cookies on the target domain(s), sets the saved
   cookies (including `httpOnly` ones like `_tryst_session`), then opens/reloads
   a tab on the target origin.
4. A `document_start` content script clears and writes the saved
   `localStorage`/`sessionStorage` before the page's own scripts run, then
   reloads once so the app reads the restored session.

## Capturing a fresh session

Sessions expire, so the bundled export eventually stops logging in. To refresh it:

1. Log in manually on the target site (e.g. `https://app.tryst.link`).
2. Open the popup and click **Capture session** — it reads the current tab's
   cookies (including `httpOnly` ones like `_tryst_session`) plus
   `localStorage`/`sessionStorage` and saves them.
3. Later, click **Inject & Login** (or **Load captured**) to restore the live
   session in one click.

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder.

## Permissions

- `cookies` — read/clear/set cookies on the target domains.
- `storage` — hand off the staged storage payload between the service worker and
  the content script.
- `tabs` — find/reload/open the target tab.
- `host_permissions: <all_urls>` — required for generic multi-site support.

## ⚠️ Security note

`data/session.json` contains **live authentication/session tokens**. Treat it as
a secret: do not commit it to version control or share it. Sessions also expire
(the `expires` fields are timestamps), so a stale export may no longer
auto-login.
