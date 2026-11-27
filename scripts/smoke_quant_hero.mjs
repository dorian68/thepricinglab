import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { blackScholesOption } from '../src/lib/blackScholes.mjs';
import { MARKET_SMILE_DATA, marketSmileVol } from '../src/claude/quantHero/marketSmileRenderer.mjs';

// Run from the frontend directory after npm run build.
const port = 4193;
const baseUrl = `http://127.0.0.1:${port}`;
const evidence = path.resolve(process.env.TPL_HERO_EVIDENCE_DIR || '../../reports/quantitative-canvas-navigation-restored');
const preview = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
let serverError = '';
preview.stderr.on('data', chunk => { serverError += chunk; });
preview.on('error', error => { serverError += error.message; });

const hidden = { id: 'hidden-risk', heading: /What does your hedge actually protect\?/, action: /Explore a payoff/, route: '/tools/payoff' };
const market = {
  id: 'market-smile', heading: /The market is pricing a story\./,
  action: /See an interview case/, route: '/interview/call-quote',
};
const viewports = [[1920, 1080], [1440, 900], [1280, 720], [768, 1024], [390, 844]];
const sceneKey = 'tpl.quantHero.nextScene.v1';
const results = { viewports: [], steps: [] };
const heroOn = page => page.getByRole('region', { name: 'Quantitative Canvas' });
const sceneOn = (hero, scene) => hero.locator(`[data-scene="${scene.id}"][data-active="true"]`);

