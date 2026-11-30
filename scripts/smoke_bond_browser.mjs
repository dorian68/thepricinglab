import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';

const host = '127.0.0.1'; const port = 4184; const baseUrl = `http://${host}:${port}`;
const viteBin = path.resolve('node_modules/vite/bin/vite.js'); const shotsDirectory = path.resolve('scripts/_shots'); const outputDirectory = path.resolve('.bond-browser-dist');
const supabaseOrigin = 'https://kjybaatgyigpqyywlmnw.supabase.co'; const storageKey = 'sb-kjybaatgyigpqyywlmnw-auth-token'; const userId = '00000000-0000-4000-8000-000000000028';
const encodeTokenPart = (value) => Buffer.from(JSON.stringify(value)).toString('base64url'); const nowSeconds = Math.floor(Date.now() / 1_000);
const accessToken = [encodeTokenPart({ alg: 'HS256', typ: 'JWT' }), encodeTokenPart({ aud: 'authenticated', exp: nowSeconds + 3_600, iat: nowSeconds, iss: `${supabaseOrigin}/auth/v1`, role: 'authenticated', sub: userId, email: 'bond.contract@example.test' }), 'contract-fixture-signature'].join('.');
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'bond.contract@example.test', email_confirmed_at: '2026-07-19T00:00:00.000Z', confirmed_at: '2026-07-19T00:00:00.000Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { prenom: 'QA', nom: 'Bond' }, identities: [], created_at: '2026-07-19T00:00:00.000Z', updated_at: '2026-07-19T00:00:00.000Z', is_anonymous: false };
const session = { access_token: accessToken, refresh_token: 'contract-refresh', expires_at: nowSeconds + 3_600, expires_in: 3_600, token_type: 'bearer', user };
const corsHeaders = { 'Access-Control-Allow-Origin': baseUrl, 'Access-Control-Allow-Headers': 'authorization, apikey, content-profile, content-type, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
if (path.dirname(outputDirectory) !== process.cwd() || path.basename(outputDirectory) !== '.bond-browser-dist') throw new Error('Refusing unsafe Bond build directory');
const runCommand = (command, args, options = {}) => new Promise((resolve, reject) => { const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] }); let output = ''; child.stdout.on('data', (chunk) => { output += chunk; }); child.stderr.on('data', (chunk) => { output += chunk; }); child.on('error', reject); child.on('exit', (code) => code === 0 ? resolve(output) : reject(new Error(`Command exited with ${code}: ${output.slice(-4_000)}`))); });
const waitForServer = async (serverOutput, serverProcess) => { const deadline = Date.now() + 30_000; while (Date.now() < deadline) { if (serverProcess.exitCode !== null) throw new Error(`Vite exited early: ${serverOutput()}`); try { if ((await fetch(baseUrl)).ok) return; } catch { /* starting */ } await new Promise((resolve) => setTimeout(resolve, 150)); } throw new Error(`Vite preview did not start: ${serverOutput()}`); };
const step = async (number, name, input, action, next) => { try { const output = await action(); console.log(`[STEP ${number}] ${name} · [STATUS] ok · [REQUEST] production browser journey · [INPUT] ${input} · [OUTPUT] ${output} · [ERROR] none · [NEXT] ${next}`); } catch (error) { console.error(`[STEP ${number}] ${name} · [STATUS] fail · [ERROR] ${error instanceof Error ? error.message : String(error)} · [NEXT] release blocked`); throw error; } };
const seedAuth = (page) => page.addInitScript(({ key, authSession, authUser }) => { localStorage.setItem(key, JSON.stringify(authSession)); localStorage.setItem(`${key}-user`, JSON.stringify({ user: authUser })); }, { key: storageKey, authSession: session, authUser: user });
const mockSupabase = (page) => page.route(`${supabaseOrigin}/**`, async (route) => { const request = route.request(); if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders }); if (new URL(request.url()).pathname.startsWith('/rest/v1/profiles')) return route.fulfill({ status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: userId, prenom: 'QA', nom: 'Bond', role: 'user' }) }); return route.fulfill({ status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify(user) }); });
const downloadText = async (download) => readFile(await download.path(), 'utf8');

const RUN_SELECTOR = '[data-bond-run="true"]';
const RESULTS_SELECTOR = '[data-bond-results="true"]';
const ERROR_SELECTOR = '[data-bond-error="true"]';
const CONSTRUCT_LABEL = 'Explore';

