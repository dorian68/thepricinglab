import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const fail = (step, request, error, next) => {
  console.error(`[STEP ${step}] ${request} · [STATUS] fail · [REQUEST] ${request} · [INPUT] repository source · [OUTPUT] contract not met · [ERROR] ${error} · [NEXT] ${next}`);
  process.exitCode = 1;
};
const pass = (step, request, output, next) => {
  console.log(`[STEP ${step}] ${request} · [STATUS] ok · [REQUEST] ${request} · [INPUT] repository source · [OUTPUT] ${output} · [ERROR] none · [NEXT] ${next}`);
};
const requireMarkers = (source, markers, label) => {
  const missing = markers.filter((marker) => !source.includes(marker));
  if (missing.length) throw new Error(`${label} missing: ${missing.join(', ')}`);
};
const tokenValue = (source, name) => source.match(new RegExp(`--${name}\\s*:\\s*([^;]+);`, 'i'))?.[1]?.trim().toLowerCase();

const appSource = read('src/claude/ClaudeFrontend.jsx');
const shellCss = read('src/claude/claude.css');
const heroSource = read('src/claude/quantHero/QuantHero.jsx');
const heroCss = read('src/claude/quantHero/QuantHero.css');
const agentCss = read('src/agent/agent.css');
const agentDockSource = read('src/agent/AgentDock.jsx');
const appShellSource = read('src/App.tsx');
const baseCss = read('src/index.css');
const html = read('index.html');

try {
  requireMarkers(appSource, [
    'className="home-page"',
    '<QuantHero',
    'className="grid-4 audience-grid"',
    'className="audience-card-kicker mono"',
    'className="grid-3 curriculum-grid"',
    'className="grid-4 tools-grid"',
    'className="panel final-cta-panel"',
    'const ICONS = {',
    'const Glyph = ICONS[name];',
  ], 'semantic shell hooks');
  requireMarkers(heroSource, [
    'className="quant-hero"',
    "'hidden-risk'",
    "'market-smile'",
    'aria-label="Quantitative Canvas"',
    'data-scene=',
  ], 'hero scene hooks');
  if (/\b(?:setTimeout|setInterval)\s*\(|aria-roledescription\s*=\s*['"]carousel['"]|quant-scene-navigation/.test(heroSource)) {
    throw new Error('The homepage hero must select a single scene per visit without a timer or a carousel');
  }
  pass(1, 'semantic shell hooks', 'home, Quantitative Canvas, typographic cards, CTA and SVG action-icon hooks present', 'validate composition balance');
} catch (error) {
  fail(1, 'semantic shell hooks', error.message, 'restore the restyle hooks in ClaudeFrontend.jsx');
}

try {
  const audienceCardStart = appSource.indexOf('className="panel audience-card"');
  const audienceCardEnd = appSource.indexOf('))}', audienceCardStart);
  const audienceCardSource = appSource.slice(audienceCardStart, audienceCardEnd);
  if (audienceCardStart < 0 || audienceCardEnd < 0 || audienceCardSource.includes('<Icon')) {
    throw new Error('audience card headers must remain typographic and icon-free');
  }
  requireMarkers(shellCss, [
    '.audience-card-title{',
  ], 'audience card CSS');
  requireMarkers(agentCss, [
    'right: 24px; top: 23px; bottom: auto;',
    'width: 44px; height: 44px;',
  ], 'mobile assistant safe placement');
  requireMarkers(agentDockSource, [
    "import { Sparkles, X } from 'lucide-react';",
    '<Sparkles size={18} aria-hidden="true" />',
    '<X size={18} aria-hidden="true" />',
  ], 'assistant launcher action icon');
  requireMarkers(appShellSource, [
    "import { LoaderCircle, Sparkles } from 'lucide-react';",
    '<Sparkles size={18} aria-hidden="true" />',
    '<LoaderCircle className="agui-loader-icon" size={18} aria-hidden="true" />',
  ], 'deferred assistant launcher action icon');
  pass(2, 'composition balance', 'card headers are icon-free and the mobile launcher clears navigation', 'validate responsive visual layer');
} catch (error) {
  fail(2, 'composition balance', error.message, 'restore typographic cards and safe launcher placement');
}

try {
  requireMarkers(shellCss, [
    '.audience-card{',
    '.course-card{',
    '.curriculum-grid .course-card:last-child{',
    '.final-cta-panel{',
    '@media (max-width:760px)',
    '@media (max-width:480px)',
    '@media (prefers-reduced-motion:reduce)',
  ], 'responsive visual layer');
  requireMarkers(heroCss, ['prefers-reduced-motion'], 'hero motion preference');
  pass(3, 'responsive visual layer', 'desktop, 760 px, 480 px and reduced-motion rules present', 'validate shared tokens');
} catch (error) {
  fail(3, 'responsive visual layer', error.message, 'restore responsive and motion-safe CSS');
}

try {
  const sharedTokens = ['bg', 'panel', 'panel-2', 'line', 'line-2', 'mute', 'text', 'text-2', 'red', 'green', 'amber', 'blue'];
  const mismatches = sharedTokens.filter((name) => {
    const synchronous = tokenValue(baseCss, name);
    const lazyShell = tokenValue(shellCss, name);
    return !synchronous || !lazyShell || synchronous !== lazyShell;
  });
  if (mismatches.length) throw new Error(`unsynchronised tokens: ${mismatches.join(', ')}`);
  pass(4, 'shared token parity', `${sharedTokens.length} synchronous/lazy tokens agree`, 'validate self-contained assets');
} catch (error) {
  fail(4, 'shared token parity', error.message, 'align src/index.css and src/claude/claude.css');
}

try {
  const externalFontPattern = /fonts\.(googleapis|gstatic)\.com|@import\s+url\(https?:/i;
  if (externalFontPattern.test(`${html}\n${baseCss}\n${shellCss}\n${heroCss}`)) {
    throw new Error('external font or CSS CDN introduced');
  }
  pass(5, 'self-contained visual assets', 'no external font/CSS dependency introduced', 'check Quantitative Canvas in the production browser smoke');
} catch (error) {
  fail(5, 'self-contained visual assets', error.message, 'remove the external visual dependency');
}

if (process.exitCode) {
  console.error('[VERDICT] FAIL · visual shell contract has blocking gaps');
} else {
  console.log('[VERDICT] PASS · visual shell is token-aligned, responsive, motion-safe and trust-preserving');
}
