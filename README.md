# CodePulse — Local-First Code & Security Auditor

**Live / Deployed Link:** [https://your-deployed-link.vercel.app](https://your-deployed-link.vercel.app)  
*(Note: Because CodePulse scans local folders directly on your machine, run it locally via CLI for full filesystem access.)*

---

## What I Built
**CodePulse** is a lightweight, local-first code auditor, secret scanner, and AI refactoring advisor. It runs as a local Node.js web dashboard and global CLI tool (`codepulse .`) that inspects any project folder in seconds—no Git repository, zip upload, or cloud CI setup required.

## The Problem
Developers—especially students, solo builders, and hackathon teams—frequently run into three issues before pushing code to GitHub:
1. **Accidental Secret Leaks:** Hardcoded API keys (Firebase, Gemini, OpenAI, Stripe, MongoDB URIs) or missing `.gitignore` rules expose sensitive credentials.
2. **Scattered Tooling:** Checking for secrets, linting bugs, and getting refactoring advice normally requires 3–4 separate enterprise tools.
3. **Privacy Concerns:** Uploading private or sensitive source code to third-party cloud scanners just to check if it is safe defeats the purpose of security.

## The Solution
CodePulse combines all of these checks into a single, zero-setup local workflow:
- **Secret & `.env` Guard:** Scans project folders for exposed API keys and checks `.gitignore` hygiene.
- **1-Click `.env` Auto-Fix:** Automatically moves hardcoded secrets into `.env`, adds `.env` to `.gitignore`, and rewrites the source code using the right syntax (`import.meta.env.VITE_*` for Vite, `process.env.*` for Node, `os.getenv()` for Python).
- **Real Bug Detection:** Integrates **ESLint** alongside custom static rules to catch syntax errors, unused variables, and insecure patterns.
- **AI "Best Way to Code" Advisor:** Reviews individual files and suggests cleaner, safer alternatives using either **Gemini (Cloud)** or **Ollama (100% Offline)**.
- **1-Click Report Export:** Downloads the full security and code audit as a `.md` or `.html` report.

---

## Tech Stack
- **Backend & CLI:** Node.js, Express, ESLint Node API
- **Frontend:** HTML, CSS, Vanilla JavaScript
- **AI Layer:** Google Gemini API (`@google/genai`) + Local Ollama (`qwen2.5-coder:3b`)

---

## Quick Start

1. **Clone the repository**
   ```bash
   git clone [https://github.com/your-username/CodePulse.git](https://github.com/your-username/CodePulse.git)
   cd CodePulse
   npm install
---

## Using Ollama (100% Offline AI Mode)

Because Ollama runs locally on your machine at `http://localhost:11434`, offline AI mode is available **only when running CodePulse locally** (it is automatically hidden on the deployed Render web app).

### 1. Install Ollama & Pull the Coding Model
1. Download and install [Ollama](https://ollama.com/).
2. Pull the lightweight coding model used by CodePulse:
   ```bash
   ollama pull qwen2.5-coder:3b
