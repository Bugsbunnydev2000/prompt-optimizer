/**
 * PromptBooster Content Script v2
 * Auto-detects prompt textareas, injects inline overlay for Accept/Dismiss
 */

const SELECTORS = [
  "#prompt-textarea",                          // ChatGPT
  ".ProseMirror[contenteditable='true']",      // Claude
  "rich-textarea .ql-editor",                  // Gemini
  "textarea[placeholder*='Ask']",              // Perplexity
  "textarea[data-id='root']",                  // Mistral
  "[contenteditable='true'][role='textbox']",  // Generic contenteditable
  "textarea",                                  // Generic fallback
];

let overlay = null;
let lastInput = null;

// ── Find the active prompt input ──
function getPromptInput() {
  // Prefer the element that has focus
  const active = document.activeElement;
  if (active && isPromptEl(active)) return active;

  for (const sel of SELECTORS) {
    try {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) return el;
    } catch {}
  }
  return null;
}

function isPromptEl(el) {
  return (el.tagName === "TEXTAREA" || el.isContentEditable) && isVisible(el);
}

function isVisible(el) {
  const r = el.getBoundingClientRect();
  return r.width > 50 && r.height > 20;
}

function getPromptText(el) {
  if (!el) return "";
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el.value;
  return el.innerText || el.textContent || "";
}

function setPromptText(el, text) {
  if (!el) return false;
  el.focus();
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype, "value"
    )?.set || Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, "value"
    )?.set;
    setter ? setter.call(el, text) : (el.value = text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (el.isContentEditable) {
    el.focus();
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, text);
    if ((el.innerText || "").trim() !== text.trim()) {
      el.innerText = text;
      el.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }
  }
  return true;
}

// ── Inline Overlay ──
function removeOverlay() {
  if (overlay) { overlay.remove(); overlay = null; }
}

function showInlineOverlay(resultText, inputEl) {
  removeOverlay();
  lastInput = inputEl;

  overlay = document.createElement("div");
  overlay.id = "pb-overlay";

  // Position below the input
  const rect = inputEl.getBoundingClientRect();
  const scrollY = window.scrollY;
  const scrollX = window.scrollX;

  overlay.style.cssText = `
    position: absolute;
    top: ${rect.bottom + scrollY + 8}px;
    left: ${rect.left + scrollX}px;
    width: ${Math.min(rect.width, 640)}px;
    background: #16161d;
    border: 1px solid #6366f1;
    border-radius: 10px;
    box-shadow: 0 8px 32px rgba(99,102,241,0.25), 0 2px 8px rgba(0,0,0,0.4);
    z-index: 2147483647;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 13px;
    overflow: hidden;
    animation: pb-pop 0.2s ease;
  `;

  const style = document.createElement("style");
  style.textContent = `
    @keyframes pb-pop {
      from { opacity: 0; transform: translateY(-6px) scale(0.98); }
      to   { opacity: 1; transform: translateY(0) scale(1); }
    }
    #pb-overlay * { box-sizing: border-box; }
    #pb-overlay::-webkit-scrollbar { display: none; }
  `;
  document.head.appendChild(style);

  overlay.innerHTML = `
    <div style="padding:10px 12px 8px; border-bottom:1px solid #2a2a3a; display:flex; align-items:center; justify-content:space-between;">
      <div style="display:flex;align-items:center;gap:7px;">
        <div style="width:20px;height:20px;border-radius:5px;background:linear-gradient(135deg,#6366f1,#8b5cf6);display:flex;align-items:center;justify-content:center;">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M13 2L3 14H12L11 22L21 10H12L13 2Z" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
        <span style="color:#a5b4fc;font-weight:600;font-size:12px;letter-spacing:-0.2px;">PromptBooster</span>
      </div>
      <button id="pb-dismiss" style="background:none;border:none;cursor:pointer;color:#5a5a72;padding:2px;line-height:1;font-size:16px;" title="Dismiss">✕</button>
    </div>
    <div style="padding:10px 12px;max-height:160px;overflow-y:auto;">
      <p style="margin:0;color:#f1f1f5;line-height:1.6;white-space:pre-wrap;word-break:break-word;" id="pb-result-text"></p>
    </div>
    <div style="padding:8px 12px 10px;display:flex;gap:8px;border-top:1px solid #2a2a3a;">
      <button id="pb-accept" style="flex:1;padding:7px 12px;background:linear-gradient(135deg,#6366f1,#8b5cf6);border:none;border-radius:7px;color:white;font-weight:600;font-size:12.5px;cursor:pointer;font-family:inherit;transition:opacity 0.15s;">
        ✓ Accept
      </button>
      <button id="pb-reject" style="flex:1;padding:7px 12px;background:#1c1c26;border:1px solid #2a2a3a;border-radius:7px;color:#9191a8;font-weight:500;font-size:12.5px;cursor:pointer;font-family:inherit;transition:all 0.15s;">
        ✕ Dismiss
      </button>
    </div>
  `;

  document.body.appendChild(overlay);

  // Set text safely
  document.getElementById("pb-result-text").textContent = resultText;

  // Button events
  document.getElementById("pb-accept").addEventListener("click", () => {
    setPromptText(lastInput, resultText);
    showToast("✅ Prompt updated!", "success");
    removeOverlay();
  });
  document.getElementById("pb-reject").addEventListener("click", removeOverlay);
  document.getElementById("pb-dismiss").addEventListener("click", removeOverlay);

  // Hover effects
  const acceptBtn = document.getElementById("pb-accept");
  acceptBtn.addEventListener("mouseenter", () => acceptBtn.style.opacity = "0.88");
  acceptBtn.addEventListener("mouseleave", () => acceptBtn.style.opacity = "1");

  // Click outside to dismiss
  setTimeout(() => {
    document.addEventListener("click", outsideClickHandler);
  }, 100);
}