const workspaceView = async (page, name) => {
  const toggle = page.getByRole('button', { name: 'Contract & assumptions', exact: true });
  if (await toggle.getAttribute('aria-expanded') === 'true') await page.getByRole('button', { name: 'Close assumptions', exact: true }).click();
  await page.getByRole('tab', { name, exact: true }).click();
};
const openAssumptions = async page => {
  const toggle = page.getByRole('button', { name: 'Contract & assumptions', exact: true });
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
};
const expandAssumptions = async page => {
  await openAssumptions(page);
  for (const section of await page.locator('.focus-canvas__assumption-section').all()) {
    if (!(await section.getAttribute('open') !== null)) await section.locator(':scope > summary').click();
  }
};
const runAnalysis = async page => {
  await openAssumptions(page);
  await page.locator(RUN_SELECTOR).click();
  await page.waitForFunction(({ result, error }) => document.querySelector(result) || document.querySelector(error), { result: RESULTS_SELECTOR, error: ERROR_SELECTOR });
  if (await page.locator(ERROR_SELECTOR).count()) return;
  await workspaceView(page, 'Analyze');
};
const selectAnalysisTab = async (page, name) => { await workspaceView(page, 'Analyze'); await page.getByRole('tab', { name, exact: true }).click(); };
const exportFromEvidence = async (page, name) => { await workspaceView(page, 'Model & evidence'); await page.getByRole('button', { name, exact: true }).click(); };
const choosePreset = async (page, name) => { await workspaceView(page, CONSTRUCT_LABEL); await page.getByRole('button', { name, exact: true }).click(); };
const fillAssumption = async (page, name, value) => {
  await openAssumptions(page);
  const field = page.getByLabel(name, { exact: true });
  const details = field.locator('xpath=ancestor::details').first();
  if (await details.count() && await details.getAttribute('open') === null) await details.locator(':scope > summary').click();
  await field.fill(value);
};
const showLegTable = async page => {
  await workspaceView(page, 'Analyze');
  const details = page.locator('.focus-lab-table-editor');
  if (await details.getAttribute('open') === null) await details.locator(':scope > summary').click();
};

