"""
PromptBooster Backend - FastAPI server that communicates with Ollama
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import httpx
import json
import re

app = FastAPI(title="PromptBooster API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

OLLAMA_URL = "http://localhost:11434/api/generate"
MODEL = "qwen2.5-coder:7b"


class PromptRequest(BaseModel):
    prompt: str
    mode: str  # "improve", "reduce", "rules"
    rules: str = ""  # Only used in "rules" mode


SYSTEM_PROMPTS = {
    "improve": """You are an expert prompt engineer. Your job is to improve and strengthen the user's prompt to get better results from any LLM.

Rules:
- Make the prompt clearer, more specific, and more actionable
- Add relevant context if missing
- Structure it for best LLM comprehension
- Keep the original intent and meaning
- Return ONLY the improved prompt, no explanations, no preamble, no quotes around it""",

    "reduce": """You are an expert at optimizing prompts for token efficiency.

Rules:
- Reduce token count while preserving full meaning and intent
- Remove redundancy, filler words, and unnecessary verbosity
- Use concise phrasing without losing specificity
- Do NOT change the core request or remove important context
- Return ONLY the optimized prompt, no explanations, no preamble, no quotes around it""",

    "rules": """You are an expert prompt engineer. Apply the user's specified rules to transform the given prompt.

Rules:
- Follow the user's instructions precisely
- Maintain the original intent unless the rules say otherwise
- Return ONLY the transformed prompt, no explanations, no preamble, no quotes around it"""
}


async def call_ollama(system: str, user_prompt: str) -> str:
    full_prompt = f"SYSTEM: {system}\n\nUSER PROMPT TO PROCESS:\n{user_prompt}"

    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            OLLAMA_URL,
            json={
                "model": MODEL,
                "prompt": full_prompt,
                "stream": False,
                "options": {
                    "temperature": 0.3,
                    "top_p": 0.9,
                    "num_predict": 1024,
                }
            }
        )
        response.raise_for_status()
        data = response.json()
        return data.get("response", "").strip()


@app.get("/health")
async def health():
    """Check if backend and Ollama are reachable"""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.get("http://localhost:11434/api/tags")
            models = r.json().get("models", [])
            model_names = [m["name"] for m in models]
            has_model = any(MODEL.split(":")[0] in m for m in model_names)
            return {
                "status": "ok",
                "ollama": "connected",
                "model_available": has_model,
                "model": MODEL,
                "available_models": model_names
            }
    except Exception as e:
        return {"status": "degraded", "ollama": "unreachable", "error": str(e)}


@app.post("/process")
async def process_prompt(req: PromptRequest):
    """Main endpoint to process prompts"""
    if not req.prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be empty")

    if req.mode not in ["improve", "reduce", "rules"]:
        raise HTTPException(status_code=400, detail="Invalid mode")

    system = SYSTEM_PROMPTS[req.mode]

    if req.mode == "rules" and req.rules.strip():
        system += f"\n\nUSER'S RULES TO APPLY:\n{req.rules}"
    elif req.mode == "rules" and not req.rules.strip():
        raise HTTPException(status_code=400, detail="Rules cannot be empty in rules mode")

    try:
        result = await call_ollama(system, req.prompt)

        # Clean up any accidental wrapping the model might add
        result = result.strip().strip('"').strip("'").strip()
        if result.lower().startswith("improved prompt:"):
            result = result[len("improved prompt:"):].strip()
        if result.lower().startswith("optimized prompt:"):
            result = result[len("optimized prompt:"):].strip()

        original_tokens = len(req.prompt.split())
        new_tokens = len(result.split())

        return {
            "original": req.prompt,
            "result": result,
            "mode": req.mode,
            "stats": {
                "original_words": original_tokens,
                "result_words": new_tokens,
                "delta": new_tokens - original_tokens,
                "reduction_pct": round((1 - new_tokens / max(original_tokens, 1)) * 100, 1) if req.mode == "reduce" else None
            }
        }
    except httpx.ConnectError:
        raise HTTPException(status_code=503, detail="Cannot connect to Ollama. Make sure it is running on port 11434.")
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Ollama took too long to respond. Try a shorter prompt.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="info")
