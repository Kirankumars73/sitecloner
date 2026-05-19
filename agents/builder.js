/**
 * AGENT 2 — THE BUILDER (Free Edition)
 * Takes the site blueprint from Agent 1
 * Uses Ollama (local, free) or Groq (free cloud) to generate a complete HTML clone
 * Produces a single self-contained HTML file (embedded CSS + JS)
 */

class BuilderAgent {
  constructor({ ollamaUrl, ollamaModel, groqKey, groqModel, aiProvider }) {
    this.ollamaUrl = ollamaUrl || 'http://localhost:11434';
    this.ollamaModel = ollamaModel || 'llama3';
    this.groqKey = groqKey;
    this.groqModel = groqModel || 'llama3-8b-8192';
    this.aiProvider = aiProvider || 'ollama';
  }

  buildSystemPrompt() {
    return `You are an elite frontend developer specializing in pixel-perfect website cloning.
Your job: produce a complete, self-contained single HTML file that faithfully recreates a website.

RULES:
1. Output ONLY raw HTML starting with <!DOCTYPE html> — no markdown, no explanation, no backticks
2. Embed ALL CSS in <style> tags (no external CSS files except Google Fonts)
3. Embed ALL JavaScript in <script> tags
4. Use real content from the blueprint — names, titles, descriptions, project names, skills
5. Match the exact color scheme, typography, layout, and aesthetic
6. Include smooth animations if the original has them
7. Make it fully responsive (mobile + desktop)
8. Use CSS Grid and Flexbox for layout
9. Add hover effects, transitions matching the original style
10. Include all sections found in the original
11. For images: use placeholder images from https://picsum.photos or https://placehold.co
12. For icons: use Font Awesome 6 (CDN) or inline SVGs
13. Navigation must be functional (smooth scroll to sections)
14. Start IMMEDIATELY with <!DOCTYPE html> — no preamble`;
  }

  buildUserPrompt(analysis) {
    const { blueprint, parsed, url } = analysis;
    return `Clone this website: ${url}

=== SITE BLUEPRINT ===
Site Name: ${blueprint.siteName || parsed.title}
Primary Color: ${blueprint.primaryColor}
Secondary Color: ${blueprint.secondaryColor}
Accent Color: ${blueprint.accentColor}
Background: ${blueprint.backgroundColor}
Text Color: ${blueprint.textColor}
Font Primary: ${blueprint.fontPrimary}
Font Secondary: ${blueprint.fontSecondary}
Dark Theme: ${blueprint.isDarkTheme}
Layout: ${blueprint.layout}
Aesthetic: ${blueprint.aesthetic}
Has Animations: ${blueprint.hasAnimations}

=== SECTIONS ===
${(blueprint.sections || []).join(', ')}

=== NAV LINKS ===
${(blueprint.navLinks || parsed.navLinks?.map(l => l.text) || []).join(', ')}

=== HERO CONTENT ===
${JSON.stringify(blueprint.heroContent || {})}

=== ABOUT ===
${blueprint.aboutContent || ''}

=== PROJECTS ===
${JSON.stringify(blueprint.projectsContent || [])}

=== SKILLS ===
${(blueprint.skillsContent || []).join(', ')}

=== CONTACT ===
${JSON.stringify(blueprint.contactContent || {})}

=== COMPONENTS ===
${(blueprint.componentList || []).join(', ')}

=== CSS FROM ORIGINAL ===
${parsed.fullCSS?.slice(0, 2000) || 'Not available'}

=== HTML STRUCTURE ===
${parsed.htmlSnippet?.slice(0, 2000) || 'Not available'}

=== GOOGLE FONTS ===
${parsed.fonts?.googleFontLinks?.join('\n') || 'None detected'}

Build the complete HTML clone. Start with <!DOCTYPE html>:`;
  }

  // ── Ollama generation ─────────────────────────────────────────────────────
  async buildWithOllama(analysis, emit) {
    emit({ stage: 'building', message: `Ollama (${this.ollamaModel}) is generating the HTML clone...` });

    const response = await fetch(`${this.ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.ollamaModel,
        prompt: `${this.buildSystemPrompt()}\n\n${this.buildUserPrompt(analysis)}`,
        stream: false,
        options: {
          temperature: 0.2,
          num_predict: 8000,
          num_ctx: 16384,
        }
      }),
      signal: AbortSignal.timeout(300000), // 5 min timeout for large generation
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Ollama error ${response.status}: ${err}`);
    }

    const data = await response.json();
    return data.response || '';
  }

  // ── Groq generation ───────────────────────────────────────────────────────
  async buildWithGroq(analysis, emit) {
    if (!this.groqKey) throw new Error('GROQ_API_KEY not set');
    emit({ stage: 'building', message: `Groq AI (${this.groqModel}) is generating the HTML clone...` });

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.groqKey}`,
      },
      body: JSON.stringify({
        model: this.groqModel,
        messages: [
          { role: 'system', content: this.buildSystemPrompt() },
          { role: 'user', content: this.buildUserPrompt(analysis) }
        ],
        temperature: 0.2,
        max_tokens: 8000,
      }),
      signal: AbortSignal.timeout(120000),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Groq API error ${response.status}: ${err}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content || '';
  }

  // ── Gemini generation (free tier) ────────────────────────────────────────
  async buildWithGemini(analysis, emit) {
    if (!this.geminiKey) throw new Error('GEMINI_API_KEY not set');
    emit({ stage: 'building', message: 'Gemini AI is generating the HTML clone...' });

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${this.geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: `${this.buildSystemPrompt()}\n\n${this.buildUserPrompt(analysis)}` }]
          }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 8000 }
        }),
        signal: AbortSignal.timeout(120000),
      }
    );

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Gemini API error ${response.status}: ${err}`);
    }

    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  cleanHtml(raw) {
    let html = raw;
    // Remove markdown code fences
    html = html.replace(/^```html?\s*/im, '').replace(/```\s*$/im, '').trim();
    // Remove any text before DOCTYPE
    const doctypeIdx = html.toLowerCase().indexOf('<!doctype');
    if (doctypeIdx > 0) html = html.slice(doctypeIdx);
    if (doctypeIdx === -1) html = '<!DOCTYPE html>\n' + html;
    return html;
  }

  async build(analysis, onProgress) {
    const emit = onProgress || (() => {});

    emit({ stage: 'preparing', message: 'Preparing build instructions from blueprint...' });

    let raw = '';

    if (this.aiProvider === 'groq' && this.groqKey) {
      try {
        raw = await this.buildWithGroq(analysis, emit);
      } catch(e) {
        emit({ stage: 'fallback', message: `Groq failed (${e.message}), trying Ollama...` });
        raw = await this.buildWithOllama(analysis, emit);
      }
    } else if (this.aiProvider === 'gemini' && this.geminiKey) {
      try {
        raw = await this.buildWithGemini(analysis, emit);
      } catch(e) {
        emit({ stage: 'fallback', message: `Gemini failed (${e.message}), trying Ollama...` });
        raw = await this.buildWithOllama(analysis, emit);
      }
    } else {
      // Default: Ollama
      raw = await this.buildWithOllama(analysis, emit);
    }

    const html = this.cleanHtml(raw);

    emit({ stage: 'complete', message: `HTML clone generated (${Math.round(html.length / 1024)}KB)` });

    return {
      html,
      size: html.length,
      provider: this.aiProvider,
      model: this.aiProvider === 'groq' ? this.groqModel : this.ollamaModel,
    };
  }
}

module.exports = BuilderAgent;
