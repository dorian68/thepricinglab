import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Production-preview UX journey. Run `npm run build` first. The browser stays
// anonymous. TPL_UX_INTERVIEW_FIXTURE can supply canonical catalog and case data
// for the Interview Lab when a preview has no reachable practice API.
const baseUrl = 'http://127.0.0.1:4191';
const shots = path.resolve(process.env.TPL_UX_EVIDENCE_DIR || `../../reports/visual-qa-${new Date().toISOString().slice(0, 10)}-brand-navbar`);
const results = [];
let browser;
const server = spawn(process.execPath, [path.resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4191', '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverError = '';
server.stderr.on('data', (chunk) => { serverError += chunk; });
const serverFailure = new Promise((_, reject) => server.once('error', reject));
const step = async (name, action) => {
  const output = await action();
  results.push({ name, status: 'PASS', output });
  console.log(`[STEP ${results.length}] ${name} · [STATUS] ok · [REQUEST] local production preview · [INPUT] anonymous browser · [OUTPUT] ${output} · [ERROR] none · [NEXT] continue UX journey`);
};
const ready = async () => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Preview exited: ${serverError}`);
    try { if ((await fetch(baseUrl)).ok) return; } catch (error) {
      if (error.cause?.message === 'bad port') throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Production preview did not start.');
};

try {
  await Promise.race([ready(), serverFailure]);
  await mkdir(shots, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12_000);
  const pageErrors = [];
  const consoleErrors = [];
  const failedAssets = [];
  const canceledAssets = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('requestfailed', (request) => {
    if (!/\.(js|css)(\?|$)/.test(request.url())) return;
    // This suite deliberately navigates away while lazy chunks may be loading.
    // Verify canceled resources still exist; keep genuine load errors fatal.
    (request.failure()?.errorText === 'net::ERR_ABORTED' ? canceledAssets : failedAssets).push(request.url());
  });
  const go = async (route) => {
    await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.locator('header [data-brand-logo]').evaluate(image=>image.decode());
    await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  };
  const hero = page.getByRole('region', { name: 'Quantitative Canvas' });
  const activeScene = hero.locator('[data-active="true"]');
  const navbarBrand = page.getByRole('link', { name: 'The Pricing Library home', exact: true });
  const navbarArtwork = navbarBrand.locator('[data-brand-logo]');
  const footerArtwork = page.locator('footer [data-brand-logo]');
  const homeGallery = page.getByRole('navigation', { name: 'Explore ThePricingLibrary' });
  const toolsGalleryLink = homeGallery.getByRole('link', { name: /Calculate Tools/ });
  const interviewGalleryLink = page.getByRole('region', { name: 'Price a European call' })
    .getByRole('link', { name: 'Try the free case', exact: true });
  const assertSingleStaticScene = async () => {
    assert.equal(await hero.locator('[data-scene]').count(), 1);
    for (const role of ['link', 'button']) {
      assert.equal(await hero.getByRole(role, { includeHidden: true }).count(), 0, `Hero contains a ${role}`);
    }
  };

  await step('Clear starting point and quieter hierarchy', async () => {
    await go('/');
    assert.equal(await activeScene.getAttribute('data-scene'), 'hidden-risk');
    await assertSingleStaticScene();
    const appearance = await page.evaluate(() => {
      const selectors = ['.quant-hero', '.quant-hero [data-active="true"] canvas'];
      const framed = selectors.filter((selector) => Array.from(document.querySelectorAll(selector)).some((element) => {
        const style = getComputedStyle(element);
        return ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(style[`border${side}Width`]) > 0);
      }));
      return {
        framed,
        newsletterAfter: Boolean(document.querySelector('.final-cta-section').compareDocumentPosition(document.querySelector('.home-news-strip')) & Node.DOCUMENT_POSITION_FOLLOWING),
        tickerMotion: getComputedStyle(document.querySelector('.ticker-track')).animationName,
      };
    });
    assert.deepEqual(appearance.framed, []);
    assert.equal(await page.locator('.brand-mark, .brand-wordmark, header .brand svg').count(), 0);
    assert.equal(await navbarArtwork.getAttribute('alt'), 'The Pricing Library');
    assert.equal(await navbarArtwork.getAttribute('src'), '/brand/thepricinglibrary.svg');
    assert.equal(await footerArtwork.getAttribute('src'), await navbarArtwork.getAttribute('src'));
    assert.ok(await activeScene.locator('canvas').isVisible());
    assert.equal(appearance.newsletterAfter, true);
    assert.equal(appearance.tickerMotion, 'none');
    return 'Hidden Risk opens alone with a borderless canvas and no links or buttons; brand, newsletter placement and reduced ticker motion verified';
  });

  await step('Original brand artwork fidelity', async () => {
    const original = await readFile(path.resolve('../../Visuels/ThePricingLibrary_logo.png'));
    const sourceHash = createHash('sha256').update(original).digest('hex');
    const response = await page.request.get(`${baseUrl}/brand/thepricinglibrary.svg`);
    assert.equal(response.status(),200);
    const svg = await response.text();
    assert.ok(Buffer.byteLength(svg)<50_000);
    assert.doesNotMatch(svg,/<script|<foreignObject|https?:\/\/(?!www\.w3\.org)/);
    const metadata = JSON.parse(svg.match(/<metadata>(.*?)<\/metadata>/s)[1]);
    assert.equal(metadata.sha256,sourceHash);
    const fidelity = await page.evaluate(async originalUrl=>{
      const originalImage = new Image(); originalImage.src=originalUrl; await originalImage.decode();
      const logo = new Image(); logo.src='/brand/thepricinglibrary.svg'; await logo.decode();
      const pixels = image=>{
        const canvas=document.createElement('canvas');canvas.width=841;canvas.height=401;
        const context=canvas.getContext('2d',{willReadFrequently:true});context.fillStyle='#050d18';context.fillRect(0,0,841,401);
        if(image===originalImage)context.drawImage(image,200,398,841,401,0,0,841,401);else context.drawImage(image,0,0,841,401);
        return context.getImageData(0,0,841,401).data;
      };
      const source=pixels(originalImage),render=pixels(logo);
      const red=(a,i)=>a[i]>100&&a[i]>a[i+1]*1.5&&a[i]>a[i+2]*1.4;
      const white=(a,i)=>Math.min(a[i],a[i+1],a[i+2])>160&&Math.max(a[i],a[i+1],a[i+2])-Math.min(a[i],a[i+1],a[i+2])<50;
      const iou=mask=>{let union=0,intersection=0;for(let i=0;i<source.length;i+=4){const a=mask(source,i),b=mask(render,i);if(a||b)union++;if(a&&b)intersection++;}return intersection/union;};
      return {symbolIoU:iou(red),letterIoU:iou(white)};
    },`data:image/png;base64,${original.toString('base64')}`);
    assert.ok(fidelity.symbolIoU>.98 && fidelity.letterIoU>.98,JSON.stringify(fidelity));
    await writeFile(path.join(shots,'brand-fidelity.json'),JSON.stringify({sourceHash,svgBytes:Buffer.byteLength(svg),...fidelity},null,2));
    return `navbar and footer use the source-verified ${Buffer.byteLength(svg)}-byte SVG; original symbol/letter contour IoU=${fidelity.symbolIoU.toFixed(4)}/${fidelity.letterIoU.toFixed(4)}`;
  });

  await step('A new homepage visit opens the simulated market scene', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await hero.locator('[data-scene="market-smile"][data-active="true"] canvas').waitFor();
    assert.match(await activeScene.innerText(), /simulated scenario/i);
    await assertSingleStaticScene();
    return 'a reload opens Market Smile alone with its simulation label and no links or buttons';
  });

  await step('Anonymous tool and interview routes from the homepage gallery', async () => {
    const fixturePath = process.env.TPL_UX_INTERVIEW_FIXTURE;
    if (fixturePath) {
      const { catalog, task } = JSON.parse(await readFile(fixturePath, 'utf8'));
      assert.equal(task.id, 'call-quote');
      assert.equal(task.public_preview, true);
      const headers = { 'access-control-allow-origin': baseUrl };
      await page.route('**/interview/catalog', route => route.fulfill({ json: catalog, headers }));
      await page.route(url => url.pathname.endsWith('/interview/cases/call-quote') && url.searchParams.get('variant') === 'primary',
        route => route.fulfill({ json: task, headers }));
    }
    const galleryLinks = [[toolsGalleryLink, '/tools'], [interviewGalleryLink, '/interview/call-quote']];
    const heroNode = await hero.elementHandle();
    for (const [link, href] of galleryLinks) {
      assert.equal(await link.getAttribute('href'), href);
      assert.ok(await link.isVisible());
      assert.ok(await link.evaluate((node, heroElement) =>
        Boolean(heroElement.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING), heroNode));
    }
    await heroNode.dispose();
    await interviewGalleryLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/interview/call-quote');
    await page.locator('.il-case-heading[data-case="call-quote"][data-variant="primary"]').waitFor();
    await page.getByText('Free preview · your result is not saved.', { exact: false }).waitFor();
    assert.equal(await page.locator('.il-question input').count(), 2);
    assert.ok(await page.getByRole('button', { name: 'Submit & check my answer', exact: true }).isDisabled());
    await page.locator('header .brand').click();
    await page.waitForURL(url => url.pathname === '/');
    await toolsGalleryLink.click();
    await page.waitForURL('**/tools');
    await page.locator('.catalogue-grid').getByRole('link', { name: /Payoff Strategy Lab/ }).click();
    await page.waitForURL('**/tools/payoff');
    await page.getByRole('heading', { name: 'Starter plan required', exact: true }).waitFor();
    return `the Tools gallery and catalogue reach the Starter-gated payoff route; the homepage free-case link opens its answer form (${fixturePath ? 'canonical backend DTO fixture' : 'configured practice API'})`;
  });

  await step('Course search, filters, recovery and free reading', async () => {
    await go('/courses');
    const all = await page.locator('.catalogue-grid .course-card').count();
    assert.equal(all, 12);
    await page.getByRole('button', { name: /^Fundamentals/ }).click();
    const filtered = await page.locator('.catalogue-grid .course-card').count();
    assert.ok(filtered > 0 && filtered < all);
    assert.equal(await page.getByRole('button', { name: /^Fundamentals/ }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('searchbox', { name: 'Search courses' }).fill('no-matching-course-987');
    assert.ok(await page.getByText('No course matches this search.', { exact: true }).isVisible());
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    assert.equal(await page.locator('.catalogue-grid .course-card').count(), all);
    assert.equal(await page.getByRole('searchbox', { name: 'Search courses' }).inputValue(), '');
    assert.ok(await page.getByRole('link', { name: 'Open Interview Lab', exact: false }).isVisible());
    await page.locator('.catalogue-grid a[href="/courses/black-scholes"]').click();
    await page.getByRole('heading', { name: 'Black-Scholes Model', exact: true, level: 1 }).waitFor();
    await page.getByText('Read the option ticket', { exact: true }).first().waitFor();
    assert.ok(await page.getByRole('heading', { name: 'Starter plan required', exact: true }).isVisible());
    return '12 courses; tier filter and announced selection; empty search/reset; real preview opens and full-course entitlement stays explicit';
  });

  await step('Tool discovery and usable category filters', async () => {
    await go('/tools');
    const all = await page.locator('.catalogue-grid .course-card').count();
    assert.equal(all, 9);
    await page.getByRole('button', { name: /^Visualizers/ }).click();
    assert.ok(await page.locator('.catalogue-grid .course-card').count() > 0);
    assert.ok(await page.locator('.catalogue-grid .course-card').count() < all);
    await page.getByRole('button', { name: /^All Tools/ }).click();
    assert.equal(await page.locator('.catalogue-grid .course-card').count(), all);
    assert.ok(await page.getByRole('link', { name: 'Open Black-Scholes', exact: true }).isVisible());
    assert.ok(await page.getByText('Starter required', { exact: true }).first().isVisible());
    return 'nine tools; category filters work; free start and paid requirements remain clear';
  });

  await step('Compact desktop navigation and Explore disclosure', async () => {
    await go('/');
    const trigger = page.getByRole('button', { name: 'Explore', exact: true });
    assert.equal(await page.locator('.nav-links > a').count(), 3);
    await trigger.focus();
    await page.keyboard.press('Enter');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('.nav-explore-panel a').count(), 5);
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.nav-explore-panel a').first().evaluate(element=>element===document.activeElement));
    await page.keyboard.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.ok(await trigger.evaluate(element=>element===document.activeElement));
    await trigger.click();
    await page.getByRole('link', { name: 'Plans & pricing', exact: true }).click();
    await page.waitForURL('**/pricing');
    assert.equal(await page.locator('.nav-explore-panel').count(), 0);
    await trigger.click();
    assert.equal(await page.getByRole('link', { name: 'Plans & pricing', exact: true }).getAttribute('aria-current'), 'page');
    await page.getByRole('heading', { level: 1 }).click();
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    return 'three main destinations; five secondary links; Enter/Tab/Escape/outside click and actual pricing navigation work with active route announced';
  });

  await step('Responsive visual matrix', async () => {
    const matrix = [];
    for (const width of [1440, 1080, 760, 480, 390]) {
      await page.setViewportSize({ width, height: width > 760 ? 1000 : 844 });
      for (const [route, name] of [['/', 'home'], ['/courses', 'courses'], ['/tools', 'tools']]) {
        await go(route);
        const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth }));
        assert.deepEqual(dimensions, { viewport: width, document: width }, `${name} overflows at ${width}px`);
        const action = route === '/' ? toolsGalleryLink : name === 'courses'
          ? page.getByRole('searchbox', { name: 'Search courses' })
          : page.getByRole('link', { name: 'Open Black-Scholes', exact: true });
        const box = await action.boundingBox();
        assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `${name} CTA size/position at ${width}px`);
        if (name === 'home') {
          await assertSingleStaticScene();
          const heroBox = await hero.boundingBox();
          assert.ok(heroBox && box.y >= heroBox.y + heroBox.height - 1, `Tools gallery overlaps the hero at ${width}px`);
          await page.screenshot({ path: path.join(shots, `after-home-${width}-top.png`) });
        }
        await page.screenshot({ path: path.join(shots, `after-${name}-${width}.png`), fullPage: true });
        matrix.push(`${name}@${width}`);
      }
    }
    return `${matrix.length} home/catalogue layouts fit exactly at 1440/1080/760/480/390px; 44px actions; Tools gallery below the hero`;
  });

  await step('Home canvas and responsive footer signature in the navbar', async () => {
    const geometryEvidence = [];
    for (const width of [1440, 1080, 960, 800, 760, 480, 390, 320]) {
      const height = width > 760 ? 1100 : 844;
      await page.setViewportSize({ width, height });
      await go('/');
      const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      if (documentWidth !== width) {
        await page.screenshot({ path: path.join(shots, `hero-overflow-${width}.png`), fullPage: true });
        const overflowing = await page.evaluate(() => [...document.querySelectorAll('body *')]
          .filter(element => !element.closest('.top-strip'))
          .map(element => {
            const { width, left, right } = element.getBoundingClientRect();
            return { element: element.tagName, className: element.getAttribute('class'), width, left, right };
          })
          .filter(({ width, left, right }) => width > 0 && (right > innerWidth + 0.5 || left < -0.5)));
        await writeFile(path.join(shots, `hero-overflow-${width}.json`), JSON.stringify(overflowing, null, 2));
      }
      assert.equal(documentWidth, width);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      const heading = await hero.getByRole('heading', { level: 1 }).boundingBox();
      const canvas = await activeScene.locator('canvas').boundingBox();
      await assertSingleStaticScene();
      assert.ok(heading && heading.x >= 0 && heading.x + heading.width <= width && heading.y + heading.height < height);
      assert.ok(canvas && canvas.height > 150);
      const logo = await navbarArtwork.boundingBox();
      const signature = await navbarArtwork.evaluate(image => ({
        aspect: image.naturalWidth / image.naturalHeight,
        fit: getComputedStyle(image).objectFit,
      }));
      assert.ok(logo && logo.width>=180 && logo.height>=22 && logo.x>=0 && logo.x+logo.width<=width);
      assert.ok(signature.aspect>2 && signature.aspect<2.2);
      assert.equal(signature.fit, 'contain');
      assert.ok((await navbarBrand.boundingBox()).height>=44);
      geometryEvidence.push({ width, height, canvas, heading, logo, signature });
      await page.screenshot({path:path.join(shots,`home-${width}.png`)});
      await page.locator('header.nav').screenshot({path:path.join(shots,`navbar-${width}.png`)});
    }
    await writeFile(path.join(shots, 'home-geometry.json'), JSON.stringify(geometryEvidence, null, 2));
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.setViewportSize({width:1440,height:1100});
    await go('/');
    assert.ok((await activeScene.locator('canvas').boundingBox()).height > 150);
    await page.screenshot({path:path.join(shots,'home-motion-1440.png')});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:390,height:844});
    await go('/');
    return 'original logo, canvas and first-screen heading fit 1440/1080/960/800/760/480/390/320px; both motion preferences render';
  });

  await step('Mobile navigation, focus and assistant clearance', async () => {
    await go('/');
    const trigger = page.getByRole('button', { name: 'Open menu', exact: true });
    const menuBox = await trigger.boundingBox();
    const assistantBox = await page.getByRole('button', { name: "Ouvrir l'assistant", exact: true }).boundingBox();
    assert.ok(menuBox && assistantBox && menuBox.x + menuBox.width <= assistantBox.x);
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Mobile navigation' });
    await dialog.waitFor();
    assert.equal(await dialog.locator('[data-brand-logo]').getAttribute('src'), await navbarArtwork.getAttribute('src'));
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
    assert.ok(await dialog.getByRole('button', { name: 'Close menu' }).evaluate((element) => element === document.activeElement));
    const items = dialog.locator('a[href], button:not([disabled])');
    await items.last().focus();
    await page.keyboard.press('Tab');
    assert.ok(await items.first().evaluate((element) => element === document.activeElement));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await items.last().evaluate((element) => element === document.activeElement));
    await page.keyboard.press('Escape');
    assert.equal(await dialog.count(), 0);
    assert.ok(await trigger.evaluate((element) => element === document.activeElement));
    assert.equal(await page.evaluate(() => document.body.style.overflow), '');
    await page.keyboard.press('Enter');
    await dialog.getByRole('link', { name: 'Tools', exact: true }).click();
    await page.getByRole('heading', { name: 'Quantitative Tools', exact: true }).waitFor();
    assert.equal(await dialog.count(), 0);
    await trigger.click();
    assert.equal(await dialog.getByRole('link', { name: 'Tools', exact: true }).getAttribute('aria-current'), 'page');
    await page.keyboard.press('Escape');
    return 'menu and assistant do not overlap; keyboard opens; focus is contained/restored; Escape and route links close; active route announced';
  });

  await step('Runtime integrity', async () => {
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(failedAssets, []);
    for (const url of new Set(canceledAssets)) {
      const resource = await page.request.get(url);
      assert.equal(resource.status(),200,`Canceled lazy resource must be available: ${url}`);
      assert.match(resource.headers()['content-type'] || '', /javascript|css/);
    }
    return `zero uncaught page/console errors or failed assets; ${new Set(canceledAssets).size} navigation-canceled lazy resources verified HTTP 200`;
  });
  await writeFile(path.join(shots, 'ux-browser-results.json'), JSON.stringify({ verdict: 'PASS', checkedAt: new Date().toISOString(), scope: 'local production preview, Quantitative Canvas and existing brand/free journeys', results }, null, 2));
  console.log('[VERDICT] PASS · Quantitative Canvas, original brand artwork and existing journeys verified');
} catch (error) {
  await mkdir(shots, { recursive: true });
  await writeFile(path.join(shots, 'ux-browser-results.json'), JSON.stringify({ verdict: 'FAIL', checkedAt: new Date().toISOString(), results, error: error.message }, null, 2));
  console.error(`[VERDICT] FAIL · ${error.stack}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await stopped;
  }
}
