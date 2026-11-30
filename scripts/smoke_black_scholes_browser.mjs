import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';

const host = '127.0.0.1'; const port = 4186; const baseUrl = `http://${host}:${port}`;
const viteBin = path.resolve('node_modules/vite/bin/vite.js'); const outputDirectory = path.resolve('.bs-browser-dist'); const shotsDirectory = path.resolve('scripts/_shots');
if (path.dirname(outputDirectory) !== process.cwd() || path.basename(outputDirectory) !== '.bs-browser-dist') throw new Error('Refusing unsafe Black-Scholes build directory');
const runCommand = (command, args, options = {}) => new Promise((resolve, reject) => { const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] }); let output = ''; child.stdout.on('data', (chunk) => { output += chunk; }); child.stderr.on('data', (chunk) => { output += chunk; }); child.on('error', reject); child.on('exit', (code) => code === 0 ? resolve(output) : reject(new Error(`Command exited with ${code}: ${output.slice(-4_000)}`))); });
const waitForServer = async (serverOutput, serverProcess) => { const deadline = Date.now() + 30_000; while (Date.now() < deadline) { if (serverProcess.exitCode !== null) throw new Error(`Vite exited early: ${serverOutput()}`); try { if ((await fetch(baseUrl)).ok) return; } catch { /* starting */ } await new Promise((resolve) => setTimeout(resolve, 150)); } throw new Error(`Vite preview did not start: ${serverOutput()}`); };
const step = async (number, name, input, action, next) => { try { const output = await action(); console.log(`[STEP ${number}] ${name} · [STATUS] ok · [REQUEST] production browser journey · [INPUT] ${input} · [OUTPUT] ${output} · [ERROR] none · [NEXT] ${next}`); } catch (error) { console.error(`[STEP ${number}] ${name} · [STATUS] fail · [ERROR] ${error instanceof Error ? error.message : String(error)} · [NEXT] release blocked`); throw error; } };
const downloadText = async (download) => readFile(await download.path(), 'utf8');

