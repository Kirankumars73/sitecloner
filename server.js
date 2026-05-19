/**
 * SITE CLONER — Main Server (Free Edition)
 * Orchestrates Agent 1 (Analyst) → Agent 2 (Builder) → Agent 3 (QA Inspector)
 * Uses Ollama (local, free) or Groq (free cloud) — NO paid APIs required
 * Uses SSE for real-time progress streaming
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const AnalystAgent = require('./agents/analyst');
const BuilderAgent = require('./agents/builder');
const QAInspectorAgent = require('./agents/inspector');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

// ── AI Config — all free options ────────────────────────────────────────────
const AI_PROVIDER = process.env.AI_PROVIDER || 'ollama'; // 'ollama' | 'groq' | 'gemini' | 'none'
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3';
const GROQ_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama3-8b-8192';
const GEMINI_KEY = process.env.GEMINI_API_KEY;

const agentConfig = {
  ollamaUrl: OLLAMA_URL,
  ollamaModel: OLLAMA_MODEL,
  groqKey: GROQ_KEY,
  groqModel: GROQ_MODEL,
  geminiKey: GEMINI_KEY,
  aiProvider: AI_PROVIDER,
};

// In-memory store for completed clones
const jobStore = new Map();

// ── SSE clone endpoint ──────────────────────────────────────────────────────
app.get('/api/clone', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'url parameter required' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const jobId = Date.now().toString();
  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const sendProgress = (agent, stage, message) => {
    send('progress', { agent, stage, message, ts: Date.now() });
  };

  try {
    send('start', { jobId, url, message: 'Starting 3-agent pipeline (free edition)...' });

    // ── AGENT 1: ANALYST ────────────────────────────────────────────────────
    sendProgress(1, 'init', 'Agent 1 (Analyst) starting — using Playwright for JS rendering...');
    const analyst = new AnalystAgent(agentConfig);

    let analysis;
    try {
      analysis = await analyst.analyse(url, ({ stage, message }) => {
        sendProgress(1, stage, message);
      });
      sendProgress(1, 'done', `Analysis complete. Framework: ${analysis.parsed.framework}. Sections: ${analysis.parsed.sections.length}`);
    } catch(e) {
      sendProgress(1, 'error', 'Fetch failed: ' + e.message);
      send('requirements', { agent: 1, requirements: analyst.requirements });
      send('error', { agent: 1, message: e.message, requirements: analyst.requirements });
      res.end();
      return;
    }

    if (analysis.requirements.length > 0) {
      send('requirements', { agent: 1, requirements: analysis.requirements });
    }
    send('agent1_done', { blueprint: analysis.blueprint, fetchMethod: analysis.fetchMethod });

    // ── AGENT 2: BUILDER ────────────────────────────────────────────────────
    sendProgress(2, 'init', `Agent 2 (Builder) starting — using ${AI_PROVIDER}...`);
    const builder = new BuilderAgent(agentConfig);

    let buildResult;
    try {
      buildResult = await builder.build(analysis, ({ stage, message }) => {
        sendProgress(2, stage, message);
      });
      sendProgress(2, 'done', `HTML generated: ${Math.round(buildResult.size / 1024)}KB via ${buildResult.provider}`);
    } catch(e) {
      sendProgress(2, 'error', 'Build failed: ' + e.message);
      send('error', { agent: 2, message: e.message });
      res.end();
      return;
    }

    send('agent2_done', { size: buildResult.size, provider: buildResult.provider, model: buildResult.model });

    // ── AGENT 3: QA INSPECTOR ───────────────────────────────────────────────
    sendProgress(3, 'init', 'Agent 3 (QA Inspector) starting...');
    const inspector = new QAInspectorAgent(agentConfig);

    let qaResult;
    try {
      qaResult = await inspector.inspect(buildResult.html, analysis, ({ stage, message }) => {
        sendProgress(3, stage, message);
      });
      sendProgress(3, 'done', `QA done. Score: ${qaResult.score.score}/100 (${qaResult.score.grade})`);
    } catch(e) {
      sendProgress(3, 'error', 'QA failed: ' + e.message);
      qaResult = { checks: [], score: { score: 0, grade: 'F', passed: 0, failed: 0, total: 0 }, requirements: [], summary: {} };
    }

    if (qaResult.requirements.length > 0) {
      send('requirements', { agent: 3, requirements: qaResult.requirements });
    }

    send('agent3_done', {
      score: qaResult.score,
      summary: qaResult.summary,
      checks: qaResult.checks,
      requirements: qaResult.requirements
    });

    jobStore.set(jobId, {
      html: buildResult.html,
      url,
      score: qaResult.score,
      createdAt: Date.now(),
    });

    send('complete', {
      jobId,
      score: qaResult.score,
      downloadUrl: `/api/download/${jobId}`,
      message: 'All 3 agents complete!',
    });

  } catch(e) {
    send('error', { message: e.message });
  }

  res.end();
});

// ── Download ─────────────────────────────────────────────────────────────────
app.get('/api/download/:jobId', (req, res) => {
  const job = jobStore.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found or expired' });
  const filename = new URL(job.url).hostname.replace(/\./g, '-') + '-clone.html';
  res.setHeader('Content-Type', 'text/html');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(job.html);
});

// ── Preview ───────────────────────────────────────────────────────────────────
app.get('/api/preview/:jobId', (req, res) => {
  const job = jobStore.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.setHeader('Content-Type', 'text/html');
  res.send(job.html);
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let ollamaOnline = false;
  try {
    const r = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
    ollamaOnline = r.ok;
  } catch(e) {}

  res.json({
    status: 'ok',
    aiProvider: AI_PROVIDER,
    ollama: { url: OLLAMA_URL, model: OLLAMA_MODEL, online: ollamaOnline },
    groq: { configured: !!GROQ_KEY, model: GROQ_MODEL },
    gemini: { configured: !!GEMINI_KEY },
    activeJobs: jobStore.size,
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  const providerInfo = AI_PROVIDER === 'groq'
    ? `Groq (${GROQ_MODEL}) ${GROQ_KEY ? '✓' : '✗ GROQ_API_KEY missing'}`
    : AI_PROVIDER === 'ollama'
      ? `Ollama @ ${OLLAMA_URL} model: ${OLLAMA_MODEL}`
      : 'None (structural clone only)';

  console.log(`
╔══════════════════════════════════════════════════╗
║     SITE CLONER — FREE EDITION (No paid APIs)    ║
╠══════════════════════════════════════════════════╣
║  Server:    http://localhost:${PORT}               ║
║  Agent 1:   Analyst  (Playwright + ${AI_PROVIDER})        ║
║  Agent 2:   Builder  (${AI_PROVIDER} HTML gen)            ║
║  Agent 3:   Inspector (QA + requirements)        ║
╠══════════════════════════════════════════════════╣
║  AI:        ${providerInfo.slice(0, 38).padEnd(38)} ║
╠══════════════════════════════════════════════════╣
║  Tip: Set AI_PROVIDER=groq + GROQ_API_KEY for    ║
║  cloud AI. Or use Ollama for 100% offline free.  ║
╚══════════════════════════════════════════════════╝
  `);
});

// Cleanup old jobs every hour
setInterval(() => {
  const oneHour = 60 * 60 * 1000;
  const now = Date.now();
  for (const [id, job] of jobStore.entries()) {
    if (now - job.createdAt > oneHour) jobStore.delete(id);
  }
}, 60 * 60 * 1000);
