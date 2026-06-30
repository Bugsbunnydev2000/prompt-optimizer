**AI Prompt Optimizer for any LLM — Powered by Local Ollama**

PromptBooster is a Chrome extension that automatically detects prompts on major LLM websites (ChatGPT, Claude, Gemini, Perplexity, etc.) and helps you **improve**, **reduce**, or **transform** them using your local Ollama instance.

---

## ✨ Features

- Smart prompt detection across all major LLM platforms
- Three powerful modes:
  - **Improve** — Makes prompts clearer, more specific, and more effective
  - **Reduce** — Optimizes for fewer tokens while preserving meaning
  - **Apply Rules** — Applies your custom rules (tone, format, length, language, etc.)
- Beautiful inline overlay with **Accept / Dismiss** options directly on the page
- Keyboard shortcuts support
- Fully local & private — nothing leaves your machine
- Persistent settings (custom rules + backend URL)

  ## Prerequisites

- **Ollama** installed and running
- Python 3.9+
- Chrome / Edge / Chromium-based browser
- Recommended model: `qwen2.5-coder:7b`

---

## Installation

### 1. Install Ollama

Download and install Ollama from [https://ollama.com](https://ollama.com)

Then pull the recommended model:

```bash
ollama pull qwen2.5-coder:7b
```



##2. Setup Backend Server

```bash
pip install -r requirements.txt
```


```bash
python server.py
```

The server will run on http://127.0.0.1:8765

## 3. Load Chrome Extension

Open Chrome and go to chrome://extensions/

Enable Developer mode (top right)

Click "Load unpacked"

Select the folder containing manifest.json (the attachments folder or root of the extension)

-----

## How to Use : 
Make sure both Ollama and the Python server are running

Go to any LLM website (ChatGPT, Claude, etc.)

Click inside the prompt textarea

------

## Examples(Screenshot):

<img width="428" height="494" alt="Screenshot 2026-06-28 175703" src="https://github.com/user-attachments/assets/a2e8ad7e-bd3f-4e86-b402-490316b1e706" />

<img width="1920" height="1140" alt="Screenshot 2026-06-28 180348" src="https://github.com/user-attachments/assets/a9f44a43-c1f0-48b9-8bcd-80bd60d3b760" />

<img width="1920" height="1088" alt="Screenshot 2026-06-28 180044" src="https://github.com/user-attachments/assets/c2c67621-be26-4c27-b126-1e0f9e0d8fde" />