function outsideClickHandler(e) {
  if (overlay && !overlay.contains(e.target)) {
    removeOverlay();
    document.removeEventListener("click", outsideClickHandler);
  }
}

// ── Toast notification ──
function showToast(message, type = "info") {
  const existing = document.getElementById("pb-toast");
  if (existing) existing.remove();

  const colors = { info: "#6366f1", success: "#10b981", warn: "#f59e0b", error: "#ef4444" };
  const toast = document.createElement("div");
  toast.id = "pb-toast";
  toast.style.cssText = `
    position: fixed; top: 20px; right: 20px;
    background: ${colors[type]}; color: white;
    padding: 9px 15px; border-radius: 8px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 13px; font-weight: 500;
    z-index: 2147483647;
    box-shadow: 0 4px 15px rgba(0,0,0,0.25);
    animation: pb-slide 0.25s ease;
    pointer-events: none;
  `;
  const s = document.createElement("style");
  s.textContent = `@keyframes pb-slide { from { opacity:0; transform:translateX(16px); } to { opacity:1; transform:translateX(0); } }`;
  document.head.appendChild(s);
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// ── Message listener ──
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "ping") {
    sendResponse({ ok: true });
    return true;
  }

  if (msg.action === "getPrompt") {
    const el = getPromptInput();
    lastInput = el;
    sendResponse({ text: getPromptText(el), found: !!el });
  }

  if (msg.action === "showOverlay") {
    const el = lastInput || getPromptInput();
    if (!el) {
      showToast("⚠️ No prompt area found. Click the textarea first.", "warn");
      sendResponse({ ok: false });
      return;
    }
    showInlineOverlay(msg.text, el);
    sendResponse({ ok: true });
  }

  if (msg.action === "setPrompt") {
    const el = lastInput || getPromptInput();
    const ok = setPromptText(el, msg.text);
    sendResponse({ ok });
  }

  if (msg.action === "toast") {
    showToast(msg.text, msg.type || "info");
    sendResponse({ ok: true });
  }

  return true;
});

// Track focused inputs
document.addEventListener("focusin", (e) => {
  if (isPromptEl(e.target)) lastInput = e.target;
}, true);
