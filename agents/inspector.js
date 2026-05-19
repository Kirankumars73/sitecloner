/**
 * AGENT 3 — THE QA INSPECTOR (Free Edition)
 * Compares the generated clone against the original site analysis
 * Runs structural + visual + content checks
 * Uses Ollama or Groq for AI-powered checks (no paid APIs needed)
 * Reports missing tools/config to Builder
 */

class QAInspectorAgent {
  constructor({ ollamaUrl, ollamaModel, groqKey, groqModel, aiProvider }) {
    this.ollamaUrl = ollamaUrl || 'http://localhost:11434';
    this.ollamaModel = ollamaModel || 'llama3';
    this.groqKey = groqKey;
    this.groqModel = groqModel || 'llama3-8b-8192';
    this.aiProvider = aiProvider || 'ollama';
  }

  // ── Structural checks (no AI needed) ─────────────────────────────────────
  runStructuralChecks(cloneHtml, analysis) {
    const checks = [];
    const html = cloneHtml.toLowerCase();
    const { blueprint, parsed } = analysis;

    const check = (label, condition, severity = 'warning', note = '') => {
      checks.push({ label, pass: !!condition, severity, note });
    };

    // Basic structure
    check('Valid DOCTYPE declaration', html.includes('<!doctype html'), 'critical');
    check('Has <html> tag', html.includes('<html'), 'critical');
    check('Has <head> section', html.includes('<head'), 'critical');
    check('Has <body> section', html.includes('<body'), 'critical');
    check('Has viewport meta (responsive)', html.includes('viewport'), 'warning');
    check('Has <title> tag', html.includes('<title>'), 'warning');
    check('Has embedded <style>', html.includes('<style>'), 'warning');

    // Color matching
    const colorsToCheck = [blueprint.primaryColor, blueprint.backgroundColor, blueprint.accentColor].filter(Boolean);
    const colorMatches = colorsToCheck.filter(c => c && html.includes(c.toLowerCase().replace('#', ''))).length;
    check(
      `Color scheme applied (${colorMatches}/${colorsToCheck.length} colors)`,
      colorMatches >= Math.ceil(colorsToCheck.length * 0.5),
      'warning',
      `Expected: ${colorsToCheck.join(', ')}`
    );

    // Fonts
    if (parsed.fonts?.googleFontLinks?.length > 0) {
      check('Google Fonts loaded', cloneHtml.includes('fonts.googleapis.com'), 'info',
        `Original used: ${parsed.fonts.googleFontLinks[0]}`);
    }

    // Sections
    const expectedSections = blueprint.sections || [];
    let sectionsFound = 0;
    expectedSections.forEach(s => { if (html.includes(s.toLowerCase())) sectionsFound++; });
    check(
      `Sections present (${sectionsFound}/${expectedSections.length})`,
      sectionsFound >= Math.ceil(expectedSections.length * 0.6),
      'warning',
      `Expected: ${expectedSections.join(', ')}`
    );

    check('Navigation/navbar present',
      html.includes('<nav') || html.includes('navbar') || html.includes('navigation'), 'warning');

    const siteName = blueprint.siteName || '';
    if (siteName) {
      check(`Site name "${siteName}" in clone`,
        cloneHtml.toLowerCase().includes(siteName.toLowerCase()), 'info');
    }

    if (blueprint.isDarkTheme) {
      const darkBgs = ['#0', '#1', '#2', 'rgb(0', 'rgb(1', 'rgb(2', '#000', '#111', '#222', 'dark'];
      check('Dark theme applied', darkBgs.some(d => cloneHtml.includes(d)), 'info');
    }

    check('Icon library loaded',
      cloneHtml.includes('font-awesome') || cloneHtml.includes('fontawesome') ||
      cloneHtml.includes('tabler') || cloneHtml.includes('heroicons') || cloneHtml.includes('lucide'), 'info');

    check('CSS media queries (responsive)', cloneHtml.includes('@media'), 'warning');
    check('Flexbox or Grid layout', cloneHtml.includes('flex') || cloneHtml.includes('grid'), 'info');

    if (blueprint.hasAnimations) {
      check('Animations/transitions present',
        cloneHtml.includes('animation') || cloneHtml.includes('transition') || cloneHtml.includes('keyframes'), 'info');
    }

    check('Smooth scroll behavior',
      cloneHtml.includes('smooth') || cloneHtml.includes('scroll-behavior'), 'info');

    // Check for placeholder images (expected in clone)
    check('Placeholder images used',
      cloneHtml.includes('picsum') || cloneHtml.includes('placehold') || cloneHtml.includes('placeholder'), 'info');

    return checks;
  }

