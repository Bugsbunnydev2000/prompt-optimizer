/**
 * PromptBooster Background Service Worker v2.1
 * Fixes: tab resolution before popup closes, content script injection fallback, saved API_BASE
 */

const DEFAULT_API = "http://127.0.0.1:8765";

async function getApiBase() {
  const data = await chrome.storage.local.get("backendUrl");
  return data.backendUrl || DEFAULT_API;
}

// Ensure content script is running on the tab (inject if missing)
async function ensureContentScript(tabId) {
  try {
    // Try a ping first
    await chrome.tabs.sendMessage(tabId, { action: "ping" });
    return true;
  } catch {
    // Not injected yet — inject programmatically
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["src/content.js"]
      });
      // Give it a moment to initialise
      await new Promise(r => setTimeout(r, 150));
      return true;
    } catch (e) {
      // Page is truly restricted (chrome://, Web Store, etc.)
      return false;
    }
  }
}

async function processAndShow(tabId, mode) {
  const API_BASE = await getApiBase();

  const ok = await ensureContentScript(tabId);
  if (!ok) {
    // Can't inject — silently ignore (restricted page)
    console.warn("PromptBooster: cannot inject into tab", tabId);
    return;
  }

  try {
    // 1. Get prompt from page
    const res = await chrome.tabs.sendMessage(tabId, { action: "getPrompt" });
    if (!res?.found || !res.text.trim()) {
      chrome.tabs.sendMessage(tabId, {
        action: "toast",
        text: "⚠️ No prompt detected. Click inside the prompt textarea and try again.",
        type: "warn"
      });
      return;
    }

    chrome.tabs.sendMessage(tabId, {
      action: "toast",
      text: `⚡ Boosting prompt (${mode})…`,
      type: "info"
    });

    // 2. Load saved rules if needed
    let rules = "";
    if (mode === "rules") {
      const stored = await chrome.storage.local.get("savedRules");
      rules = stored.savedRules || "";
      if (!rules) {
        chrome.tabs.sendMessage(tabId, {
          action: "toast",
          text: "⚠️ No rules saved. Open PromptBooster → Settings (gear icon).",
          type: "warn"
        });
        return;
      }
    }

    // 3. Call backend
    const apiRes = await fetch(`${API_BASE}/process`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: res.text, mode, rules }),
      signal: AbortSignal.timeout(60000)
    });

    if (!apiRes.ok) {
      const err = await apiRes.json().catch(() => ({}));
      chrome.tabs.sendMessage(tabId, {
        action: "toast",
        text: `❌ ${err.detail || "Server error"}`,
        type: "error"
      });
      return;
    }

    const data = await apiRes.json();

    // 4. Show overlay on the page
    chrome.tabs.sendMessage(tabId, { action: "showOverlay", text: data.result });

    // Clear any stale storage
    chrome.storage.local.remove(["lastResult", "lastOriginal", "lastMode", "lastStats", "timestamp"]);

  } catch (e) {
    const msg = e.name === "TimeoutError"
      ? "⏱ Ollama timed out. Try a shorter prompt."
      : "❌ Backend offline. Run: python server.py";
    chrome.tabs.sendMessage(tabId, { action: "toast", text: msg, type: "error" });
  }
}

// ── Keyboard shortcuts ──
chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  if (command === "boost-improve") await processAndShow(tab.id, "improve");
  else if (command === "boost-reduce") await processAndShow(tab.id, "reduce");
  else if (command === "boost-rules") await processAndShow(tab.id, "rules");
});

// ── Messages from popup ──
// The popup sends the tabId BEFORE it closes, so we don't rely on querying active tab
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "processFromPopup") {
    // tabId is passed explicitly from popup so it's resolved while popup is still open
    processAndShow(msg.tabId, msg.mode);
    sendResponse({ ok: true });
  }
  return true;
});
