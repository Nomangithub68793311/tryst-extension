// popup.js
const dataEl = document.getElementById("data");
const statusEl = document.getElementById("status");
const restoreBtn = document.getElementById("restore");
const loadBundledBtn = document.getElementById("loadBundled");
const loadCapturedBtn = document.getElementById("loadCaptured");
const captureBtn = document.getElementById("capture");
const clearBtn = document.getElementById("clear");

function setStatus(msg, ok) {
  statusEl.textContent = msg;
  statusEl.className =
    ok === true ? "ok" : ok === false ? "err" : "";
}

async function loadBundled() {
  try {
    const res = await fetch(chrome.runtime.getURL("data/session.json"));
    if (!res.ok) throw new Error("bundled file not found");
    dataEl.value = await res.text();
    setStatus("Loaded bundled session.", true);
  } catch (e) {
    setStatus("Failed to load bundled session: " + e.message, false);
  }
}

restoreBtn.addEventListener("click", async () => {
  const text = dataEl.value.trim();
  if (!text) {
    setStatus("Paste a session first, or click 'Load bundled'.", false);
    return;
  }

  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    setStatus("Invalid JSON: " + e.message, false);
    return;
  }

  let payload;
  try {
    payload = SessionNormalize.normalize(raw);
  } catch (e) {
    setStatus("Invalid session data: " + e.message, false);
    return;
  }

  restoreBtn.disabled = true;
  setStatus("Injecting session into " + payload.origin + " …");
  try {
    const res = await chrome.runtime.sendMessage({ type: "restore", payload });
    if (res && res.ok) {
      setStatus("Done. Opening " + payload.origin + " …", true);
    } else {
      setStatus("Failed: " + (res && res.error ? res.error : "unknown"), false);
    }
  } catch (e) {
    setStatus("Error: " + e.message, false);
  } finally {
    restoreBtn.disabled = false;
  }
});

async function loadCaptured() {
  try {
    const { capturedSession } = await chrome.storage.local.get("capturedSession");
    if (capturedSession && typeof capturedSession === "string") {
      dataEl.value = capturedSession;
      setStatus("Loaded captured session.", true);
    } else {
      setStatus("No captured session saved yet.", false);
    }
  } catch (e) {
    setStatus("Failed to load captured session: " + e.message, false);
  }
}

captureBtn.addEventListener("click", async () => {
  captureBtn.disabled = true;
  setStatus("Capturing session from the active tab …");
  try {
    const res = await chrome.runtime.sendMessage({ type: "capture" });
    if (res && res.ok && res.payload) {
      const json = JSON.stringify(res.payload, null, 2);
      dataEl.value = json;
      await chrome.storage.local.set({ capturedSession: json });
      const origin = res.payload.origins && res.payload.origins[0]
        ? res.payload.origins[0].origin
        : "unknown origin";
      setStatus(
        "Captured " + origin + ". Click 'Inject & Login' to restore.",
        true
      );
    } else {
      setStatus(
        "Capture failed: " + (res && res.error ? res.error : "unknown"),
        false
      );
    }
  } catch (e) {
    setStatus("Error: " + e.message, false);
  } finally {
    captureBtn.disabled = false;
  }
});

loadBundledBtn.addEventListener("click", loadBundled);
loadCapturedBtn.addEventListener("click", loadCaptured);
clearBtn.addEventListener("click", () => {
  dataEl.value = "";
  setStatus("");
});

// Pre-load the bundled session when the popup opens.
loadBundled();
