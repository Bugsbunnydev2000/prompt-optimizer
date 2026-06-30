/**
 * PromptBooster Popup v2.1
 */

let API_BASE = "http://127.0.0.1:8765";
let detectedPrompt = "";
let isProcessing = false;
let activeTabId = null;

// DOM
const statusDot       = document.getElementById("statusDot");
const detectionDot    = document.getElementById("detectionDot");
const detectionLabel  = document.getElementById("detectionLabel");
const wordCount       = document.getElementById("wordCount");
const promptPreview   = document.getElementById("promptPreview");
const btnImprove      = document.getElementById("btnImprove");
const btnReduce       = document.getElementById("btnReduce");
const btnRules        = document.getElementById("btnRules");
const rulesSub        = document.getElementById("rulesSub");
const feedbackBar     = document.getElementById("feedbackBar");
const feedbackSpinner = document.getElementById("feedbackSpinner");
const feedbackText    = document.getElementById("feedbackText");
const settingsBtn     = document.getElementById("settingsBtn");
const backBtn         = document.getElementById("backBtn");
const viewMain        = document.getElementById("viewMain");
const viewSettings    = document.getElementById("viewSettings");
const rulesTextarea   = document.getElementById("rulesTextarea");
const backendUrlInput = document.getElementById("backendUrl");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const saveConfirm     = document.getElementById("saveConfirm");

// ── Init ──
document.addEventListener("DOMContentLoaded", async () => {
  // Clear any stale results from previous sessions
  await chrome.storage.local.remove(["lastResult", "lastOriginal", "lastMode", "lastStats", "timestamp"]);
  await loadSettings();
  checkHealth();
  detectPrompt();
});

// ── Load saved settings ──
async function loadSettings() {
  const data = await chrome.storage.local.get(["savedRules", "backendUrl"]);
  if (data.savedRules) {
    rulesTextarea.value = data.savedRules;
    rulesSub.textContent = `${data.savedRules.trim().split("\n").filter(Boolean).length} rule(s) saved`;
    rulesSub.style.color = "#a5b4fc";
  }
  if (data.backendUrl) {
    API_BASE = data.backendUrl;
    backendUrlInput.value = data.backendUrl;
  }
}

// ── Settings view ──
settingsBtn.addEventListener("click", () => {
  viewMain.style.display = "none";
  viewSettings.style.display = "block";
});

backBtn.addEventListener("click", () => {
  viewSettings.style.display = "none";
  viewMain.style.display = "block";
});

saveSettingsBtn.addEventListener("click", async () => {
  const rules = rulesTextarea.value.trim();
  const url = backendUrlInput.value.trim() || "http://127.0.0.1:8765";
  API_BASE = url;
  await chrome.storage.local.set({ savedRules: rules, backendUrl: url });

  if (rules) {
    rulesSub.textContent = `${rules.split("\n").filter(Boolean).length} rule(s) saved`;
    rulesSub.style.color = "#a5b4fc";
  } else {
    rulesSub.textContent = "Configure in settings";
    rulesSub.style.color = "";
  }

  saveConfirm.style.display = "block";
  setTimeout(() => { saveConfirm.style.display = "none"; }, 2000);
});

// ── Health check ──
async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    if (data.status === "ok" && data.model_available) {
      setStatus("ok", "Ready");
      setModelBadge(data.model || "qwen2.5-coder:7b", true);
    } else if (data.ollama === "connected") {
      setStatus("warn", "Model missing. Run: ollama pull qwen2.5-coder:7b");
      setModelBadge(data.model || "qwen2.5-coder:7b", false);
    } else {
      setStatus("error", "Backend offline");
      setModelBadge("qwen2.5-coder:7b", false);
    }
  } catch {
    setStatus("error", "Backend offline — run: python server.py");
    setModelBadge("qwen2.5-coder:7b", false);
  }
}

function setStatus(type, msg) {
  statusDot.className = `status-dot ${type}`;
  statusDot.title = msg;
}

function setModelBadge(modelName, ready) {
  const badge = document.getElementById("modelBadge");
  if (!badge) return;
  badge.textContent = `⚡ ${modelName}`;
  badge.style.color = ready ? "#a5b4fc" : "var(--text-muted)";
}

// ── Detect prompt on active page ──
async function detectPrompt() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) { setNoneDetected(); return; }

    activeTabId = tab.id; // Store tab ID now, while popup is open

    // Try to inject content script first (handles pages opened before extension was loaded)
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["src/content.js"] });
      await new Promise(r => setTimeout(r, 100));
    } catch {
      // Already injected or restricted page — that's fine
    }

    const res = await chrome.tabs.sendMessage(tab.id, { action: "getPrompt" });

    if (res?.found && res.text.trim()) {
      detectedPrompt = res.text.trim();
      promptPreview.textContent = detectedPrompt;
      detectionDot.classList.add("found");
      detectionLabel.textContent = "Prompt detected";
      detectionLabel.style.color = "#6ee7b7";
      const words = detectedPrompt.split(/\s+/).filter(Boolean).length;
      wordCount.textContent = `${words} word${words !== 1 ? "s" : ""}`;
      setButtonsEnabled(true);
    } else {
      setNoneDetected();
    }
  } catch {
    setNoneDetected();
  }
}

function setNoneDetected() {
  detectedPrompt = "";
  promptPreview.innerHTML = `<span class="preview-placeholder">No prompt detected on this page.<br>Click inside the prompt textarea, then reopen.</span>`;
  detectionDot.classList.remove("found");
  detectionLabel.textContent = "No prompt found";
  detectionLabel.style.color = "";
  wordCount.textContent = "";
  setButtonsEnabled(false);
}

function setButtonsEnabled(on) {
  [btnImprove, btnReduce, btnRules].forEach(b => b.disabled = !on);
}

// ── Action Buttons ──
[btnImprove, btnReduce, btnRules].forEach(btn => {
  btn.addEventListener("click", () => triggerMode(btn.dataset.mode));
});

async function triggerMode(mode) {
  if (isProcessing || !detectedPrompt || !activeTabId) return;

  if (mode === "rules") {
    const stored = await chrome.storage.local.get("savedRules");
    if (!stored.savedRules?.trim()) {
      showFeedback("⚙️ No rules saved. Open Settings (gear icon) and add your rules first.", true);
      return;
    }
  }

  isProcessing = true;
  setButtonsEnabled(false);
  showFeedback(`Processing with Ollama…`);

  // Pass tabId explicitly — resolved above while popup was still open
  chrome.runtime.sendMessage({ action: "processFromPopup", mode, tabId: activeTabId });

  // Close popup so the page overlay can be seen
  setTimeout(() => window.close(), 600);
}

// ── Feedback bar ──
function showFeedback(msg, isError = false) {
  feedbackBar.style.display = "flex";
  feedbackBar.className = `feedback-bar${isError ? " error" : ""}`;
  feedbackSpinner.style.display = isError ? "none" : "block";
  feedbackText.textContent = msg;
  if (isError) {
    setTimeout(() => {
      feedbackBar.style.display = "none";
      isProcessing = false;
      setButtonsEnabled(!!detectedPrompt);
    }, 4000);
  }
}
