import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const base = process.env.TPL_LOCAL_TEST_URL || 'http://127.0.0.1:5173';
const output = path.resolve(process.env.TPL_INTERVIEW_EVIDENCE_DIR || '../../reports/interview-lab-2026-11-14/technical-browser');
const caseIds = ['call-quote', 'dividend-parity', 'delta-hedge', 'gamma-vega', 'time-rates', 'quote-memo', 'rates-zero', 'risk-var'];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const checks = [], errors = [], external = [];
const contexts = [];
const check = (label, value = true) => { assert.ok(value, label); checks.push(label); console.log(`PASS ${label}`); };
async function context(role, width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 1000 }, reducedMotion: 'reduce', acceptDownloads: true });
  contexts.push(ctx);
  await ctx.addInitScript(role => localStorage.setItem('tpl.localPreview.role.v1', role), role);
  await ctx.route(/https:\/\/(?:[^/]+\.supabase\.co|tpl-api\.optiquant-ia\.com)\//, route => { external.push(route.request().url()); return route.abort(); });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
  return { ctx, page };
}
async function openCase(page, id, variant = 'primary') {
  await page.goto(`${base}/interview/${id}?variant=${variant}`);
  await prepareAnswerForm(page, id, variant);
}
async function prepareAnswerForm(page, id, variant = 'primary') {
  await page.locator(`.il-case-heading[data-case="${id}"][data-variant="${variant}"]`).waitFor({timeout:60000});
  await page.locator('.il-answer-form,.il-feedback').first().waitFor({ timeout: 60000 });
  if (await page.locator('.il-feedback').count()) await page.locator('.il-retry').click();
  await page.locator('.il-answer-form').waitFor();
}
const answerForm = page => page.locator('.il-answer-form');
const deskBrief = page => page.getByRole('region', { name: 'Desk Brief', exact: true });
const visibleBriefInputs = brief => brief.locator('dt:visible').evaluateAll(terms => Object.fromEntries(
  terms.map(term => [
    (term.querySelector('.il-sr-only') || term).textContent.trim(),
    term.parentElement.querySelector('dd').textContent.trim(),
  ]),
));
const deskToolsToggle = page => page.getByRole('button', { name: 'Use the desk tools', exact: true, includeHidden: true });
const deskToolsPanel = page => page.getByRole('dialog', { name: 'Desk tools', exact: true });
async function expectOpenDeskTools(page) {
  const panel = deskToolsPanel(page);
  await panel.waitFor();
  await deskToolsToggle(page).and(page.locator('[aria-expanded="true"]')).waitFor();
  return panel;
}
async function openDeskTools(page) {
  await deskToolsToggle(page).click();
  return expectOpenDeskTools(page);
}
async function expectClosedDeskTools(page, restoreFocus = false) {
  await deskToolsPanel(page).waitFor({ state: 'hidden' });
  const toggle = deskToolsToggle(page);
  await toggle.and(page.locator('[aria-expanded="false"]')).waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.getByRole('region', { name: 'Working tools', exact: true }).count(), 0);
  await answerForm(page).waitFor();
  if (restoreFocus) await toggle.and(page.locator(':focus')).waitFor();
}
const answerTop = page => answerForm(page).evaluate(async element => {
  await document.fonts.ready;
  return element.getBoundingClientRect().top + window.scrollY;
});
async function selectReasoningText(reasoning, text) {
  await reasoning.evaluate((element, selected) => {
    const start = element.value.indexOf(selected);
    if (start < 0) throw new Error(`Cannot select missing reasoning text: ${selected}`);
    element.focus();
    element.setSelectionRange(start, start + selected.length);
  }, text);
}
async function fill(page, values) {
  const inputs = page.locator('.il-question input');
  assert.equal(await inputs.count(), values.length);
  for (let i = 0; i < values.length; i++) await inputs.nth(i).fill(String(values[i]));
  await page.getByLabel('Your reasoning', { exact: true }).fill('I used European Black-Scholes with continuous rates and dividend yield. The delta sign determines the stock hedge. Constant volatility and transaction costs limit its practical use.');
}
async function localApi(page, route, method = 'GET', body) {
  return page.evaluate(async ({ route, method, body }) => {
    const { session } = await fetch('/__dev/session?role=learner').then(r => r.json());
    const response = await fetch(`/__dev/api${route}`, { method, headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: response.headers.get('content-type')?.includes('application/json') ? await response.json() : null };
  }, { route, method, body });
}
try {
  const { page: visitor } = await context('visitor', 390);
  let previewSubmissions = 0;
  visitor.on('request', request => {
    if (request.method() === 'POST' && /\/interview\/(?:preview\/check|attempts)$/.test(new URL(request.url()).pathname)) previewSubmissions += 1;
  });
  await openCase(visitor, 'call-quote');
  check('public case asks for answers before showing a correction', await visitor.locator('.il-feedback').count() === 0 && await visitor.locator('.il-question input').count() === 2);
  const caseResponse = await visitor.request.get(`${base}/__dev/api/interview/cases/call-quote?variant=primary`);
  assert.equal(caseResponse.status(), 200);
  const callCase = await caseResponse.json();
  const brief = deskBrief(visitor);
  await brief.waitFor();
  assert.equal(await brief.getAttribute('id'), 'il-ticket-content');
  const assignment = brief.getByRole('region', { name: 'Your assignment', exact: true });
  const assignmentText = (await assignment.locator('p:visible').allTextContents()).join(' ');
  check('Desk Brief presents the original assignment and replaces the Market ticket heading',
    await assignment.getByRole('heading', { name: 'Your assignment', exact: true, includeHidden: true }).count() === 1 &&
    assignmentText === callCase.brief &&
    await visitor.getByRole('heading', { name: 'Market ticket', exact: true, includeHidden: true }).count() === 0 &&
    await visitor.getByRole('heading', { name: 'What this tests', exact: true, includeHidden: true }).count() === 1);
  const { ticket } = callCase;
  const renderedInputs = await visibleBriefInputs(brief);
  const canonicalInputs = {
    Spot: `${ticket.spot} ${ticket.currency}`,
    Strike: `${ticket.strike} ${ticket.currency}`,
    'Annual volatility': `${100 * ticket.volatility}%`,
    Maturity: `${ticket.maturityYears} ${ticket.maturityYears === 1 ? 'year' : 'years'}`,
    'Risk-free rate': `${100 * ticket.riskFreeRate}%`,
    'Dividend yield': `${100 * ticket.dividendYield}%`,
  };
  for (const [label, value] of Object.entries(canonicalInputs)) {
    assert.equal(renderedInputs[label], value, label);
  }
  check('Desk Brief renders the canonical European call inputs before correction', ticket.optionType === 'call' &&
    await visitor.getByRole('heading', { level: 1, name: 'Price a European call.', exact: true }).isVisible() &&
    await brief.getByText('Black–Scholes (European call)', { exact: false }).isVisible() &&
    await visitor.getByText(/10\.4506/).count() === 0);
  const conventions = brief.getByText('Conventions and model assumptions', { exact: true });
  await conventions.click();
  for (const assumption of callCase.assumptions) await brief.getByText(assumption, { exact: true }).waitFor();
  await conventions.click();
  check('Desk Brief retains the case model conventions in its disclosure');
  await expectClosedDeskTools(visitor);
  const initialAnalysisTop = await answerTop(visitor);
  check('the mobile analysis form is present before the tools are opened');
  const [mobileBriefBounds, mobileAnswerBounds] = await Promise.all([brief.boundingBox(), answerForm(visitor).boundingBox()]);
  check('Desk Brief remains visible above the mobile analysis with tools closed',
    mobileBriefBounds && mobileAnswerBounds && mobileBriefBounds.y + mobileBriefBounds.height <= mobileAnswerBounds.y + 1);
  const panel = await openDeskTools(visitor);
  const tools = panel.getByRole('region', {name:'Working tools', exact:true});
  await tools.waitFor();
  assert.equal(await tools.getByRole('tablist', { name: 'Working tool', exact: true }).getByRole('tab').count(), 3);
  const modelTab = tools.getByRole('tab', {name:'Black–Scholes', exact:true});
  check('the optional workbench opens with independent empty inputs', await modelTab.getAttribute('aria-selected') === 'true' &&
    await tools.getByLabel('Working tools Spot', {exact:true}).inputValue() === '' &&
    await tools.evaluate(region => !region.closest('details')) &&
    await tools.locator('[data-illustrative="true"] svg').isVisible() &&
    await tools.getByLabel('Live option premium', {exact:true}).getAttribute('data-model-value') === '' &&
    await tools.getByLabel('Live delta', {exact:true}).getAttribute('data-secondary-value') === '');
  const premium = tools.getByLabel('Live option premium', {exact:true});
  await tools.getByRole('button', {name:'Load an illustrative example', exact:true}).click();
  const beforeSpotChange = Number(await premium.getAttribute('data-model-value'));
  assert.ok(beforeSpotChange > 0);
  await tools.getByLabel('Working tools Spot', {exact:true}).fill('112');
  const delta = Number(await tools.getByLabel('Live delta', { exact: true }).getAttribute('data-delta-value'));
  check('the pricing tab updates premium and delta immediately',
    Number(await premium.getAttribute('data-model-value')) > beforeSpotChange && delta > 0 && delta < 1);
  await tools.getByRole('tab', { name: 'Greeks', exact: true }).click();
  const curve = tools.getByRole('group', {name:'Inspect the sensitivity curve', exact:true});
  await curve.waitFor();
  await curve.focus();
  await curve.press('ArrowRight');
  check('the Greeks tab offers keyboard-readable curve data and the formulas tab',
    await tools.getByText('Inspecting curve', {exact:true}).isVisible() && await tools.getByRole('tab', { name: 'Formulas', exact: true }).isVisible() &&
    await tools.getByRole('region', {name:'Sensitivity data'}).getByRole('row').count() === 42);
  await visitor.screenshot({ path: path.join(output, 'workbench-390.png') });
  const calculatorToggle = tools.getByRole('button', { name: 'Open calculator', exact: true });
  await calculatorToggle.click();
  const calculator = tools.getByRole('region', { name: 'Calculator', exact: true });
  await calculator.waitFor();
  assert.equal(await calculatorToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await calculatorToggle.getAttribute('aria-controls'), await calculator.getAttribute('id'));
  const operandA = calculator.getByLabel('Working tools a', {exact:true});
  const operandB = calculator.getByLabel('Working tools b', {exact:true});
  await operandA.waitFor();
  check('scratch calculator is independent of the live model', await operandA.inputValue() === '' && await operandB.inputValue() === '');
  await operandA.fill('2.5');
  await operandB.fill('3.25');
  await calculator.getByRole('button', {name:'Calculate', exact:true}).click();
  await calculator.getByLabel('Calculator result', {exact:true}).waitFor();
  check('manual tools calculate without populating the answer or revealing a correction',
    await calculator.getByLabel('Calculator result', {exact:true}).textContent() === '5.75' &&
    (await visitor.locator('.il-question input').evaluateAll(inputs => inputs.every(input => input.value === ''))) &&
    await visitor.locator('.il-feedback').count() === 0);
  await operandB.focus();
  await visitor.keyboard.press('Escape');
  await expectClosedDeskTools(visitor, true);
  check('Escape closes mobile tools and restores focus without moving the analysis', Math.abs(await answerTop(visitor) - initialAnalysisTop) <= 2);
  check('submission requires a numerical attempt and reasoning', await visitor.getByRole('button', { name: 'Submit & check my answer' }).isDisabled());
  const draftValue = visitor.locator('.il-question input').first();
  const draftReasoning = visitor.getByLabel('Your reasoning', { exact: true });
  const draftText = 'The units and the signed exposure guide the interpretation of this price. I checked \\Delta.';
  await draftValue.fill('10.45');
  await draftReasoning.fill(draftText);
  await openDeskTools(visitor);
  await calculator.waitFor();
  assert.equal(await calculatorToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await operandA.inputValue(), '2.5');
  assert.equal(await operandB.inputValue(), '3.25');
  await calculator.getByRole('button', { name: /Back to pricing tools$/ }).click();
  await modelTab.click();
  assert.equal(await tools.getByLabel('Working tools Spot', { exact: true }).inputValue(), '112');
  await panel.getByRole('button', { name: 'Close tools', exact: true }).click();
  await expectClosedDeskTools(visitor, true);
  check('reopening preserves the active calculator, model hypotheses, and analysis draft',
    await draftValue.inputValue() === '10.45' && await draftReasoning.inputValue() === draftText &&
    Math.abs(await answerTop(visitor) - initialAnalysisTop) <= 2 && await visitor.locator('.il-feedback').count() === 0);
  await selectReasoningText(draftReasoning, 'The units');
  await answerForm(visitor).getByRole('button', { name: 'Bold', exact: true }).click();
  assert.equal(await draftReasoning.inputValue(), draftText.replace('The units', '**The units**'));
  await selectReasoningText(draftReasoning, '\\Delta');
  await answerForm(visitor).getByRole('button', { name: 'Insert LaTeX', exact: true }).click();
  const formattedDraft = await draftReasoning.inputValue();
  assert.match(formattedDraft, /\*\*The units\*\*/);
  assert.match(formattedDraft, /\$\s*\\Delta\s*\$/);
  assert.equal(await draftReasoning.getAttribute('maxlength'), '5000');
  check('reasoning controls insert Markdown and inline LaTeX into the selected text');
  const previewToggle = answerForm(visitor).getByRole('button', { name: 'Preview reasoning', exact: true });
  await previewToggle.click();
  const preview = answerForm(visitor).getByRole('region', { name: 'Reasoning preview', exact: true });
  await preview.locator('.katex').waitFor();
  check('the reasoning preview renders bold text and actual math', await preview.locator('strong').filter({ hasText: /^The units$/ }).isVisible());
  await previewToggle.click();

  await answerForm(visitor).getByRole('button', { name: 'Save draft', exact: true }).click();
  await visitor.getByText('Draft saved on this device.', { exact: true }).waitFor();
  assert.equal(previewSubmissions, 0);
  await visitor.reload();
  await prepareAnswerForm(visitor, 'call-quote');
  await expectClosedDeskTools(visitor);
  check('saving a draft preserves the number and formatted reasoning after reloading without sending an answer',
    await draftValue.inputValue() === '10.45' && await draftReasoning.inputValue() === formattedDraft && previewSubmissions === 0);
  await fill(visitor, [10.4506, .636831]);
  const previewCheck = visitor.waitForResponse(response => response.url().endsWith('/interview/preview/check') && response.request().method() === 'POST');
  await visitor.getByRole('button', { name: 'Submit & check my answer' }).click();
  const previewResponse = await previewCheck;
  assert.equal(previewResponse.status(), 200);
  const previewAttempt = (await previewResponse.json()).attempt;
  const canonicalPremium = previewAttempt.feedback.checks.find(item => item.id === 'price');
  assert.ok(canonicalPremium?.passed && Math.abs(canonicalPremium.expected - 10.450583572185565) < 1e-5);
  await visitor.locator('[data-interview-feedback]').waitFor();
  check('anonymous calculation checks the actual submitted numbers', (await visitor.locator('.il-feedback').innerText()).includes('Your numerical answer checks out.'));
  check('anonymous result is explicitly unsaved', (await visitor.locator('.il-feedback').innerText()).includes('not saved to an account'));
  await visitor.screenshot({ path: path.join(output, 'public-correction-390.png'), fullPage: true });
  await visitor.goto(`${base}/interview/dividend-parity`);
  await visitor.locator('.il-unavailable').waitFor();
  check('later cases require signed access with a useful free-case route', await visitor.getByRole('link', { name: 'Try the free case', exact: true }).count() === 1);
  let serviceUnavailable = true;
  await visitor.route('**/__dev/api/interview/cases/call-quote?variant=primary', route => serviceUnavailable ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"temporarily unavailable"}' }) : route.continue());
  await visitor.goto(`${base}/interview/call-quote`);
  await visitor.getByRole('button', { name: 'Retry practice', exact: true }).waitFor();
  check('temporary service failure is distinct from an account requirement', (await visitor.locator('.il-unavailable h1').innerText()).includes('This case could not be opened'));
  serviceUnavailable = false;
  await visitor.getByRole('button', { name: 'Retry practice', exact: true }).click();
  await visitor.locator('.il-answer-form').waitFor();
  check('temporary task failure recovers through the visible retry action');

  const { page: narrow } = await context('visitor', 320);
  await openCase(narrow, 'call-quote');
  await expectClosedDeskTools(narrow);
  const narrowAnswerTop = await answerTop(narrow);
  const narrowPanel = await openDeskTools(narrow);
  await narrowPanel.getByRole('region', { name: 'Working tools', exact: true }).waitFor();
  assert.ok(await narrowPanel.evaluate(dialog => dialog.matches(':modal')));
  const narrowBounds = await narrowPanel.boundingBox();
  assert.ok(narrowBounds && narrowBounds.x >= -1 && narrowBounds.x + narrowBounds.width <= 321);
  assert.ok(await narrow.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await narrow.screenshot({ path: path.join(output, 'workbench-320.png') });
  await narrowPanel.getByRole('button', { name: 'Close tools', exact: true }).click();
  await expectClosedDeskTools(narrow, true);
  check('320px keeps tools inside the viewport and the analysis in place', Math.abs(await answerTop(narrow) - narrowAnswerTop) <= 2);

  const { page: desktop } = await context('visitor', 1440);
  await openCase(desktop, 'call-quote');
  const desktopPanel = await expectOpenDeskTools(desktop);
  const desktopTools = desktopPanel.getByRole('region', { name: 'Working tools', exact: true });
  await desktopTools.waitFor();
  check('the default desktop dock starts with independent assumptions and an empty premium',
    await desktopTools.getByLabel('Working tools Spot', { exact: true }).inputValue() === '' &&
    await desktopTools.getByLabel('Live option premium', { exact: true }).getAttribute('data-model-value') === '');
  const [analysisBounds, toolBounds, briefBounds] = await Promise.all([answerForm(desktop).boundingBox(), desktopPanel.boundingBox(), deskBrief(desktop).boundingBox()]);
  check('1440px opens the dock on the right by default while Desk Brief and the analysis remain visible',
    analysisBounds && toolBounds && analysisBounds.x + analysisBounds.width <= toolBounds.x + 1 &&
    Math.max(analysisBounds.y, toolBounds.y, 0) < Math.min(analysisBounds.y + analysisBounds.height, toolBounds.y + toolBounds.height, 1000) &&
    briefBounds && briefBounds.y + briefBounds.height <= analysisBounds.y + 1 &&
    await desktopPanel.evaluate(dialog => !dialog.matches(':modal')) &&
    await desktop.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await desktop.screenshot({ path: path.join(output, 'workbench-1440.png') });
  await desktopPanel.getByRole('button', { name: 'Close tools', exact: true }).focus();
  await desktop.keyboard.press('Escape');
  await expectClosedDeskTools(desktop, true);

  const { page } = await context('learner');
  await page.goto(`${base}/interview`);
  await page.locator('.il-path-row').last().waitFor({ timeout: 60000 });
  check('verified non-admin sees the eight cases across three desk groups', await page.locator('.il-path-row').count() === caseIds.length &&
    await page.getByRole('navigation', {name:'Interview desks'}).getByRole('link').count() === 3);
  check('Interview Lab offers the generator separately, including the established Rates brief',
    await page.getByRole('link', {name:'Create a custom exercise', exact:true}).getAttribute('href') === '/exercises#exercise-generator' &&
    await page.getByRole('link', {name:'Create a case for Rates', exact:true}).getAttribute('href') === '/exercises?desk=rates#exercise-generator');
  await page.getByText('Plan your preparation', {exact:true}).click();
  await page.getByLabel('Target role', { exact: true }).selectOption('structuring');
  await page.getByLabel('Time per session', { exact: true }).selectOption('45');
  await page.getByRole('button', { name: 'Save my plan', exact: true }).click();
  await page.getByText('Your plan is saved.', { exact: false }).waitFor();
  check('role and available-time plan are persisted', (await localApi(page, '/interview/state')).data.onboarding.minutes_per_session === 45);
  const initial = (await localApi(page, '/interview/state')).data;
  await openCase(page, 'call-quote');
  await fill(page, [10.4506, .636831]);
  const posted = page.waitForResponse(r => r.url().endsWith('/interview/attempts') && r.request().method() === 'POST');
  await page.getByRole('button', { name: /Submit.*(answer|retry)/ }).click();
  const response = await posted; assert.equal(response.status(), 200);
  const saved = (await response.json()).attempt;
  const requestBody = response.request().postDataJSON();
  await page.locator('[data-interview-feedback]').waitFor();
  check('signed non-admin submits a real private attempt and receives computed feedback', saved.persisted === true && saved.numerical_pass === true);
  const duplicate = await localApi(page, '/interview/attempts', 'POST', requestBody);
  check('network replay is idempotent and keeps the original attempt', duplicate.status === 200 && duplicate.data.attempt.id === saved.id);
  for (const checkbox of await page.locator('.il-review input[type="checkbox"]').all()) await checkbox.check();
  await page.locator('.il-review textarea').fill('Next time I will explain why a long call requires a short stock hedge and distinguish delta from a profit probability.');
  await page.getByRole('button', { name: 'Save self-review', exact: true }).click();
  await page.getByRole('button', { name: 'Self-review saved', exact: false }).waitFor();
  check('written reasoning has a separate self-review rather than an invented AI grade', (await localApi(page, '/interview/state')).data.metrics.reasoning_reviews >= 1);
  await page.getByRole('link', { name: 'Try the transfer case', exact: false }).click();
  await prepareAnswerForm(page, 'call-quote', 'transfer');
  check('transfer changes call to put rather than only changing numbers', (await page.locator('.il-case-heading').innerText()).includes('put'));
  await fill(page, [5.573526, -.363169]);
  await page.getByRole('button', { name: /Submit.*(answer|retry)/ }).click();
  await page.locator('[data-interview-feedback]').waitFor();
  check('transfer calculation correctly checks the negative put delta', (await page.locator('.il-feedback').innerText()).includes('Your numerical answer checks out.'));
  const beforeReload = (await localApi(page, '/interview/state')).data;
  check('attempt history grows without replacing older work', beforeReload.attempts.length === initial.attempts.length + 2);
  check('paid legacy content remains protected for the free learner', (await localApi(page, '/courses/greeks/script')).status === 403);

  const trackedTransfer = page.waitForResponse(response => {
    if (!response.url().endsWith('/interview/session') || response.request().method() !== 'POST') return false;
    const session = response.request().postDataJSON();
    return session.case_id === 'delta-hedge' && session.variant === 'transfer' && session.active_seconds === 0;
  });
  await openCase(page, 'delta-hedge', 'transfer');
  assert.equal((await trackedTransfer).status(), 200);
  const taskResponse = await localApi(page, '/interview/cases/delta-hedge?variant=transfer');
  const market = taskResponse.data.ticket;
  await page.getByRole('link', { name: 'Open the pricing tool', exact: false }).click();
  await page.getByLabel('BS spot', { exact: true }).waitFor();
  check('case-to-tool link preserves spot, position and annual volatility', Number(await page.getByLabel('BS spot', { exact: true }).inputValue()) === market.spot && await page.getByLabel('BS position', { exact: true }).inputValue() === market.position && Number(await page.getByLabel('BS volatility', { exact: true }).inputValue()) === market.volatility * 100);

  const { page: fresh } = await context('learner');
  await fresh.goto(`${base}/interview`);
  await fresh.locator('.il-metrics').waitFor({ timeout: 60000 });
  const resume = fresh.getByRole('link', { name: 'Resume my case', exact: false });
  await resume.waitFor();
  check('fresh browser restores the exact server-owned case and variant', (await resume.getAttribute('href')).includes('/delta-hedge?variant=transfer'));
  const downloaded = fresh.waitForEvent('download');
  await fresh.getByRole('button', { name: 'Export my practice report', exact: false }).click();
  const download = await downloaded;
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  check('private export includes original reasoning, attempts and explicit limitations', report.attempts.some(a => a.id === saved.id && a.reasoning === saved.reasoning) && report.limitations.length >= 3 && report.metrics.certified_mastery === false);
  await fresh.screenshot({ path: path.join(output, 'path-1440.png'), fullPage: true });
  await fresh.goto(`${base}/interview/call-quote?variant=primary`);
  await fresh.locator('[data-interview-feedback]').waitFor();
  await fresh.getByText('Your submitted reasoning', {exact:true}).click();
  check('fresh browser restores the correction phase and original response', (await fresh.locator('.il-feedback').innerText()).includes(saved.reasoning) && await fresh.locator('.il-answer-form').count() === 0);
  check('Interview Lab has one main landmark', await fresh.locator('main').count() === 1);
  await fresh.locator('.il-retry').click();
  await fresh.locator('.il-answer-form').waitFor();
  check('retry is explicit and retains the previous response', Number(await fresh.locator('.il-question input').first().inputValue()) === saved.answers.price);
  for (const width of [1440, 390, 320]) {
    await fresh.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
    for (const id of caseIds) {
      const variant = width === 390 ? 'transfer' : 'primary';
      await openCase(fresh, id, variant);
      if (width === 1440) await expectOpenDeskTools(fresh);
      else await expectClosedDeskTools(fresh);
      await deskBrief(fresh).waitFor();
      assert.ok(await fresh.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${id} overflow ${width}`);
      const { data: task } = await localApi(fresh, `/interview/cases/${id}?variant=${variant}`);
      assert.equal(await fresh.locator('.il-question input').count(), task.questions.length);
      if (task.ticket_fields?.length) {
        assert.deepEqual(await visibleBriefInputs(deskBrief(fresh)), Object.fromEntries(
          task.ticket_fields.map(({ label, value, unit }) => [label, [value, unit].filter(Boolean).join(' ')]),
        ));
      }
    }
    await fresh.screenshot({ path: path.join(output, `risk-case-${width}.png`), fullPage: true });
    check(`all eight cases render and remain operable without overflow at ${width}px`);
  }
  check('no browser runtime errors', errors.length === 0);
  check('test journeys do not call external auth or provider APIs', external.length === 0);
  await writeFile(path.join(output, 'checks.json'), JSON.stringify({ verdict: 'PASS', checks, errors, externalApiCalls: external, note: 'Local signed free learner and public preview; no real purchase or hiring validation.' }, null, 2));
  console.log(`Interview browser PASS ${checks.length}/${checks.length}`);
} finally { await Promise.all(contexts.map(c => c.close())); await browser.close(); }
