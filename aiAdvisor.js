import fs from "fs";
import { GoogleGenAI } from "@google/genai";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildPrompt(code) {
  return `
You are a senior software and security engineer. Analyze this code file and return ONLY valid JSON with this exact structure:
{
  "summary": "1-2 sentence overview of code quality",
  "bugs": ["list of potential bugs or edge cases"],
  "securityAdvice": ["specific steps to make data handling safer"],
  "betterApproach": {
    "explanation": "Why this alternative approach is cleaner, faster, or safer",
    "code": "Refactored version of the key parts of this code"
  }
}

Code:
\`\`\`
${code}
\`\`\`
`;
}

async function analyzeWithOllama(prompt, model = "qwen2.5-coder:3b") {
  let res;
  try {
    res = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json"
      })
    });
  } catch {
    throw new Error("Could not connect to Ollama at http://localhost:11434. Make sure Ollama is running.");
  }

  if (!res.ok) {
    throw new Error(`Ollama error (${res.status}): Make sure the model "${model}" is pulled.`);
  }

  const data = await res.json();
  return JSON.parse(data.response);
}
async function analyzeWithGemini(prompt, model = "gemini-3.5-flash-lite") {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in CodePulse's .env file.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const maxRetries = 3;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: model || "gemini-3.5-flash-lite",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });
      return JSON.parse(response.text);
    } catch (err) {
      const isTemporary = err?.status === 503 || err?.message?.includes("503");
      if (isTemporary && attempt < maxRetries) {
        await sleep(attempt * 2000);
        continue;
      }
      throw new Error(
        isTemporary ? "Gemini is currently busy (503). Switch to Offline Ollama or try again." : err.message
      );
    }
  }
}

export async function analyzeFileWithAI(fullPath, provider = "gemini", model = "gemini-3.5-flash-lite", codeOverride = null) {
  const code = (codeOverride !== null ? codeOverride : fs.readFileSync(fullPath, "utf-8")).slice(0, 12000);
  const prompt = buildPrompt(code);

  if (provider === "ollama") {
    return analyzeWithOllama(prompt, model || "qwen2.5-coder:3b");
  }
  return analyzeWithGemini(prompt, model);
}