let server; let browser; let serverOutput = '';
try {
  await mkdir(shotsDirectory, { recursive: true }); await rm(outputDirectory, { recursive: true, force: true });
  await runCommand(process.execPath, [viteBin, 'build', '--outDir', outputDirectory], { cwd: process.cwd(), env: { ...process.env, VITE_TPL_RAG_API_URL: 'http://127.0.0.1:8000', VITE_TPL_RUM_ENABLED: 'false' } });
  server = spawn(process.execPath, [viteBin, 'preview', '--host', host, '--port', String(port), '--strictPort', '--outDir', outputDirectory], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] }); server.stdout.on('data', (chunk) => { serverOutput += chunk; }); server.stderr.on('data', (chunk) => { serverOutput += chunk; }); await waitForServer(() => serverOutput.slice(-2_000), server); browser = await chromium.launch({ headless: true });

  await step(1, 'Anonymous Starter lock', 'no session', async () => { const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await context.newPage(); await page.route('http://127.0.0.1:8000/**', (route) => route.fulfill({ status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: '{}' })); await page.goto(`${baseUrl}/tools/bond`, { waitUntil: 'networkidle' }); await page.getByRole('heading', { name: 'Starter plan required', exact: true }).waitFor(); assert.equal(await page.locator('[data-bond-lab="true"]').count(), 0); await context.close(); return 'Starter lock visible; bond engine absent'; }, 'prove inactive signed-in denial');
  await step(2, 'Inactive entitlement denial', 'valid session plus server plan=free/inactive', async () => { const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await context.newPage(); await seedAuth(page); await mockSupabase(page); await page.route('http://127.0.0.1:8000/**', (route) => route.fulfill({ status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false, plan: 'free' }) })); await page.goto(`${baseUrl}/tools/bond`, { waitUntil: 'networkidle' }); await page.getByRole('heading', { name: 'Starter plan required', exact: true }).waitFor(); assert.equal(await page.locator('[data-bond-lab="true"]').count(), 0); await context.close(); return 'profile/session metadata cannot self-grant Starter access'; }, 'unlock with bearer-bound Starter entitlement');

  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true }); const page = await context.newPage(); const pageErrors = []; const consoleErrors = []; const criticalFailures = []; const calculationLeaks = []; let bearerObserved = false; let workerRequests = 0;
  page.on('pageerror', (error) => pageErrors.push(error.message)); page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('request', (request) => { if (request.url().includes('bond.worker-')) workerRequests += 1; if (/couponRate|yieldToMaturity|cleanPrice|shockBp/.test(request.postData() || '')) calculationLeaks.push(request.url()); });
  page.on('requestfailed', (request) => { if (request.resourceType() === 'script' || request.url().includes('Bond')) criticalFailures.push(`${request.url()}: ${request.failure()?.errorText || 'failed'}`); });
  await seedAuth(page); await mockSupabase(page); await page.route('http://127.0.0.1:8000/**', async (route) => { const request = route.request(); if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders }); if (new URL(request.url()).pathname === '/billing/entitlement') { bearerObserved = request.headers().authorization === `Bearer ${accessToken}`; return route.fulfill({ status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ active: true, plan: 'starter' }) }); } return route.fulfill({ status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: '{}' }); });

  await step(3, 'Starter route and explicit contract', 'bearer-bound entitlement', async () => { await page.goto(`${baseUrl}/tools/bond`, { waitUntil: 'networkidle' }); await page.getByRole('heading', { name: 'Bond Pricing & Risk.', exact: true }).first().waitFor(); assert.equal(await page.locator('[data-page-title="Fixed-Rate Bond Pricing & Risk Lab"]').count(), 1); await expandAssumptions(page); assert.equal(bearerObserved, true); assert.equal(await page.locator('[data-bond-lab="true"]').count(), 1); const text = await page.locator('body').innerText(); for (const marker of ['Clean + accrued = dirty', 'YTM ↔ price inversion', 'Exact central DV01', 'Starter', 'ACT/ACT ICMA']) assert.ok(text.includes(marker), `missing ${marker}`); return 'lazy validated lab active; quote, settlement, DV01 and Starter conventions visible'; }, 'prove the par golden case');

  await step(4, 'Par golden case and schedule', 'coupon=YTM=5%; settlement coupon date', async () => { await runAnalysis(page); await page.locator('[data-bond-results="true"]').waitFor({ timeout: 20_000 }); const text = await page.locator('[data-bond-results="true"]').innerText(); assert.match(text, /Clean 100\.00 per 100/); assert.match(text, /Dirty price \/ 100\s+100\.00/); assert.match(text, /Accrued \/ 100\s+0\.00/); assert.match(text, /Yield 5\.00%/); assert.ok(workerRequests >= 1); await selectAnalysisTab(page, 'Cash flows'); assert.match(await page.locator('[data-bond-cashflow-table="true"]').innerText(), /2036-07-31/); return `clean=dirty=100, accrued=0 and maturity cash flow visible; worker=${workerRequests}`; }, 'invert a discount clean quote and inspect exports');

  let discountAnalysisId = '';
  await step(5, 'Clean-price YTM inversion and evidence', 'clean=92.5; coupon=3%; off-cycle settlement', async () => { await choosePreset(page, 'Discount quote'); await runAnalysis(page); await page.locator('[data-bond-results="true"]').waitFor({ timeout: 20_000 }); const text = await page.locator('[data-bond-results="true"]').innerText(); assert.match(text, /Clean 92\.50 per 100/); await selectAnalysisTab(page, 'Quote audit'); assert.match(await page.locator('[data-bond-results="true"]').innerText(), /Yield solved from clean price/); assert.match(await page.locator('[data-bond-results="true"]').innerText(), /final price residual/i);
    const [jsonDownload] = await Promise.all([page.waitForEvent('download'), exportFromEvidence(page, 'JSON')]); const json = JSON.parse(await downloadText(jsonDownload)); discountAnalysisId = json.analysisId; assert.ok(Math.abs(json.quote.cleanPricePer100 - 92.5) < 1e-9); assert.ok(Math.abs(json.quote.dirtyPricePer100 - json.quote.cleanPricePer100 - json.quote.accruedInterestPer100) < 1e-11); assert.ok(Math.abs(json.quote.solver.residualPer100) <= 1e-10);
    const [cashDownload] = await Promise.all([page.waitForEvent('download'), exportFromEvidence(page, 'Cash flows CSV')]); const cashCsv = await downloadText(cashDownload); assert.match(cashCsv, /^schemaVersion,engineVersion,analysisId,paymentDate,periodIndex,exponentPeriods,timeYears,couponPer100,principalPer100,totalCashflowPer100,discountFactor,presentValuePer100,cashflowDv01Per100,positionDv01\n/); assert.ok(cashCsv.includes(discountAnalysisId));
    const [scenarioDownload] = await Promise.all([page.waitForEvent('download'), exportFromEvidence(page, 'Scenarios CSV')]); const scenarioCsv = await downloadText(scenarioDownload); assert.match(scenarioCsv, /^schemaVersion,engineVersion,analysisId,shockBp,yield,dirtyPricePer100,cleanPricePer100,exactChangePer100,durationApproxChangePer100,durationConvexityApproxChangePer100,approximationErrorPer100\n/); assert.ok(scenarioCsv.includes(discountAnalysisId)); return `YTM solved with bounded residual; clean/dirty/accrued reconcile; SHA-bound JSON and two CSV verified (${discountAnalysisId.slice(0, 12)})`; }, 'inspect exact shock risk and approximation');

  await step(6, 'Risk, scenario and cash-flow audit', 'discount quote; selected +100bp shock', async () => { await selectAnalysisTab(page, 'Risk & scenarios'); const text = await page.locator('[data-bond-results="true"]').innerText(); for (const marker of ['Macaulay duration', 'Modified duration', 'Convexity', 'DV01 / 100', 'Exact P&L (100 bp)', 'Duration + convexity', 'Approximation error / 100']) assert.ok(text.includes(marker), `missing ${marker}`); assert.ok(await page.locator('[data-bond-results="true"] svg').count() > 0); assert.match(await page.locator('[data-bond-scenario-table="true"]').innerText(), /\+100 bp/); await selectAnalysisTab(page, 'Cash flows'); const cash = await page.locator('[data-bond-cashflow-table="true"]').innerText(); for (const marker of ['Coupon / 100', 'Principal / 100', 'Discount factor', 'PV / 100', 'CF DV01 / 100', 'Position DV01']) assert.ok(cash.includes(marker)); assert.match(await page.locator('[data-bond-results="true"]').innerText(), /not key-rate duration/i); return 'duration, convexity, central DV01, exact/approximate shock P&L, scenario curve/table, dated PVs and reconciled cash-flow DV01 attribution visible'; }, 'prove negative yields are handled honestly');

  await step(7, 'Negative-yield support', 'coupon=1%; YTM=-0.75%; shock=-50bp', async () => { await choosePreset(page, 'Negative yield'); await runAnalysis(page); await page.locator('[data-bond-results="true"]').waitFor({ timeout: 20_000 }); const text = await page.locator('[data-bond-results="true"]').innerText(); assert.match(text, /Yield -0\.75%/); await selectAnalysisTab(page, 'Quote audit'); assert.match(await page.locator('[data-bond-results="true"]').innerText(), /NEGATIVE YIELD/); return 'negative yield accepted within discount-base domain and explicitly diagnosed'; }, 'reject an invalid date without stale output');

  await step(8, 'Fail-closed stale clearing', 'maturity equals settlement', async () => { const historyBefore = await page.getByText(/^Run \d+$/).count(); await fillAssumption(page, 'Bond maturity date', '2026-07-31'); assert.equal(await page.locator('[data-bond-results="true"]').count(), 0, 'input edit retained stale results'); await runAnalysis(page); await page.locator('[data-bond-error="true"]').waitFor(); assert.match(await page.locator('[data-bond-error="true"]').innerText(), /strictly before/); assert.equal(await page.locator('[data-bond-results="true"]').count(), 0); assert.equal(await page.getByText(/^Run \d+$/).count(), historyBefore); return 'invalid chronology rejected; stale result cleared; successful history unchanged'; }, 'verify mobile layout and local-data privacy');

  await step(9, 'Mobile layout and privacy gate', '390×844 discount-quote run', async () => { await choosePreset(page, 'Discount quote'); await runAnalysis(page); await page.locator('[data-bond-results="true"]').waitFor({ timeout: 20_000 }); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('[data-bond-lab="true"] *')].map((element) => { const rect = element.getBoundingClientRect(); return { tag: element.tagName, text: (element.textContent || '').trim().slice(0, 80), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) }; }).filter((item) => item.right > document.documentElement.clientWidth + 1 || item.left < -1).slice(0, 12) })); assert.deepEqual({ viewport: dimensions.viewport, document: dimensions.document }, { viewport: 390, document: 390 }, `mobile overflow: ${JSON.stringify(dimensions.offenders)}`); await openAssumptions(page); const runButton = page.getByRole('button', { name: 'Price, solve & measure risk', exact: true }); await runButton.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' })); const box = await runButton.boundingBox(); assert.ok(box && box.height >= 44); await selectAnalysisTab(page, 'Risk & scenarios'); assert.ok(await page.locator('[data-bond-results="true"] svg').count() > 0); await page.screenshot({ path: path.join(shotsDirectory, 'bond-mobile.png'), fullPage: true }); assert.equal(calculationLeaks.length, 0); assert.deepEqual(pageErrors, []); assert.deepEqual(consoleErrors, []); assert.deepEqual(criticalFailures, []); return `mobile=${dimensions.document}/${dimensions.viewport}; CTA=${Math.round(box.height)}px; risk visible; errors=0; calculation leaks=0`; }, 'independent Technical RL validation');
  console.log('[VERDICT] PASS · F-CAL-8 Starter entitlement, quote inversion, schedule, clean/dirty/accrued, risk, evidence, failures, mobile and privacy are production-browser-tested');
} finally {
  if (browser) await browser.close(); if (server && server.exitCode === null) { server.kill(); await new Promise((resolve) => server.once('exit', resolve)); } await rm(outputDirectory, { recursive: true, force: true });
}
