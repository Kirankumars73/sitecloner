/**
 * AGENT 1 — THE ANALYST (Free Edition)
 * Fetches a URL using multiple strategies (direct fetch → Playwright)
 * NO paid APIs required — uses Playwright for JS rendering
 * Uses Ollama (local) or Groq (free cloud) for AI analysis
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');

let cheerio, playwright;
try { cheerio = require('cheerio'); } catch(e) {}
try { playwright = require('playwright'); } catch(e) {}

class AnalystAgent {
  constructor({ ollamaUrl, ollamaModel, groqKey, groqModel, aiProvider }) {
    this.ollamaUrl = ollamaUrl || 'http://localhost:11434';
    this.ollamaModel = ollamaModel || 'llama3';
    this.groqKey = groqKey;
    this.groqModel = groqModel || 'llama3-8b-8192';
    this.aiProvider = aiProvider || 'ollama'; // 'ollama' | 'groq' | 'none'
    this.requirements = [];
  }

  // ── Strategy 1: Direct fetch ──────────────────────────────────────────────
  async fetchDirect(url) {
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      const lib = parsed.protocol === 'https:' ? https : http;
      const options = {
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Accept-Encoding': 'identity',
          'Cache-Control': 'no-cache',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Upgrade-Insecure-Requests': '1',
        },
        timeout: 15000,
      };
      const req = lib.get(options, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          const redirectUrl = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).toString();
          return this.fetchDirect(redirectUrl).then(resolve).catch(reject);
        }
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve({ html: data, status: res.statusCode, method: 'direct' }));
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('Request timeout')); });
    });
  }

  // ── Strategy 2: Playwright (free, handles SPAs) ──────────────────────────
  async fetchViaPlaywright(url) {
    if (!playwright) {
      this.requirements.push({
        type: 'dependency',
        name: 'Playwright',
        install: 'npm install playwright && npx playwright install chromium',
        reason: 'Playwright is needed to render JavaScript-heavy sites (React/Vue/Angular SPAs).',
        cost: 'Free, open source'
      });
      throw new Error('Playwright not installed. Run: npm install playwright && npx playwright install chromium');
    }

    let browser;
    try {
      browser = await playwright.chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
        ]
      });
      const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 800 },
      });
      const page = await context.newPage();

      // Remove automation signals
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      });

      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(2000);

      const html = await page.content();

      // Grab screenshot for visual reference
      const screenshot = await page.screenshot({
        type: 'png', fullPage: false,
        clip: { x: 0, y: 0, width: 1280, height: 800 }
      });

      // Extract computed styles from major elements
      const computedStyles = await page.evaluate(() => {
        const elements = document.querySelectorAll('body, nav, header, h1, h2, p, a, button, .hero, #hero, main');
        const styles = {};
        elements.forEach((el, i) => {
          const cs = window.getComputedStyle(el);
          const tag = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className ? '.' + el.className.split(' ')[0] : '');
          styles[tag + '_' + i] = {
            bg: cs.backgroundColor,
            color: cs.color,
            font: cs.fontFamily,
            fontSize: cs.fontSize,
          };
        });
        return styles;
      }).catch(() => ({}));

      await browser.close();

      return {
        html,
        status: 200,
        method: 'playwright',
        screenshot: screenshot.toString('base64'),
        computedStyles,
      };
    } catch(e) {
      if (browser) await browser.close().catch(() => {});
      throw e;
    }
  }

  // ── Main fetch with fallback chain ────────────────────────────────────────
  async fetchWithFallback(url) {
    const strategies = [
      { name: 'Playwright (JS rendering)', fn: () => this.fetchViaPlaywright(url) },
      { name: 'Direct fetch', fn: () => this.fetchDirect(url) },
    ];

    // Try Playwright first (handles SPAs, React, Vue etc.)
    let lastError;
    for (const strategy of strategies) {
      try {
        const result = await strategy.fn();
        if (result.html && result.html.length > 500) {
          return { ...result, strategyUsed: strategy.name };
        }
      } catch(e) {
        lastError = e;
      }
    }

    throw new Error(`All fetch strategies failed. Last: ${lastError?.message}`);
  }

  // ── Parse HTML with Cheerio ───────────────────────────────────────────────
  parseHTML(html, baseUrl, computedStyles = {}) {
    if (!cheerio) throw new Error('Cheerio not installed. Run: npm install cheerio');
    const $ = cheerio.load(html);

    const colorRegex = /#([0-9a-fA-F]{3,8})\b|rgb\([^)]+\)|rgba\([^)]+\)|hsl\([^)]+\)/g;
    const allCss = $('style').map((i, el) => $(el).html()).get().join(' ');
    const inlineStyles = $('[style]').map((i, el) => $(el).attr('style')).get().join(' ');
    const colorSource = allCss + ' ' + inlineStyles;
    const rawColors = [...new Set([...colorSource.matchAll(colorRegex)].map(m => m[0]))];

    // Also extract colors from computed styles
    const computedColors = Object.values(computedStyles)
      .flatMap(s => [s.bg, s.color].filter(c => c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent'));

    const fontLinks = $('link[href*="fonts.googleapis.com"]').map((i, el) => $(el).attr('href')).get();
    const fontFaces = [...allCss.matchAll(/font-family:\s*['"]?([^;'"]+)/g)].map(m => m[1].trim());

    const scripts = $('script[src]').map((i, el) => $(el).attr('src')).get();
    const inlineScripts = $('script:not([src])').map((i, el) => $(el).html()).get().join(' ').slice(0, 3000);

    let framework = 'static HTML';
    if (scripts.some(s => s && (s.includes('react') || s.includes('_next'))) || inlineScripts.includes('__NEXT_DATA__')) framework = 'Next.js/React';
    else if (scripts.some(s => s && (s.includes('vue') || s.includes('nuxt')))) framework = 'Vue/Nuxt';
    else if (scripts.some(s => s && s.includes('angular'))) framework = 'Angular';
    else if (inlineScripts.includes('svelte')) framework = 'Svelte';

    const title = $('title').text().trim() || $('meta[property="og:title"]').attr('content') || '';
    const description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';

    const sections = [];
    $('section, [id], nav, header, footer, main, article').each((i, el) => {
      const id = $(el).attr('id') || $(el).attr('class')?.split(' ')[0] || el.name;
      const text = $(el).text().slice(0, 100).trim();
      if (text && id) sections.push({ tag: el.name, id, preview: text });
    });

    const navLinks = [];
    $('nav a, header a').each((i, el) => {
      const text = $(el).text().trim();
      const href = $(el).attr('href');
      if (text && href) navLinks.push({ text, href });
    });

    const images = [];
    $('img').each((i, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src');
      const alt = $(el).attr('alt') || '';
      if (src) images.push({ src, alt });
    });

    $('script, style, noscript').remove();
    const bodyText = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 3000);

    // Re-add styles for extraction
    const fullCSS = $('style').map((i, el) => $(el).html()).get().join('\n\n').slice(0, 8000);

    return {
      title, description,
      colors: [...new Set([...rawColors, ...computedColors])].slice(0, 30),
      computedStyles,
      fonts: { googleFontLinks: fontLinks, families: [...new Set(fontFaces)].slice(0, 10) },
      framework,
      sections: sections.slice(0, 20),
      navLinks: navLinks.slice(0, 15),
      images: images.slice(0, 20),
      bodyText,
      fullCSS: allCss.slice(0, 8000),
      htmlSnippet: $('body').html()?.slice(0, 6000) || '',
      rawHtmlSize: html.length,
    };
  }

  // ── Ollama AI enrichment ──────────────────────────────────────────────────
  async enrichWithOllama(parsed, url) {
    const prompt = this.buildAnalysisPrompt(parsed, url);

    try {
      const response = await fetch(`${this.ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.ollamaModel,
          prompt: prompt + '\n\nReturn ONLY valid JSON, no explanation:',
          stream: false,
          options: { temperature: 0.1, num_predict: 2000 }
        }),
        signal: AbortSignal.timeout(120000),
      });

      if (!response.ok) throw new Error(`Ollama error: ${response.status}`);
      const data = await response.json();
      const text = data.response || '';
      const match = text.match(/\{[\s\S]*\}/);
      return JSON.parse(match ? match[0] : '{}');
    } catch(e) {
      throw new Error('Ollama failed: ' + e.message + '. Make sure Ollama is running: ollama serve');
    }
  }

  // ── Groq AI enrichment (free cloud) ──────────────────────────────────────
  async enrichWithGroq(parsed, url) {
    if (!this.groqKey) throw new Error('GROQ_API_KEY not set');
    const prompt = this.buildAnalysisPrompt(parsed, url);

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.groqKey}`,
      },
      body: JSON.stringify({
        model: this.groqModel,
        messages: [
          { role: 'system', content: 'You are a UI/UX analyst. Return ONLY valid JSON, no markdown, no explanation.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.1,
        max_tokens: 2000,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Groq API error: ${response.status} — ${err}`);
    }
    const data = await response.json();
    const text = data.choices?.[0]?.message?.content || '{}';
    const match = text.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : '{}');
  }

  buildAnalysisPrompt(parsed, url) {
    return `You are an expert UI/UX analyst. Analyse this website data and return a JSON blueprint.

URL: ${url}
Title: ${parsed.title}
Framework: ${parsed.framework}
Raw colors found: ${parsed.colors.slice(0, 15).join(', ')}
Google Fonts: ${parsed.fonts.googleFontLinks.join(', ')}
Font families: ${parsed.fonts.families.join(', ')}
Nav links: ${parsed.navLinks.map(l => l.text).join(', ')}
Sections: ${parsed.sections.map(s => `${s.tag}#${s.id}: ${s.preview.slice(0, 50)}`).join(' | ')}
Body text: ${parsed.bodyText.slice(0, 1500)}
CSS sample: ${parsed.fullCSS.slice(0, 2000)}
HTML body: ${parsed.htmlSnippet.slice(0, 2000)}

Return this exact JSON structure:
{
  "siteName": "name of site/person",
  "primaryColor": "#hex",
  "secondaryColor": "#hex",
  "accentColor": "#hex",
  "backgroundColor": "#hex",
  "textColor": "#hex",
  "fontPrimary": "font name or stack",
  "fontSecondary": "font name or stack",
  "layout": "description of overall layout",
  "aesthetic": "description of visual style",
  "sections": ["list", "of", "section", "names"],
  "navLinks": ["link1", "link2"],
  "heroContent": { "headline": "...", "subheadline": "...", "cta": "..." },
  "aboutContent": "about text if found",
  "projectsContent": [{ "name": "...", "description": "..." }],
  "skillsContent": ["skill1", "skill2"],
  "contactContent": { "email": "...", "github": "...", "linkedin": "...", "twitter": "..." },
  "hasAnimations": true,
  "isDarkTheme": true,
  "isResponsive": true,
  "componentList": ["navbar", "hero", "cards", "etc"]
}`;
  }

  // ── No-AI fallback — basic blueprint from parsed data ─────────────────────
  buildBasicBlueprint(parsed) {
    // Try to guess colors
    const darkBg = parsed.colors.find(c => {
      const lower = c.toLowerCase();
      return lower.includes('#0') || lower.includes('#1') || lower.includes('#2') || lower.startsWith('rgb(0') || lower.startsWith('rgb(1') || lower.startsWith('rgb(2');
    });

    return {
      siteName: parsed.title || 'Website Clone',
      primaryColor: parsed.colors[0] || '#007bff',
      secondaryColor: parsed.colors[1] || '#6c757d',
      accentColor: parsed.colors[2] || '#28a745',
      backgroundColor: darkBg || '#ffffff',
      textColor: darkBg ? '#ffffff' : '#333333',
      fontPrimary: parsed.fonts.families[0] || 'system-ui, sans-serif',
      fontSecondary: parsed.fonts.families[1] || 'Georgia, serif',
      layout: 'single page with sections',
      aesthetic: 'modern web design',
      sections: parsed.sections.map(s => s.id).slice(0, 10),
      navLinks: parsed.navLinks.map(l => l.text),
      heroContent: { headline: parsed.title, subheadline: parsed.description, cta: 'Get Started' },
      aboutContent: parsed.bodyText.slice(0, 300),
      projectsContent: [],
      skillsContent: [],
      contactContent: {},
      hasAnimations: parsed.fullCSS.includes('animation') || parsed.fullCSS.includes('transition'),
      isDarkTheme: !!darkBg,
      isResponsive: parsed.fullCSS.includes('@media') || parsed.htmlSnippet.includes('viewport'),
      componentList: ['navbar', 'hero', 'content', 'footer'],
    };
  }

  // ── Main entry point ──────────────────────────────────────────────────────
  async analyse(url, onProgress) {
    this.requirements = [];
    const emit = onProgress || (() => {});

    emit({ stage: 'fetching', message: `Fetching ${url} via Playwright...` });
    const fetched = await this.fetchWithFallback(url);
    emit({ stage: 'fetched', message: `Fetched via ${fetched.strategyUsed} (${Math.round(fetched.html.length / 1024)}KB)` });

    emit({ stage: 'parsing', message: 'Parsing HTML structure, colors, fonts, sections...' });
    const parsed = this.parseHTML(fetched.html, url, fetched.computedStyles);
    emit({ stage: 'parsed', message: `Found ${parsed.sections.length} sections, ${parsed.colors.length} colors, framework: ${parsed.framework}` });

    let blueprint;
    if (this.aiProvider === 'groq' && this.groqKey) {
      emit({ stage: 'enriching', message: 'Calling Groq AI (free) to build site blueprint...' });
      try {
        blueprint = await this.enrichWithGroq(parsed, url);
        emit({ stage: 'enriched', message: 'Groq AI blueprint ready!' });
      } catch(e) {
        emit({ stage: 'enriching_fallback', message: `Groq failed (${e.message}), falling back to Ollama...` });
        try {
          blueprint = await this.enrichWithOllama(parsed, url);
          emit({ stage: 'enriched', message: 'Ollama blueprint ready!' });
        } catch(e2) {
          emit({ stage: 'enriching_fallback', message: 'AI unavailable, using basic analysis...' });
          blueprint = this.buildBasicBlueprint(parsed);
        }
      }
    } else if (this.aiProvider === 'ollama') {
      emit({ stage: 'enriching', message: `Calling Ollama (${this.ollamaModel}) to build site blueprint...` });
      try {
        blueprint = await this.enrichWithOllama(parsed, url);
        emit({ stage: 'enriched', message: 'Ollama blueprint ready!' });
      } catch(e) {
        emit({ stage: 'enriching_fallback', message: `Ollama failed (${e.message}), using basic analysis...` });
        blueprint = this.buildBasicBlueprint(parsed);
        this.requirements.push({
          type: 'dependency',
          name: 'Ollama',
          install: 'Download from https://ollama.com then run: ollama pull llama3',
          reason: 'Ollama provides free local AI. Without it, blueprint quality is reduced.',
          cost: 'Free, offline'
        });
      }
    } else {
      emit({ stage: 'enriching', message: 'No AI configured — using structural analysis only...' });
      blueprint = this.buildBasicBlueprint(parsed);
    }

    emit({ stage: 'complete', message: 'Analysis complete!' });

    return {
      url,
      fetchMethod: fetched.strategyUsed,
      screenshot: fetched.screenshot || null,
      parsed,
      blueprint,
      requirements: this.requirements,
      rawHtml: fetched.html,
    };
  }
}

module.exports = AnalystAgent;