async function waitForPreview() {
  const limit = Date.now() + 15_000;
  while (Date.now() < limit && preview.exitCode === null && !serverError) {
    try {
      if ((await fetch(baseUrl)).ok) return;
    } catch {
      // Vite is starting.
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Production preview did not start on ${baseUrl}. ${serverError}`);
}

async function awaitScene(page, scene) {
  const hero = heroOn(page);
  await sceneOn(hero, scene).getByRole('heading', { level: 1, name: scene.heading }).waitFor();
  assert.equal(await hero.locator('[data-scene]').count(), 1, 'Only the selected scene is mounted');
  assert.equal(await hero.getByRole('heading', { level: 1 }).count(), 1);
  assert.equal(await hero.getByRole('link').count(), 1);
  assert.equal(await hero.getByRole('button').count(), 0);
  assert.equal(await hero.getAttribute('aria-roledescription'), null);
  return hero;
}

async function openCourses(page) {
  await page.locator('header.nav').getByRole('link', { name: 'Courses', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/courses');
  await heroOn(page).waitFor({ state: 'detached' });
}

async function returnByLogo(page, scene) {
  await page.locator('header.nav .brand').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(url => url.pathname === '/');
  return awaitScene(page, scene);
}

async function assertStaysStill(page, scene) {
  const hero = await awaitScene(page, scene);
  const original = await sceneOn(hero, scene).elementHandle();
  await page.clock.fastForward(60_000);
  await awaitScene(page, scene);
  assert.ok(await sceneOn(hero, scene).evaluate((node, previous) => node === previous, original), 'Waiting remounted the scene');
  await original.dispose();
}

async function settleHome(page, scene) {
  const hero = await awaitScene(page, scene);
  await page.locator('header [data-brand-logo]').evaluate(image => image.decode());
  await page.evaluate(() => document.fonts.ready);
  return hero;
}

function assertInViewport(box, viewport, label) {
  assert.ok(box?.width && box?.height, `${label} has no visible box`);
  assert.ok(box.x >= -0.5 && box.x + box.width <= viewport.width + 0.5, `${label} clips horizontally at ${viewport.width}px`);
  assert.ok(box.y >= -0.5 && box.y + box.height <= viewport.height + 0.5, `${label} clips vertically at ${viewport.width}px`);
}

async function readCanvas(canvas) {
  return canvas.evaluate(element => {
    // Downsample the painted render so the assertion stays cheap at high DPR.
    const buffer = document.createElement('canvas');
    buffer.width = 144;
    buffer.height = 96;
    const context = buffer.getContext('2d');
    context.drawImage(element, 0, 0, buffer.width, buffer.height);
    const { data } = context.getImageData(0, 0, buffer.width, buffer.height);
    let painted = 0;
    let raspberry = 0;
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i];
      const green = data[i + 1];
      const blue = data[i + 2];
      const alpha = data[i + 3];
      if (alpha > 32 && Math.max(red, green, blue) > 30) painted += 1;
      if (alpha > 32 && red > 125 && red > 1.35 * Math.max(green, blue)) raspberry += 1;
    }
    const { width, height } = element.getBoundingClientRect();
    return { painted, raspberry, backingWidth: element.width, backingHeight: element.height, cssWidth: width, cssHeight: height };
  });
}

async function inspectScene(page, hero, scene, viewport) {
  const active = sceneOn(hero, scene);
  const heading = active.getByRole('heading', { level: 1, name: scene.heading });
  const action = active.getByRole('link', { name: scene.action });
  const canvas = active.locator('canvas');
  await heading.waitFor();
  await canvas.waitFor();
  await canvas.evaluate(element => {
    if (element.width !== 300 || element.height !== 150) return;
    return new Promise(resolve => {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        resolve();
      });
      observer.observe(element, { attributes: true, attributeFilter: ['width', 'height'] });
    });
  }, null, { timeout: 3_000 });
  await active.evaluate(async element => {
    const finiteAnimations = element.getAnimations({ subtree: true })
      .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime));
    await Promise.allSettled(finiteAnimations.map(animation => animation.finished));
  });
  assert.equal(await active.evaluate(element => getComputedStyle(element).opacity), '1');
  assert.equal(await hero.getByRole('heading', { level: 1 }).count(), 1);
  assert.equal(await action.getAttribute('href'), scene.route);

  const label = `${scene.id}-${viewport.width}x${viewport.height}`;
  await page.screenshot({ path: path.join(evidence, `${label}.png`), scale: 'css' });
  const [headingBox, actionBox, paint] = await Promise.all([heading.boundingBox(), action.boundingBox(), readCanvas(canvas)]);
  assertInViewport(headingBox, viewport, `${label} title`);
  assertInViewport(actionBox, viewport, `${label} call to action`);
  assert.ok(actionBox.height >= 44, `${label} call to action must be at least 44px tall`);
  assert.ok(paint.cssHeight > 150 && paint.painted > 250 && paint.raspberry > 8, `${label} surface is blank or lacks its focal color: ${JSON.stringify(paint)}`);
  assert.ok(paint.backingWidth / paint.cssWidth <= 2.05 && paint.backingHeight / paint.cssHeight <= 2.05, `${label} canvas pixel ratio exceeds 2`);
  return { scene: scene.id, heading: headingBox, cta: actionBox, canvas: paint, screenshot: `${label}.png` };
}

function observeMetrics(page) {
  return page.addInitScript(() => {
    globalThis.__heroAudit = { fcpMs: null, lcpMs: null, cls: 0 };
    new PerformanceObserver(list => {
      const fcp = list.getEntries().find(entry => entry.name === 'first-contentful-paint');
      if (fcp) globalThis.__heroAudit.fcpMs = fcp.startTime;
    }).observe({ type: 'paint', buffered: true });
    new PerformanceObserver(list => {
      const largest = list.getEntries().at(-1);
      if (largest) globalThis.__heroAudit.lcpMs = largest.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) globalThis.__heroAudit.cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

async function measurePage(page) {
  await page.waitForFunction(() => globalThis.__heroAudit.fcpMs !== null && globalThis.__heroAudit.lcpMs !== null,
    null, { timeout: 5_000 });
  const metrics = await page.evaluate(() => globalThis.__heroAudit);
  assert.ok(metrics.cls <= 0.1, `CLS exceeds budget: ${metrics.cls}`);
  assert.ok(metrics.fcpMs !== null && metrics.fcpMs <= 2_500, `FCP exceeds budget: ${metrics.fcpMs}`);
  assert.ok(metrics.lcpMs !== null && metrics.lcpMs <= 4_000, `LCP exceeds budget: ${metrics.lcpMs}`);
  return metrics;
}

let browser;
try {
  await mkdir(evidence, { recursive: true });
  await waitForPreview();
  browser = await chromium.launch({ headless: true, args: ['--disable-webgl'] });
  const expectedAtm = marketSmileVol(0);
  assert.equal(expectedAtm, 0.19);
  assert.ok(marketSmileVol(-0.5) > marketSmileVol(0.5) && marketSmileVol(0.5) > expectedAtm, 'The modeled smile should display negative skew and higher-volatility wings');
  assert.ok(MARKET_SMILE_DATA.candles.length > 0 && MARKET_SMILE_DATA.candles.every(({ open, high, low, close }) =>
    low > 0 && low <= Math.min(open, close) && high >= Math.max(open, close)), 'The simulated candles must have valid OHLC ranges');

  for (const [width, height] of viewports) {
    const viewport = { width, height };
    const page = await browser.newPage({ viewport, deviceScaleFactor: width < 500 ? 3 : 1, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await observeMetrics(page);
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const hero = await settleHome(page, hidden);
    const navbar = page.locator('header.nav');
    const navbarBox = await navbar.boundingBox();
    const heroBox = await hero.boundingBox();
    assertInViewport(navbarBox, viewport, 'navbar');
    const first = await inspectScene(page, hero, hidden, viewport);
    const hiddenMetrics = await measurePage(page);
    const gamma = Number(await sceneOn(hero, hidden).locator('[data-gamma]').getAttribute('data-gamma'));
    const expectedGamma = blackScholesOption({
      spot: 100, strike: 100, volatility: 0.2, maturityYears: 2 / 365, riskFreeRate: 0, dividendYield: 0, optionType: 'call',
    }).greeks.gamma;
    assert.ok(Math.abs(gamma - expectedGamma) < 1e-12, 'The Gamma annotation must use the canonical engine at the labeled strike and maturity');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await settleHome(page, market);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const second = await inspectScene(page, hero, market, viewport);
    const marketMetrics = await measurePage(page);
    assert.deepEqual(await navbar.boundingBox(), navbarBox, 'Navbar geometry differs across homepage visits');
    assert.deepEqual(await hero.boundingBox(), heroBox, 'Hero geometry differs across homepage visits');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'Homepage must not overflow');
    const active = sceneOn(hero, market);
    const labels = await active.innerText();
    assert.match(labels, /simulated scenario/i);
    assert.match(labels, /implied vol/i);
    assert.match(labels, /skew/i);
    assert.match(labels, /30-day smile/i);
    const atmVolatility = Number(await active.locator('[data-vol-atm]').getAttribute('data-vol-atm'));
    assert.ok(Math.abs(atmVolatility - expectedAtm) < 1e-12, 'The ATM annotation must match the smile model');
    assert.deepEqual(errors, []);
    results.viewports.push({ viewport, navbar: navbarBox, hero: heroBox, atmVolatility, gamma,
      scenes: [{ ...first, metrics: hiddenMetrics }, { ...second, metrics: marketMetrics }] });
    console.log(`[STATUS] ok · two homepage visits at ${width}×${height}, max CLS=${Math.max(hiddenMetrics.cls, marketMetrics.cls).toFixed(3)}`);
    await page.close();
  }

  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(baseUrl + '/courses', { waitUntil: 'domcontentloaded' });
    await returnByLogo(page, hidden);
    await assertStaysStill(page, hidden);
    await returnByLogo(page, hidden); // Activating Home on the current route preserves this visit.

    const freshTab = await context.newPage();
    await freshTab.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await awaitScene(freshTab, hidden);
    await freshTab.close();

    const navbar = page.locator('header.nav');
    const navbarNode = await navbar.elementHandle();
    await openCourses(page);
    await returnByLogo(page, market);
    assert.ok(await navbar.evaluate((node, original) => node === original, navbarNode), 'Navbar remounted on client navigation');
    await navbarNode.dispose();
    await assertStaysStill(page, market);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await awaitScene(page, hidden);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await awaitScene(page, market);
    await openCourses(page);
    await page.goBack();
    await page.waitForURL(url => url.pathname === '/');
    await awaitScene(page, hidden);
    results.steps.push({ name: 'Single scene remains fixed for 60 seconds; keyboard return, reload and browser Back alternate, same-page click preserves it and new tab starts at Hidden Risk', reducedMotion });
    await context.close();
  }

  for (const method of ['getItem', 'setItem']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(({ method, key }) => {
      sessionStorage.setItem(key, 'hidden-risk');
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (name, ...args) {
        if (this === sessionStorage && name === key) throw new DOMException('Simulated storage denial', 'SecurityError');
        return original.call(this, name, ...args);
      };
    }, { method, key: sceneKey });
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await awaitScene(page, hidden);
    await openCourses(page);
    await returnByLogo(page, market);
    await openCourses(page);
    await returnByLogo(page, hidden);
    await page.close();
  }
  results.steps.push({ name: 'Denied storage reads or writes preserve SPA alternation in memory' });
  results.verdict = 'PASS';
  console.log('[VERDICT] PASS · Gamma and Market Smile alternate by homepage visit and remain fixed');
} catch (error) {
  results.verdict = 'FAIL';
  results.error = error.message;
  console.error(`[VERDICT] FAIL · ${error.stack}`);
  process.exitCode = 1;
} finally {
  await writeFile(path.join(evidence, 'browser-results.json'), JSON.stringify(results, null, 2));
  if (browser) await browser.close();
  if (preview.exitCode === null) {
    const stopped = new Promise(resolve => preview.once('exit', resolve));
    preview.kill();
    await stopped;
  }
}
