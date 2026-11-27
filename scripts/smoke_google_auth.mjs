import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';

// Exercise the built app and its real Supabase client against OAuth protocol
// fixtures. Provider credentials and a real Google consent remain live checks.
const origin = 'http://127.0.0.1:4194';
const server = spawn(process.execPath, [path.resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4194', '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverError = '';
server.stderr.on('data', (chunk) => { serverError += chunk; });
let browser;
const user = {
  id: 'cd3a7a52-b09f-4ada-91f6-9bcc2bbd247d',
  email: 'google-auth-fixture@example.test',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: { full_name: 'Google Auth Fixture', plan: 'pro' },
  created_at: '2026-11-25T00:00:00Z',
};
const encoded = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken = `${encoded({ alg: 'HS256', typ: 'JWT' })}.${encoded({ sub: user.id, email: user.email, aud: user.aud, role: user.role, exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture-signature`;
const sessionFragment = new URLSearchParams({ access_token: accessToken, refresh_token: 'fixture-refresh-token', token_type: 'bearer', expires_in: '3600' });

async function ready() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Preview exited: ${serverError}`);
    try { if ((await fetch(origin)).ok) return; } catch { /* Preview is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Production preview did not start.');
}

async function createPage(result = 'success', width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const requests = [];
  const errors = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith('.supabase.co')) {
      if (url.pathname === '/auth/v1/authorize') {
        requests.push(url);
        if (result === 'waiting') return route.fulfill({ contentType: 'text/html', body: '<h1>Google consent fixture</h1>' });
        const callback = new URL(url.searchParams.get('redirect_to'));
        callback.hash = result === 'cancelled'
          ? new URLSearchParams({ error: 'access_denied', error_description: 'Untrusted provider detail' }).toString()
          : sessionFragment.toString();
        return route.fulfill({ status: 302, headers: { location: callback.href } });
      }
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: user });
      if (url.pathname.startsWith('/rest/v1/profiles')) return route.fulfill({ json: { id: user.id, email: user.email, prenom: 'Google', nom: 'Fixture', role: 'user', plan: 'pro' } });
      if (url.pathname === '/auth/v1/token') return route.fulfill({ status: 400, headers: { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'X-Supabase-Api-Version' }, json: { code: 'invalid_credentials', msg: 'Invalid login credentials' } });
      return route.fulfill({ status: 404, json: { error: 'No fixture for this authentication request.' } });
    }
    if (url.hostname === 'tpl-api.optiquant-ia.com') {
      if (url.pathname === '/billing/entitlement') return route.fulfill({ json: { active: false, plan: 'free', reachable: true } });
      return route.fulfill({ status: 503, json: { detail: 'Fixture learning service unavailable.' } });
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, requests, errors };
}

async function checkSuccess(route, expectedDestination) {
  const test = await createPage();
  try {
    await test.page.goto(origin + route);
    await test.page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    await test.page.waitForURL(origin + expectedDestination);
    assert.equal(test.requests.length, 1);
    const authorize = test.requests[0];
    assert.equal(authorize.searchParams.get('provider'), 'google');
    assert.equal(authorize.searchParams.get('prompt'), 'select_account');
    const callback = new URL(authorize.searchParams.get('redirect_to'));
    assert.equal(callback.origin, origin);
    assert.equal(callback.pathname, '/auth/callback');
    assert.equal(new URL(test.page.url()).hash, '', 'OAuth tokens must leave the address bar after session restoration');
    assert.deepEqual(test.errors, []);
    return callback;
  } finally { await test.context.close(); }
}

try {
  await ready();
  browser = await chromium.launch({ headless: true });
  const interview = await checkSuccess('/auth/login?next=interview&case=delta-hedge&variant=transfer', '/interview/delta-hedge?variant=transfer');
  assert.equal(interview.searchParams.get('case'), 'delta-hedge');
  assert.equal(interview.searchParams.get('variant'), 'transfer');
  const signup = await checkSuccess('/auth/signup?next=checkout&plan=student', '/pricing');
  assert.equal(signup.searchParams.get('plan'), 'student');
  await checkSuccess('/auth/login?next=https%3A%2F%2Fevil.example', '/dashboard');
  console.log('PASS Google OAuth session return: login, signup, interview continuity and safe fallback destination');

  const cancelled = await createPage('cancelled');
  try {
    await cancelled.page.goto(`${origin}/auth/login?next=jobs`);
    await cancelled.page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    await cancelled.page.getByRole('alert').filter({ hasText: 'Google sign-in was cancelled' }).waitFor();
    assert.equal(await cancelled.page.getByText('Untrusted provider detail', { exact: true }).count(), 0);
    assert.ok(await cancelled.page.getByRole('button', { name: 'Continue with Google', exact: true }).isEnabled());
    assert.equal(await cancelled.page.getByRole('link', { name: 'Back to login', exact: true }).getAttribute('href'), '/auth/login?next=jobs');
    assert.deepEqual(cancelled.errors, []);
  } finally { await cancelled.context.close(); }
  console.log('PASS cancelled Google consent: useful retry, email login and preserved destination');

  const unfinished = await createPage('waiting');
  try {
    await unfinished.page.goto(`${origin}/auth/login`);
    await unfinished.page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    await unfinished.page.getByRole('heading', { name: 'Google consent fixture' }).waitFor();
    await unfinished.page.goBack();
    const googleButton = unfinished.page.getByRole('button', { name: 'Continue with Google', exact: true });
    await googleButton.waitFor();
    assert.ok(await googleButton.isEnabled(), 'Browser Back from unfinished Google consent must restore the button');
    assert.deepEqual(unfinished.errors, []);
  } finally { await unfinished.context.close(); }
  console.log('PASS browser Back from Google: the original sign-in page is usable again');

  const pageTest = await createPage('success', 320);
  try {
    await pageTest.page.goto(`${origin}/auth/callback?next=interview`);
    await pageTest.page.getByRole('alert').filter({ hasText: 'Your sign-in session could not be restored' }).waitFor();
    await pageTest.page.getByRole('link', { name: 'Back to login', exact: true }).click();
    await pageTest.page.getByLabel('Email', { exact: true }).fill('email-fixture@example.test');
    await pageTest.page.getByLabel('Password', { exact: true }).fill('wrong-password');
    await pageTest.page.getByRole('button', { name: 'Log in', exact: true }).click();
    await pageTest.page.getByRole('alert').waitFor();
    assert.match(await pageTest.page.getByRole('alert').innerText(), /Email or password does not match/);
    assert.equal(await pageTest.page.getByLabel('Email', { exact: true }).inputValue(), 'email-fixture@example.test');
    assert.ok(await pageTest.page.getByRole('button', { name: 'Continue with Google', exact: true }).isEnabled());
    assert.equal(await pageTest.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    for (const route of ['/auth/forgot-password', '/auth/reset-password']) {
      await pageTest.page.goto(origin + route);
      await pageTest.page.getByRole('heading', { level: 1 }).waitFor();
      assert.equal(await pageTest.page.getByRole('button', { name: 'Continue with Google', exact: true }).count(), 0);
    }
    assert.deepEqual(pageTest.errors, []);
  } finally { await pageTest.context.close(); }
  console.log('PASS recovery and mobile regression: missing callback, existing email errors, password recovery and 320px layout');
  console.log('GOOGLE AUTH PROTOCOL PASS: built frontend with Supabase protocol fixtures; live Google provider configuration requires separate verification');
} finally {
  if (browser) await browser.close();
  server.kill();
}
