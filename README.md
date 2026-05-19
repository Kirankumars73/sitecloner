# 🤖 SiteCloner — Free Edition
### 3-Agent AI Website Cloning System · No Paid APIs Required

Clone any website using three AI agents powered by **Ollama** (local, free) or **Groq** (free cloud).

```
URL → [Agent 1: Analyst] → [Agent 2: Builder] → [Agent 3: QA Inspector] → HTML Clone
         Playwright            Ollama/Groq            Ollama/Groq
         (free, local)         (free AI)              (free AI)
```

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm run setup
# This runs: npm install && npx playwright install chromium
```

### 2. Choose Your Free AI Provider

#### Option A: Ollama (100% local, offline, unlimited)
```bash
# Install Ollama from https://ollama.com
ollama pull llama3       # ~4GB download, one time
ollama serve             # Start the local AI server
```
No account needed. Runs on your machine. Unlimited requests.

#### Option B: Groq (free cloud, fast, no credit card)
```bash
# Sign up free at https://console.groq.com
# Get your API key (looks like: gsk_xxxxxxxxxxxx)
```

#### Option C: Google Gemini (free tier)
```bash
# Sign up free at https://aistudio.google.com
# Free: 15 req/min, 1500/day
```

### 3. Configure
```bash
cp .env.example .env
# Edit .env and set AI_PROVIDER + your keys
```

### 4. Run
```bash
npm start
# Open http://localhost:3000
```

---

## ⚙️ Configuration (.env)

```env
# Pick ONE provider:
AI_PROVIDER=ollama          # or: groq | gemini | none

# Ollama settings (if using ollama):
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=llama3         # or: mistral, llama3:70b, codellama

# Groq settings (if using groq):
GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxx
GROQ_MODEL=llama3-8b-8192   # or: llama3-70b-8192, mixtral-8x7b-32768

# Gemini settings (if using gemini):
GEMINI_API_KEY=AIzaSy_xxxxxxxxxxxxxxxxxxxx

PORT=3000
```

---

## 🤖 Agent Details

### Agent 1 — The Analyst
- Uses **Playwright** (free, headless Chrome) to fetch any site including React/Next.js SPAs
- Extracts colors, fonts, layout, sections, nav links, content
- Extracts computed CSS styles from the live rendered page
- Uses Ollama/Groq to build a detailed site blueprint
- Falls back to structural analysis if AI is unavailable

### Agent 2 — The Builder  
- Takes the blueprint from Agent 1
- Uses Ollama/Groq to generate a complete single-file HTML clone
- Embedded CSS + JS, no external dependencies except Google Fonts + FontAwesome
- Automatically falls back between providers

### Agent 3 — QA Inspector
- 15+ structural checks (no AI needed)
- AI-powered content & visual checks via Ollama/Groq
- Reports missing tools/config with exact setup instructions
- Scores 0–100 with grade (A/B/C/D)

---

## 💡 Tips

| Site Type | Best Setup |
|-----------|-----------|
| Static HTML sites | Any AI provider works |
| React/Next.js/Vue SPAs | Playwright handles automatically |
| Cloudflare-protected | Playwright + good headers (built in) |
| Fast turnaround | Use Groq (fastest free cloud model) |
| Privacy/offline | Use Ollama (runs locally) |
| Best quality | Use Groq with `llama3-70b-8192` |

### Recommended Ollama Models
- `llama3` — Good balance of speed and quality (default)
- `mistral` — Lightweight, fast
- `llama3:70b` — Best quality (needs ~40GB RAM)
- `codellama` — Good for technical/code-heavy sites

### Free Groq Models
- `llama3-8b-8192` — Fast, good quality (default)
- `llama3-70b-8192` — Better quality, still free
- `mixtral-8x7b-32768` — Very long context window

---

## 📁 Project Structure

```
sitecloner/
├── server.js              # Express server + SSE orchestration
├── agents/
│   ├── analyst.js         # Agent 1: Playwright fetch + parse + AI blueprint
│   ├── builder.js         # Agent 2: Ollama/Groq HTML generation
│   └── inspector.js       # Agent 3: QA checks + requirements report
├── public/
│   └── index.html         # Frontend UI
├── .env.example           # Config template
├── package.json
└── README.md
```

---

## 🔌 API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/clone?url=...` | Start clone (SSE stream) |
| `GET /api/download/:jobId` | Download generated HTML |
| `GET /api/preview/:jobId` | Preview clone in browser |
| `GET /api/health` | Check server + AI status |

---

## 🛠 Troubleshooting

**Ollama is offline:**
```bash
ollama serve   # Start it
ollama list    # Check what models are pulled
ollama pull llama3  # Pull the model if not present
```

**Playwright fails:**
```bash
npx playwright install chromium   # Install the browser
```

**Groq rate limit:**
Switch to `llama3-8b-8192` (fastest) or add a small delay between requests.

**Clone quality is low:**
- Try Groq with `llama3-70b-8192` for better results
- If site is a SPA and Playwright isn't installed, install it
- Some sites with heavy animations need manual tweaking