  // ── AI-powered QA check ──────────────────────────────────────────────────
  async runAIChecks(cloneHtml, analysis) {
    const prompt = `You are a QA engineer reviewing a cloned website.

ORIGINAL: ${analysis.url}
BLUEPRINT:
${JSON.stringify(analysis.blueprint, null, 2)}

CLONE HTML (first 3000 chars):
${cloneHtml.slice(0, 3000)}

Identify 3-6 specific issues or successes. Return ONLY a JSON array, no other text:
[
  {
    "label": "check description",
    "pass": true,
    "severity": "critical",
    "note": "explanation"
  }
]`;

    try {
      let text = '';

      if (this.aiProvider === 'groq' && this.groqKey) {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.groqKey}`,
          },
          body: JSON.stringify({
            model: this.groqModel,
            messages: [
              { role: 'system', content: 'Return ONLY a valid JSON array. No markdown, no explanation.' },
              { role: 'user', content: prompt }
            ],
            temperature: 0.1,
            max_tokens: 1000,
          }),
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) return [];
        const data = await response.json();
        text = data.choices?.[0]?.message?.content || '[]';
      } else if (this.aiProvider === 'ollama') {
        const response = await fetch(`${this.ollamaUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this.ollamaModel,
            prompt: prompt + '\n\nReturn ONLY the JSON array:',
            stream: false,
            options: { temperature: 0.1, num_predict: 1000 }
          }),
          signal: AbortSignal.timeout(60000),
        });
        if (!response.ok) return [];
        const data = await response.json();
        text = data.response || '[]';
      } else {
        return [];
      }

      const match = text.match(/\[[\s\S]*\]/);
      return JSON.parse(match ? match[0] : '[]');
    } catch(e) {
      return []; // AI checks are optional, don't fail the whole pipeline
    }
  }

  compileRequirements(structuralChecks, aiChecks, analysisRequirements) {
    const requirements = [...(analysisRequirements || [])];
    aiChecks.forEach(check => {
      if (check.requirementForBuilder) requirements.push(check.requirementForBuilder);
    });
    const seen = new Set();
    return requirements.filter(r => {
      const key = r.name;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  calculateScore(checks) {
    const criticals = checks.filter(c => c.severity === 'critical');
    const warnings = checks.filter(c => c.severity === 'warning');
    const infos = checks.filter(c => c.severity === 'info');

    const criticalScore = criticals.filter(c => c.pass).length / Math.max(criticals.length, 1);
    const warningScore = warnings.filter(c => c.pass).length / Math.max(warnings.length, 1);
    const infoScore = infos.filter(c => c.pass).length / Math.max(infos.length, 1);

    const score = Math.round(criticalScore * 50 + warningScore * 35 + infoScore * 15);
    const passed = checks.filter(c => c.pass).length;
    const failed = checks.filter(c => !c.pass).length;

    return {
      score, passed, failed, total: checks.length,
      grade: score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : 'D'
    };
  }

  async inspect(cloneHtml, analysis, onProgress) {
    const emit = onProgress || (() => {});

    emit({ stage: 'structural', message: 'Running structural checks...' });
    const structuralChecks = this.runStructuralChecks(cloneHtml, analysis);

    emit({ stage: 'ai_checks', message: 'Running AI content checks...' });
    const aiChecks = await this.runAIChecks(cloneHtml, analysis);

    emit({ stage: 'requirements', message: 'Compiling requirements report...' });
    const requirements = this.compileRequirements(structuralChecks, aiChecks, analysis.requirements);

    const allChecks = [
      ...structuralChecks,
      ...aiChecks.map(c => ({
        label: c.label,
        pass: c.pass,
        severity: c.severity || 'info',
        note: c.note || ''
      }))
    ];

    const score = this.calculateScore(allChecks);
    emit({ stage: 'complete', message: `QA complete — Score: ${score.score}/100 (${score.grade})` });

    return {
      checks: allChecks,
      score,
      requirements,
      summary: {
        fetchMethod: analysis.fetchMethod,
        framework: analysis.parsed?.framework,
        totalChecks: allChecks.length,
        criticalIssues: allChecks.filter(c => !c.pass && c.severity === 'critical').length,
        requirementsCount: requirements.length,
      }
    };
  }
}

module.exports = QAInspectorAgent;