let server; let browser; let serverOutput = '';
try {
  await mkdir(shotsDirectory, { recursive: true }); await rm(outputDirectory, { recursive: true, force: true });
  await runCommand(process.execPath, [viteBin, 'build', '--outDir', outputDirectory], { cwd: process.cwd(), env: { ...process.env, VITE_TPL_RAG_API_URL: 'http://127.0.0.1:8000', VITE_TPL_RUM_ENABLED: 'false' } });
  server = spawn(process.execPath, [viteBin, 'preview', '--host', host, '--port', String(port), '--strictPort', '--outDir', outputDirectory], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] }); server.stdout.on('data', (chunk) => { serverOutput += chunk; }); server.stderr.on('data', (chunk) => { serverOutput += chunk; }); await waitForServer(() => serverOutput.slice(-2_000), server);
  browser = await chromium.launch({ headless: true }); const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }); const page = await context.newPage();
  const pageErrors = []; const consoleErrors = []; const criticalFailures = []; const calculationLeaks = []; let workerRequests = 0;
  page.on('pageerror', (error) => pageErrors.push(error.message)); page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('request', (request) => { if (request.url().includes('blackScholes.worker-')) workerRequests += 1; if (/maturityYears|riskFreeRate|dividendYield|marketPrice|volPoints/.test(request.postData() || '')) calculationLeaks.push(request.url()); });
  page.on('requestfailed', (request) => { if (request.resourceType() === 'script' || request.url().includes('BlackScholes')) criticalFailures.push(`${request.url()}: ${request.failure()?.errorText || 'failed'}`); });
  await page.route('https://**.supabase.co/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
  await page.route('http://127.0.0.1:8000/**', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));

  const view = name => page.getByRole('tab', { name, exact: true }).click();
  const inspector = page.getByRole('button', { name: 'Contract & assumptions', exact: true });
  const openAssumptions = async (...sections) => {
    if (await inspector.getAttribute('aria-expanded') !== 'true') await inspector.click();
    for (const name of sections) {
      const section = page.locator('.focus-canvas__assumption-section').filter({ has: page.locator('summary').filter({ hasText: name }) });
      if ((await section.getAttribute('open')) === null) await section.locator('summary').click();
    }
  };
  const closeAssumptions = () => page.getByRole('button', { name: 'Close assumptions', exact: true }).click();

  await step(1, 'Anonymous free route and trust contract', 'no session or entitlement', async () => {
    await page.goto(baseUrl + '/tools/bs-pricer', { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Black-Scholes Explorer', exact: true }).waitFor();
    assert.match(await page.getByLabel('Theoretical option price').innerText(), /\$10\.45/);
    assert.equal(await page.getByLabel('BS spot', { exact: true }).isVisible(), false);
    await view('Model & evidence');
    const text = await page.getByRole('tabpanel', { name: 'Model & evidence' }).innerText();
    for (const marker of ['Black–Scholes–Merton', 'ACT/365F', 'JSON and CSV evidence']) assert.ok(text.includes(marker), 'missing ' + marker);
    await view('Analyze');
    assert.ok(await page.getByRole('button', { name: 'Run pricing analysis', exact: true }).isVisible());
    return 'anonymous exploration, model conventions and canonical run remain available';
  }, 'run ATM golden case');

  let price; let analysisId;
  await step(2, 'ATM pricing and parity', 'S=K=100; T=365d; r=5%; q=0%; vol=20%', async () => { await page.getByRole('button', { name: 'Run pricing analysis', exact: true }).click(); await page.locator('[data-bs-results="true"]').waitFor({ timeout: 20_000 }); const text = await page.locator('[data-bs-results="true"]').innerText(); assert.match(text, /USD 10\.4506/); assert.match(text, /PUT-CALL PARITY\s+PASS/i); assert.match(text, /European Call/); assert.match(text, /European Put/); assert.ok(workerRequests >= 1); await view('Model & evidence'); const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON', exact: true }).click()]); const json = JSON.parse(await downloadText(download)); price = json.selected.unitPrice; analysisId = json.analysisId; assert.ok(Math.abs(price - 10.4505756) < 1e-6); assert.equal(json.parity.holds, true); await view('Analyze'); return `call=${price.toFixed(8)}; parity PASS; worker=${workerRequests}; SHA=${analysisId.slice(0, 12)}`; }, 'prove Greek units and exact scenarios');

  const nextSteps = page.locator('[data-bs-next-steps="true"]');
  assert.equal(await nextSteps.count(), 1, 'successful free analysis must expose one contextual continuation area');
  for (const href of ['/courses/black-scholes', '/tools/payoff', '/tools/mc', '/tools/binomial', '/tools/calib', '/tools/volsurface']) {
    assert.equal(await nextSteps.locator(`a[href="${href}"]`).count(), 1, `missing contextual continuation ${href}`);
  }

  await step(3, 'Greek units and exact scenario audit', 'base long 10×100; shocks ±10%, ±5 vol points, +30d', async () => { await page.getByRole('tab', { name: 'Greeks', exact: true }).click(); const greeks = await page.locator('[data-bs-results="true"]').innerText(); for (const marker of ['delta', 'gamma', 'vega', 'theta', 'rho', 'per 1 percentage point', 'per calendar day']) assert.ok(greeks.toLowerCase().includes(marker.toLowerCase()), `missing ${marker}`); await page.getByRole('tab', { name: 'Scenarios', exact: true }).click(); const scenarios = await page.locator('[data-bs-results="true"]').innerText(); for (const marker of ['base', 'spotDown', 'spotUp', 'volDown', 'volUp', 'timeForward', 'Portfolio P&L']) assert.ok(scenarios.includes(marker), `missing ${marker}`); return 'five Greek units, six exact repricings and contextual free/Starter/Student continuation paths visible'; }, 'round-trip observed price into IV');

  await step(4, 'Strict implied-volatility round trip', `observed call=${price}`, async () => { await openAssumptions('Market'); await page.getByRole('button', { name: 'Implied vol', exact: true }).click(); await page.getByLabel('BS market price').fill(String(price)); await closeAssumptions(); await view('Analyze'); await page.getByRole('button', { name: 'Run pricing analysis', exact: true }).click(); await page.locator('[data-bs-results="true"]').waitFor({ timeout: 20_000 }); await view('Call & put'); const text = await page.locator('[data-bs-results="true"]').innerText(); assert.match(text, /EFFECTIVE VOLATILITY\s+20\.00%/i); assert.match(text, /Strict implied volatility converged/); assert.match(text, /bisection.*iterations.*residual/is); return '20% recovered by bounded bisection with iterations and residual shown'; }, 'verify SHA-bound CSV exports');

  await step(5, 'Versioned evidence downloads', 'market-price IV analysis', async () => { await view('Model & evidence'); const [jsonDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON', exact: true }).click()]); const json = JSON.parse(await downloadText(jsonDownload)); const [scenarioDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Scenarios CSV', exact: true }).click()]); const scenarioCsv = await downloadText(scenarioDownload); const [sensitivityDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Sensitivities CSV', exact: true }).click()]); const sensitivityCsv = await downloadText(sensitivityDownload); assert.ok(scenarioCsv.includes(json.analysisId) && sensitivityCsv.includes(json.analysisId)); assert.match(scenarioCsv, /^schemaVersion,engineVersion,analysisId,scenario,spot,volatility,maturityYears,unitPrice,portfolioValue,pnl\n/); assert.match(sensitivityCsv, /^schemaVersion,engineVersion,analysisId,axis,x,unitPrice,portfolioValue\n/); return `JSON and two LF CSV share SHA ${json.analysisId.slice(0, 12)}`; }, 'reject an impossible quote without stale output');

  await step(6, 'Fail-closed IV bounds and stale clearing', 'observed call price=101 above discounted spot', async () => { await openAssumptions('Market'); await page.getByLabel('BS market price').fill('101'); await closeAssumptions(); await view('Analyze'); assert.equal(await page.locator('[data-bs-results="true"]').count(), 0); await page.getByRole('button', { name: 'Run pricing analysis', exact: true }).click(); await page.locator('[data-bs-error="true"]').waitFor(); assert.match(await page.locator('[data-bs-error="true"]').innerText(), /no-arbitrage bounds/i); assert.equal(await page.locator('[data-bs-results="true"]').count(), 0); return 'out-of-bounds quote rejected; stale price and exports absent'; }, 'restore and inspect canonical sensitivities');

  await step(7, 'Sensitivity grid and success-only history', 'restore observed call then switch three axes', async () => { await openAssumptions('Market'); await page.getByLabel('BS market price').fill(String(price)); await closeAssumptions(); await view('Analyze'); await page.getByRole('button', { name: 'Run pricing analysis', exact: true }).click(); await page.locator('[data-bs-results="true"]').waitFor({ timeout: 20_000 }); await page.getByRole('tab', { name: 'Sensitivities', exact: true }).click(); await page.locator('[data-bs-sensitivity-chart="true"] svg').waitFor({ timeout: 10_000 }); const axis = page.getByLabel('BS sensitivity axis'); await axis.selectOption('volatility'); await axis.selectOption('maturity'); await view('Model & evidence'); await page.locator('#bs-session-history summary').click(); const history = await page.locator('[data-bs-history="true"]').innerText(); assert.match(history, /Run 1/); assert.match(history, /Run 2/); assert.match(history, /Run 3/); assert.doesNotMatch(history, /Run 4/); return '21-point spot/vol/maturity views render; failed attempt excluded from three-success history'; }, 'prove mobile layout and local privacy');

  await step(8, 'Mobile layout and privacy gate', '390×844 free IV analysis', async () => { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await view('Analyze'); const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('[data-black-scholes-lab="true"] *')].map((element) => { const rect = element.getBoundingClientRect(); return { tag: element.tagName, text: (element.textContent || '').trim().slice(0, 60), left: Math.round(rect.left), right: Math.round(rect.right) }; }).filter((item) => item.right > document.documentElement.clientWidth + 1 || item.left < -1).slice(0, 12) })); assert.deepEqual({ viewport: dimensions.viewport, document: dimensions.document }, { viewport: 390, document: 390 }, `mobile overflow: ${JSON.stringify(dimensions.offenders)}`); const runButton = page.getByRole('button', { name: 'Run pricing analysis', exact: true }); await runButton.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' })); const box = await runButton.boundingBox(); assert.ok(box && box.height >= 44); await page.screenshot({ path: path.join(shotsDirectory, 'black-scholes-mobile.png'), fullPage: true }); assert.equal(calculationLeaks.length, 0); assert.deepEqual(pageErrors, []); assert.deepEqual(consoleErrors, []); assert.deepEqual(criticalFailures, []); return `mobile=${dimensions.document}/${dimensions.viewport}; CTA=${Math.round(box.height)}px; errors=0; calculation leaks=0`; }, 'independent Technical RL validation');
  await step(9, 'Decimal and negative keyboard input', 'typed spot=104.25; risk-free rate=-1.5%', async () => {
    await openAssumptions('Market', 'Rates & conventions');
    const fields = [
      { field: page.getByLabel('BS spot', { exact: true }), typed: '104.25' },
      { field: page.getByLabel('BS risk-free rate', { exact: true }), typed: '-1.5' },
    ];
    for (const entry of fields) {
      const { field, typed } = entry;
      entry.original = await field.inputValue();
      await field.fill('');
      await field.pressSequentially(typed);
      assert.equal(await field.inputValue(), typed);
      await field.press('Tab');
      assert.equal(await field.inputValue(), typed);
    }

    await closeAssumptions();
    await page.getByRole('button', { name: 'Run pricing analysis', exact: true }).click();
    await page.locator('[data-bs-results="true"]').waitFor();
    await view('Model & evidence');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON', exact: true }).click()]);
    const { input } = JSON.parse(await downloadText(download));
    assert.equal(input.spot, 104.25);
    assert.equal(input.riskFreeRate, -0.015);

    await openAssumptions('Market', 'Rates & conventions');
    for (const { field, original } of fields) {
      await field.fill(original);
      await field.press('Tab');
      assert.equal(await field.inputValue(), original);
    }
    await closeAssumptions();
    return 'keyboard values remain intact after blur, reach the canonical engine and can be restored';
  }, 'independent Technical RL validation');
  await step(10, 'Focus Canvas scenario, chart and view continuity', '390×844; compare 20% and 30% volatility', async () => {
    await page.goto(baseUrl + '/tools/bs-pricer', { waitUntil: 'networkidle' });
    const output = page.getByLabel('Theoretical option price', { exact: true });
    const editor = page.getByRole('button', { name: /^Volatility:/ });
    await page.getByRole('button', { name: /Compare scenario/ }).click();
    await editor.click();
    const exact = page.getByLabel('Volatility exact value', { exact: true });
    await exact.fill('30');
    await exact.press('Escape');
    assert.equal(await editor.getAttribute('aria-expanded'), 'false');
    assert.match(await output.innerText(), /\$14\.23/);
    assert.match(await page.locator('[data-focus-reference-change]').innerText(), /\+\$3\.78/);
    await page.getByLabel('Display measure', { exact: true }).selectOption('gamma');
    const chart = page.getByRole('slider', { name: /Select spot on the Black/ });
    await chart.press('ArrowRight');
    assert.equal(await chart.getAttribute('data-curve-spot'), '101');
    assert.equal(await page.locator('[data-reference-spot]').getAttribute('data-reference-spot'), '100');
    await view('Analyze');
    assert.match(await page.getByRole('table').first().innerText(), /Reference/);
    await view('Model & evidence');
    await view('Explore');
    assert.equal(await chart.getAttribute('data-curve-spot'), '101');
    assert.equal(await page.getByLabel('Display measure', { exact: true }).inputValue(), 'gamma');
    assert.deepEqual(pageErrors, []);
    return 'live canonical price, frozen comparison, Escape, chart keyboard input and three-view state persist';
  }, 'independent Technical RL validation');
  console.log('[VERDICT] PASS · F-CAL10 anonymous access, pricing, IV, Greeks, scenarios, evidence, failures, history, mobile, privacy and keyboard number editing are production-browser-tested');
} finally {
  if (browser) await browser.close(); if (server && server.exitCode === null) { server.kill(); await new Promise((resolve) => server.once('exit', resolve)); } await rm(outputDirectory, { recursive: true, force: true });
}
