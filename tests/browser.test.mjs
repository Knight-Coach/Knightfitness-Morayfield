// Renders the site in headless Chromium against the local Vercel-equivalent server.
// Set KEEP_SCREENSHOTS=1 to write one screenshot per route into test-results/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { listen } from '../scripts/serve.js';
import { ROOT, routesFromIndex, CONFIRMATION_PAGES, LANDING_PAGES, FORM_ORIGIN } from './helpers.mjs';

// Third-party hosts the page talks to: Google Fonts, the LeadConnector media
// library, Google Maps. (Knight Admin's enquiry form is stood in for below.) Their availability is not something this
// repository controls, so the suite never contacts them: every request to one of
// these hosts is aborted at the browser and the resulting console noise ignored.
// That keeps the run hermetic and fast, and it still exercises the page's own
// handling of a missing font, video or embed script.
const EXTERNAL = /fonts\.g(oogleapis|static)\.com|msgsndr\.com|leadconnectorhq\.com|filesafe\.space|google\.com\/maps|googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|facebook\.net|facebook\.com/;

let server, base, browser, routes;
const shots = process.env.KEEP_SCREENSHOTS ? join(ROOT, 'test-results') : null;

before(async () => {
  ({ server, port: base } = await listen(0));
  base = `http://127.0.0.1:${base}`;
  browser = await chromium.launch();
  routes = await routesFromIndex();
  if (shots) await mkdir(shots, { recursive: true });
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function open(url, { width = 1280, height = 900, waitFor = ['#dc-root header nav', '#dc-root h1'] } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  await blockExternal(page);
  const errors = [];
  const failed = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Chromium reports a blocked resource as a bare "Failed to load resource";
    // the URL lives in the message location. Attach it so EXTERNAL can filter it.
    const at = (m.location() && m.location().url) || '';
    errors.push(at ? `${m.text()} (${at})` : m.text());
  });
  page.on('requestfailed', (r) => failed.push(r.url()));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  // support.js boots React after DOMContentLoaded; wait for the rendered page.
  for (const sel of waitFor) await page.waitForSelector(sel, { timeout: 15000 });
  return { page, errors, failed };
}

async function blockExternal(page) {
  await page.route((u) => EXTERNAL.test(u.href), (route) => route.abort('blockedbyclient'));
  await page.route(`${FORM_ORIGIN}/**`, (route) => route.fulfill({ contentType: 'text/html', body: FAKE_FORM }));
}

// Knight Admin's enquiry form, as the site sees it: served from FORM_ORIGIN, it posts its height as it renders and
// {submitted: true} once sent (knight-agent src/forms/agentPage.ts embedScript). The real one is tested there.
const FAKE_FORM = `<!doctype html><body><button id="send">Send</button><script>
  parent.postMessage({ type: 'kf-form', height: 731 }, '*');
  document.getElementById('send').onclick = () => parent.postMessage({ type: 'kf-form', height: 240, submitted: true }, '*');
</script></body>`;

function firstParty(list) {
  return list.filter((u) => !EXTERNAL.test(u));
}

// Reads what kf-tracking.js queued. The Google and Meta hosts are blocked with
// the rest of EXTERNAL, so gtag.js never replaces window.gtag and the pixel
// never drains fbq.queue — the calls stay where the snippet put them.
async function trackingCalls(page) {
  return page.evaluate(() => {
    const ga = [...(window.dataLayer || [])].map((item) => {
      try { return Array.from(item); } catch { return []; }
    });
    const meta = [...((window.fbq && window.fbq.queue) || [])].map((item) => {
      try { return Array.from(item); } catch { return []; }
    });
    return {
      gtag: typeof window.gtag === 'function',
      pixel: typeof window.fbq === 'function',
      gaConfig: ga.some((args) => args[0] === 'config' && args[1] === 'G-LPDJZ1128B'),
      gaLeads: ga.filter((args) => args[0] === 'event' && args[1] === 'generate_lead').length,
      gaPageViews: ga.filter((args) => args[0] === 'event' && args[1] === 'page_view').length,
      metaLeads: meta.filter((args) => args[0] === 'track' && args[1] === 'Lead').length,
      metaPageViews: meta.filter((args) => args[0] === 'track' && args[1] === 'PageView').length
    };
  });
}

test('each route renders its own page with the right title, description and canonical', async (t) => {
  for (const r of routes) {
    const path = r.slug ? `/${r.slug}` : '/';
    await t.test(path, async () => {
      const { page, errors, failed } = await open(base + path);
      assert.equal(await page.title(), r.title);
      assert.equal(await page.getAttribute('meta[name="description"]', 'content'), r.desc);
      assert.equal(await page.getAttribute('link[rel="canonical"]', 'href'), `https://knightfitness-morayfield.com.au${path === '/' ? '/' : path}`);
      const h1 = (await page.locator('#dc-root h1').first().innerText()).trim();
      assert.ok(h1.length > 3, `h1 is empty on ${path}`);
      const holes = await page.evaluate(() => {
        const root = document.querySelector('#dc-root');
        const unresolved = root.querySelectorAll('.sc-missing, .sc-unresolved, .sc-placeholder-error, .sc-logic-error').length;
        return { unresolved, braces: (root.innerText.match(/\{\{/g) || []).length };
      });
      assert.deepEqual(holes, { unresolved: 0, braces: 0 }, `unresolved template holes on ${path}`);
      assert.deepEqual(firstParty(failed), [], `first-party requests failed on ${path}`);
      assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), [], `console errors on ${path}`);
      if (shots) await page.screenshot({ path: join(shots, `${r.page}-desktop.png`), fullPage: true });
      await page.close();
    });
  }
});

test('each h1 is unique across routes', async () => {
  const seen = new Map();
  for (const r of routes) {
    const { page } = await open(base + (r.slug ? `/${r.slug}` : '/'));
    const h1 = (await page.locator('#dc-root h1').first().innerText()).trim();
    assert.ok(!seen.has(h1), `"${h1}" is the h1 on both ${seen.get(h1)} and ${r.page}`);
    seen.set(h1, r.page);
    await page.close();
  }
});

test('each route loads GA4 and Meta PageView without counting a lead', async () => {
  const { page } = await open(base + '/contact');
  const calls = await trackingCalls(page);
  assert.equal(calls.gtag, true);
  assert.equal(calls.pixel, true);
  assert.equal(calls.gaConfig, true, 'GA4 config missing');
  assert.equal(calls.metaPageViews, 1);
  assert.equal(calls.gaLeads, 0);
  assert.equal(calls.metaLeads, 0);
  await page.close();
});

test('client-side navigation sends another PageView and still no lead', async () => {
  const { page } = await open(base + '/');
  await page.locator('#dc-root header nav a[href="/about"]').first().click();
  await page.waitForURL(base + '/about');
  const calls = await trackingCalls(page);
  // The document load sends one Meta PageView. The route change sends another.
  // GA4's first page_view is the config call, not a separate event, so a manual
  // page_view is not added on top (that double-counts when enhanced measurement
  // is already watching history).
  assert.equal(calls.metaPageViews, 2);
  assert.equal(calls.gaPageViews, 0);
  assert.equal(calls.gaLeads, 0);
  assert.equal(calls.metaLeads, 0);
  await page.close();
});

test('client-side navigation updates the URL, title and content without a reload', async () => {
  const { page } = await open(base + '/');
  const homeH1 = await page.locator('#dc-root h1').first().innerText();
  await page.evaluate(() => { window.__marker = 'still-here'; });
  await page.locator('#dc-root header nav a[href="/about"]').first().click();
  await page.waitForURL(base + '/about');
  await page.waitForFunction((t) => document.title === t, routes.find((r) => r.page === 'about').title);
  assert.equal(await page.evaluate(() => window.__marker), 'still-here', 'page reloaded instead of routing client-side');
  assert.notEqual(await page.locator('#dc-root h1').first().innerText(), homeH1);
  await page.goBack();
  await page.waitForURL(base + '/');
  assert.equal(await page.title(), routes[0].title);
  await page.close();
});

test('the 3-day pass and contact forms are sized to fit and send a sent enquiry to its confirmation page', async () => {
  for (const [path, source, thanks] of [['/get-started', 'morayfield-get-started-3-day-pass', '/thank-you'], ['/contact', 'morayfield-contact', '/message-received']]) {
    const { page, errors } = await open(base + path);
    const frame = page.locator(`iframe[data-kf-form][src*="src=${source}"]`).first();
    await frame.scrollIntoViewIfNeeded();
    await page.waitForFunction((s) => document.querySelector(`iframe[src*="src=${s}"]`)?.style.height === '731px', source, { timeout: 5000 });
    await page.frameLocator(`iframe[src*="src=${source}"]`).locator('#send').click();
    await page.waitForURL(base + thanks, { timeout: 5000 });
    assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
    await page.close();
  }
});

test('a message from any other site is ignored', async () => {
  const { page } = await open(base + '/contact');
  const before = await page.locator('iframe[data-kf-form]').first().evaluate((f) => f.style.height);
  await page.evaluate(() => window.postMessage({ type: 'kf-form', height: 999, submitted: true }, '*'));
  await page.waitForTimeout(300);
  assert.equal(new URL(page.url()).pathname, '/contact');
  assert.equal(await page.locator('iframe[data-kf-form]').first().evaluate((f) => f.style.height), before);
  await page.close();
});

test('an unknown path falls back to the home page instead of a blank screen', async () => {
  const { page } = await open(base + '/this-page-does-not-exist');
  assert.equal(await page.title(), routes[0].title);
  await page.close();
});

test('old-site URLs redirect to the new routes', async () => {
  const { page } = await open(base + '/team-training');
  assert.equal(new URL(page.url()).pathname, '/about');
  await page.close();
});

test('mobile viewport: nav collapses to a menu button and the page does not scroll sideways', async () => {
  const { page, errors } = await open(base + '/', { width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `page scrolls sideways by ${overflow}px at 390px wide`);
  const menuButton = page.locator('#dc-root header a[aria-label="Menu"]').first();
  assert.ok(await menuButton.isVisible(), 'no menu button on mobile');
  await menuButton.click();
  await page.waitForSelector('#dc-root a[href="/schedule"]:visible');
  await page.locator('#dc-root a[href="/schedule"]:visible').first().click();
  await page.waitForURL(base + '/schedule');
  assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
  if (shots) await page.screenshot({ path: join(shots, 'home-mobile.png'), fullPage: true });
  await page.close();
});

test('homepage hero actions clear the sticky bar on short phones', async () => {
  for (const [width, height] of [[375, 667], [390, 844], [412, 915]]) {
    const { page } = await open(base + '/', { width, height });
    await page.waitForFunction(() => getComputedStyle(document.body, '::before').opacity === '1');
    const fit = await page.evaluate(() => {
      const bar = document.querySelector('.kf-mobile-cta').getBoundingClientRect();
      const box = (sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
      };
      const header = document.querySelector('#dc-root header').getBoundingClientRect();
      const hero = document.querySelector('.kf-hero').getBoundingClientRect();
      const layer = getComputedStyle(document.body, '::before');
      const next = document.getElementById('book').getBoundingClientRect();
      return {
        note: box('.kf-hero-note'),
        actions: [...document.querySelectorAll('.kf-hero-actions a')].map((el) => {
          const r = el.getBoundingClientRect();
          return { text: el.innerText.replace(/\s+/g, ' ').trim(), top: Math.round(r.top), bottom: Math.round(r.bottom) };
        }),
        barTop: Math.round(bar.top),
        headerTop: Math.round(header.top),
        posterPos: layer.position,
        posterImage: layer.backgroundImage,
        posterOpacity: layer.opacity,
        heroTop: Math.round(hero.top),
        gap: Math.round(next.top - hero.bottom),
        scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        lcpImage: document.getElementById('kf-lcp') ? 1 : 0
      };
    });
    assert.ok(fit.scroll <= 1, `${width}x${height} scrolls sideways by ${fit.scroll}px`);
    assert.ok(fit.headerTop <= 1, `${width}x${height} header starts at ${fit.headerTop}, below a banner`);
    assert.equal(fit.lcpImage, 0, `${width}x${height} still has an image poster`);
    assert.equal(fit.posterPos, 'absolute', `${width}x${height} poster is in normal flow`);
    // DPR 1 here, so every one of these widths gets the small portrait crop.
    assert.ok(fit.posterImage.includes('hero-group-phone-480'), `${width}x${height} poster image is ${fit.posterImage}`);
    assert.equal(fit.posterOpacity, '1', `${width}x${height} poster never faded in`);
    assert.ok(fit.heroTop >= fit.headerTop, `${width}x${height} hero starts above the header`);
    assert.ok(fit.gap <= 2, `${width}x${height} has a ${fit.gap}px gap under the hero`);
    assert.equal(fit.actions.length, 2, `${width}x${height} hero actions: ${JSON.stringify(fit.actions)}`);
    for (const item of [fit.note, ...fit.actions]) {
      assert.ok(item.bottom <= fit.barTop + 1, `${width}x${height} ${JSON.stringify(item)} is under the bar at ${fit.barTop}`);
      assert.ok(item.top >= 0, `${width}x${height} ${JSON.stringify(item)} starts above the viewport`);
    }
    await page.close();
  }
});

test('mobile header, menu and enquiry form stay inside the phone viewport', async () => {
  for (const [width, height] of [[375, 667], [390, 844], [412, 915]]) {
    const { page } = await open(base + '/get-started', { width, height });
    const fit = await page.evaluate(() => {
      const header = document.querySelector('#dc-root header');
      const vw = document.documentElement.clientWidth;
      const off = [...header.querySelectorAll('a')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.right > vw + 1 || r.left < -1);
      }).map((el) => (el.innerText || el.getAttribute('aria-label') || 'link').trim().slice(0, 24));
      return {
        scroll: document.documentElement.scrollWidth - vw,
        headerScroll: header.scrollWidth,
        off
      };
    });
    assert.ok(fit.scroll <= 1, `${width}px scrolls by ${fit.scroll}px`);
    assert.ok(fit.headerScroll <= width + 1, `${width}px header is ${fit.headerScroll}px wide`);
    assert.deepEqual(fit.off, [], `${width}px header items off screen: ${fit.off.join(', ')}`);
    await page.locator('#dc-root header a[aria-label="Menu"]').click();
    const drawer = await page.evaluate(() => {
      const r = document.querySelector('.kf-drawer').getBoundingClientRect();
      return { left: r.left, right: r.right, vw: document.documentElement.clientWidth };
    });
    assert.ok(drawer.left >= -1 && drawer.right <= drawer.vw + 1, `${width}px drawer is outside the viewport`);
    const clear = await page.evaluate(() => {
      const iframe = document.querySelector('iframe[data-kf-form]');
      const bar = document.querySelector('.kf-mobile-cta');
      const top = iframe.getBoundingClientRect().bottom + window.scrollY - bar.getBoundingClientRect().top;
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, top);
      return iframe.getBoundingClientRect().bottom <= bar.getBoundingClientRect().top + 2;
    });
    assert.equal(clear, true, `${width}px enquiry form is covered by the bottom bar`);
    assert.equal(await page.locator('#dc-root video').count(), 0, `${width}px get-started rendered a video`);
    await page.close();
  }
});

test('the hero video file is requested only on a wide homepage, and only after load', async () => {
  const cdn = '69abb00bb003fa7788042749.mp4';
  const local = 'hero-540.mp4';
  const watch = async (path, viewport) => {
    const page = await browser.newPage(viewport ? { viewport } : undefined);
    const hits = [];
    await page.route(`**/*${cdn}`, (route) => { hits.push(cdn); return route.abort(); });
    await page.route(`**/*${local}`, (route) => { hits.push(local); return route.abort(); });
    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dc-root h1', { timeout: 15000 });
    await page.waitForTimeout(2200);
    await page.close();
    return hits;
  };
  for (const path of ['/get-started', '/schedule', '/contact']) {
    assert.deepEqual(await watch(path), [], `${path} requested a hero video`);
  }
  assert.deepEqual(await watch('/', { width: 375, height: 667 }), [], 'a phone homepage requested the hero video');
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const hits = [];
  await page.route(`**/*${cdn}`, (route) => { hits.push({ file: cdn, at: Date.now() }); return route.abort(); });
  await page.route(`**/*${local}`, (route) => { hits.push({ file: local, at: Date.now() }); return route.abort(); });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('video[data-hero]', { timeout: 15000 });
  const settled = Date.now();
  await page.waitForTimeout(2500);
  assert.ok(hits.some((h) => h.file === local), 'wide homepage never requested the compressed hero video');
  assert.ok(hits.every((h) => h.file !== cdn), 'the 16MB CDN file was requested');
  assert.ok(hits[0].at >= settled + 700, 'homepage requested the hero video before the page had settled');
  assert.equal(await page.locator('video[data-hero]').getAttribute('preload'), 'none');
  assert.equal(await page.locator('#kf-lcp').count(), 1, 'the early poster is missing on the homepage');
  await page.close();
});

test('the homepage poster is requested only on the homepage, and only after the headline', async () => {
  const watch = async (path, options) => {
    const page = await browser.newPage({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 2, ...options });
    await page.addInitScript(() => {
      window.__lcp = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const el = entry.element;
          window.__lcp.push(el ? el.tagName + (el.parentElement && el.parentElement.className ? '.' + el.parentElement.className.split(' ')[0] : '') : '');
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });
    const hits = [];
    await page.route('**/*hero-group*', (route) => {
      hits.push(route.request().url().split('/').pop().split('?')[0]);
      return route.continue();
    });
    await page.goto(base + path, { waitUntil: 'load' });
    await page.waitForSelector('#dc-root h1', { timeout: 15000 });
    if (path === '/') {
      await page.waitForFunction(() => getComputedStyle(document.body, '::before').opacity === '1', null, { timeout: 4000 });
      await page.waitForFunction(() => {
        const real = document.querySelector('#dc-root .kf-hero h1');
        const transform = real && getComputedStyle(real.parentElement).transform;
        return transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)';
      });
    } else {
      await page.waitForTimeout(400);
    }
    const count = await page.locator('#kf-lcp').count();
    const motion = path === '/'
      ? await page.evaluate(() => getComputedStyle(document.body, '::before').transitionDuration)
      : null;
    const lcp = path === '/'
      ? await page.evaluate(() => {
          const entries = performance.getEntriesByType('largest-contentful-paint');
          const last = entries[entries.length - 1];
          const el = document.querySelector('.kf-early h1');
          const real = document.querySelector('#dc-root .kf-hero h1');
          const box = (node) => node && node.getBoundingClientRect();
          return {
            tag: last && last.element ? last.element.tagName : (el && box(el).height ? 'H1' : ''),
            aligned: el && real && Math.abs(box(el).top - box(real).top) < 1 && Math.abs(box(el).left - box(real).left) < 1,
            node: (window.__lcp || []).slice(-1)[0] || ''
          };
        })
      : null;
    const order = path === '/'
      ? await page.evaluate(() => {
          const mark = performance.getEntriesByName('kf-headline')[0];
          const img = performance.getEntriesByType('resource').find((entry) => entry.name.includes('hero-group'));
          return { mark: mark && mark.startTime, img: img && img.startTime };
        })
      : null;
    await page.close();
    return { hits, count, motion, lcp, order };
  };
  for (const path of ['/get-started', '/schedule', '/contact']) {
    const seen = await watch(path);
    assert.deepEqual(seen.hits, [], `${path} requested ${seen.hits.join(', ')}`);
    assert.equal(seen.count, 0, `${path} still has the homepage poster`);
  }
  const home = await watch('/');
  assert.ok(home.order.mark >= 0 && home.order.img >= home.order.mark, `poster started at ${home.order.img} before the headline at ${home.order.mark}`);
  assert.equal(home.count, 0, 'a phone homepage still has an image poster');
  assert.equal(home.lcp.aligned, true, 'the early headline is not on top of the real one');
  assert.equal(home.lcp.node, 'H1.kf-early-pad', `largest paint was ${home.lcp.node}`);
  assert.equal(home.motion, '0.2s');
  assert.deepEqual([...new Set(home.hits)], ['hero-group-phone-828.avif'], `homepage poster requests: ${home.hits.join(', ')}`);
  const quiet = await watch('/', { reducedMotion: 'reduce' });
  assert.equal(quiet.motion, '0s', `reduced motion still fades the poster (${quiet.motion})`);
  assert.equal(quiet.count, 0);
});

test('the hero photo is painted once: one background layer per viewport, and the video card has its own still', async () => {
  const look = async (viewport) => {
    const page = await browser.newPage({ viewport });
    await blockExternal(page);
    const hits = [];
    page.on('request', (r) => { if (/hero-|story-/.test(r.url())) hits.push(r.url().split('/').pop().split('?')[0]); });
    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForSelector('#dc-root .kf-hero h1', { timeout: 15000 });
    await page.waitForTimeout(600);
    const seen = await page.evaluate(() => {
      const bg = (el, pseudo) => getComputedStyle(el, pseudo).backgroundImage;
      const lcp = document.getElementById('kf-lcp');
      return {
        lcp: document.querySelectorAll('#kf-lcp').length,
        lcpSrc: lcp ? lcp.currentSrc.split('/').pop() : '',
        // Every <img> anywhere that shows a hero photo, the #kf-lcp one included.
        heroImgs: [...document.querySelectorAll('img')].filter((i) => /hero-/.test(i.currentSrc || i.src || '')).length,
        htmlBg: bg(document.documentElement),
        bodyBg: bg(document.body),
        layer: bg(document.body, '::before'),
        videoPoster: (document.querySelector('video[data-hero]') || { getAttribute: () => null }).getAttribute('poster')
      };
    });
    await page.close();
    return { ...seen, hits: [...new Set(hits)] };
  };
  const wide = await look({ width: 1280, height: 800 });
  assert.equal(wide.lcp, 1, 'the desktop hero photo is missing');
  assert.equal(wide.heroImgs, 1, 'a second <img> repeats the hero photo');
  assert.match(wide.lcpSrc, /^hero-group-1(1|6)00\.avif$/);
  assert.equal(wide.htmlBg, 'none', 'the page background repeats the hero photo on desktop');
  assert.equal(wide.bodyBg, 'none');
  assert.equal(wide.layer, 'none', 'the phone layer paints on desktop');
  assert.equal(wide.videoPoster, 'assets/img/hero-video-poster.webp', 'the video card should show its own frame, not the background photo');
  assert.deepEqual(wide.hits.filter((f) => f.startsWith('hero-group')), [wide.lcpSrc], `desktop hero requests: ${wide.hits.join(', ')}`);
  const phone = await look({ width: 390, height: 844 });
  assert.equal(phone.lcp, 0);
  assert.equal(phone.heroImgs, 0, 'a phone has an image element for the hero photo');
  assert.equal(phone.htmlBg, 'none');
  assert.match(phone.layer, /hero-group-phone-(480|828)/);
  assert.deepEqual(phone.hits.filter((f) => f.startsWith('hero-')), [phone.layer.match(/hero-group-phone-\d+\.avif/)[0]], `phone hero requests: ${phone.hits.join(', ')}`);
});

test('arriving at the homepage from another route still puts the photo behind the white hero copy', async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { page, errors } = await open(base + '/about', viewport);
    await page.evaluate(() => [...document.querySelectorAll('#dc-root a')].find((a) => a.getAttribute('href') === '/').click());
    await page.waitForSelector('#dc-root .kf-hero h1');
    await page.waitForTimeout(400);
    const seen = await page.evaluate(() => ({
      cls: document.documentElement.className,
      lcp: document.querySelectorAll('#kf-lcp').length,
      layer: getComputedStyle(document.body, '::before').backgroundImage,
      early: getComputedStyle(document.querySelector('.kf-early')).display,
      h1: getComputedStyle(document.querySelector('#dc-root .kf-hero h1')).opacity
    }));
    assert.match(seen.cls, /kf-photo/, `${viewport.width}px: ${seen.cls}`);
    if (viewport.width > 760) assert.equal(seen.lcp, 1, 'desktop hero photo was not restored');
    else assert.match(seen.layer, /hero-group-phone-/, 'phone hero photo was not restored');
    assert.equal(seen.early, 'none', 'the load-time headline copy reappeared');
    assert.equal(seen.h1, '1', 'the real headline is hidden');
    // And leaving the homepage again takes the photo with it.
    await page.evaluate(() => [...document.querySelectorAll('#dc-root a')].find((a) => a.getAttribute('href') === '/schedule').click());
    await page.waitForURL(base + '/schedule');
    assert.equal(await page.locator('#kf-lcp').count(), 0);
    assert.doesNotMatch(await page.evaluate(() => document.documentElement.className), /kf-home|kf-photo/);
    assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
    await page.close();
  }
});

test('every member story card has its own poster, shown without loading its video', async () => {
  const { page, errors } = await open(base + '/', { width: 390, height: 844 });
  await page.waitForFunction(() => document.readyState === 'complete');
  await page.waitForFunction(() => [...document.querySelectorAll('#dc-root video[data-story]')].every((v) => v.getAttribute('poster')), null, { timeout: 5000 });
  const cards = await page.evaluate(() => [...document.querySelectorAll('#dc-root video[data-story]')].map((v) => ({
    data: v.getAttribute('data-poster'), poster: v.getAttribute('poster'), src: v.getAttribute('src'), preload: v.preload
  })));
  assert.equal(cards.length, 16, 'the marquee shows each of the 8 stories twice');
  const first = cards.slice(0, 8).map((c) => c.data);
  assert.equal(new Set(first).size, 8, `story posters repeat: ${first.join(', ')}`);
  assert.deepEqual(cards.slice(8).map((c) => c.data), first, 'the second lap should repeat the first');
  for (const c of cards) {
    assert.match(c.data, /^assets\/img\/story-[a-z-]+\.webp$/);
    assert.equal(c.poster, c.data, 'poster was not applied');
    assert.equal(c.preload, 'none');
  }
  // Below the fold on a phone: the stills are there but no card has started its video.
  assert.ok(cards.every((c) => !c.src), 'a story video was armed before it came near the viewport');
  assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
  await page.close();
});

test('opening a member story gives the player a source, and Previous/Next/Close swap and stop it', async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { page, errors } = await open(base + '/', viewport);
    const modal = '#dc-root video[data-autoplay]';
    const open3 = await page.evaluate(() => {
      document.querySelector('[data-marquee]').style.animation = 'none';
      const card = document.querySelectorAll('#dc-root [data-marquee] > a')[2];
      card.scrollIntoView({ block: 'center' });
      card.click();
      return card.querySelector('video').getAttribute('data-src');
    });
    await page.waitForSelector(modal);
    await page.waitForFunction((sel) => !!document.querySelector(sel).getAttribute('src'), modal, { timeout: 5000 });
    const label = () => page.evaluate(() => [...document.querySelectorAll('#dc-root span')].map((s) => s.textContent).find((t) => /^Story \d/.test(t)));
    assert.equal(await page.locator(modal).getAttribute('src'), open3, 'the player is not playing the story that was tapped');
    assert.equal(await label(), 'Story 3 of 8');
    await page.locator('#dc-root a', { hasText: 'Next →' }).click();
    await page.waitForFunction(([sel, was]) => document.querySelector(sel).getAttribute('src') !== was, [modal, open3], { timeout: 5000 });
    const next = await page.locator(modal).evaluate((v) => ({ src: v.getAttribute('src'), data: v.getAttribute('data-src') }));
    assert.equal(next.src, next.data, 'Next changed the story but not the video source');
    assert.equal(await label(), 'Story 4 of 8');
    await page.locator('#dc-root a', { hasText: '← Previous' }).click();
    await page.waitForFunction(([sel, want]) => document.querySelector(sel).getAttribute('src') === want, [modal, open3], { timeout: 5000 });
    const box = await page.locator(modal).evaluate((v) => {
      window.__storyVideo = v;
      const r = v.getBoundingClientRect();
      return { left: r.left, right: r.right, height: r.height, vw: innerWidth, vh: innerHeight };
    });
    assert.ok(box.left >= 0 && box.right <= box.vw && box.height <= box.vh * 0.76 + 1, `player does not fit: ${JSON.stringify(box)}`);
    await page.locator('#dc-root a', { hasText: /^Close$/ }).last().click();
    await page.waitForFunction((sel) => !document.querySelector(sel), modal);
    const closed = await page.evaluate(() => ({ paused: window.__storyVideo.paused, src: window.__storyVideo.getAttribute('src') }));
    assert.deepEqual(closed, { paused: true, src: null }, 'the closed story kept its source');
    assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
    await page.close();
  }
});

test('the get-started photo is requested only on that page', async () => {
  const watch = async (path) => {
    const page = await browser.newPage({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 });
    const hits = [];
    page.on('request', (request) => {
      if (request.url().includes('keri-coaching')) hits.push(request.url().split('/').pop().split('?')[0]);
    });
    await page.goto(base + path, { waitUntil: 'load' });
    await page.waitForSelector('#dc-root h1', { timeout: 15000 });
    await page.waitForTimeout(300);
    const early = await page.locator('.kf-gs img').count();
    const box = path === '/get-started' ? await page.evaluate(() => {
      const img = document.querySelector('.kf-gs img');
      const real = document.querySelector('#kf-gs-photo img');
      const a = img.getBoundingClientRect();
      const b = real.getBoundingClientRect();
      return {
        w: img.getAttribute('width'),
        h: img.getAttribute('height'),
        pri: img.getAttribute('fetchpriority'),
        lazy: img.loading,
        aligned: Math.abs(a.top - b.top) < 1 && Math.abs(a.left - b.left) < 1 && Math.abs(a.height - b.height) < 1,
        ratio: Math.abs(a.height - a.width * 0.75) < 1.5,
        height: Math.round(a.height)
      };
    }) : null;
    await page.close();
    return { hits: [...new Set(hits)], early, box };
  };
  const start = await watch('/get-started');
  assert.deepEqual(start.hits, ['keri-coaching-800.avif'], start.hits.join(', '));
  assert.equal(start.early, 1);
  assert.equal(start.box.w, '1100');
  assert.equal(start.box.h, '825');
  assert.equal(start.box.pri, 'high');
  assert.notEqual(start.box.lazy, 'lazy');
  assert.equal(start.box.aligned, true);
  assert.equal(start.box.ratio, true, `photo is ${start.box.height}px tall, not a 4:3 card`);
  for (const path of ['/', '/schedule', '/contact']) {
    const seen = await watch(path);
    assert.equal(seen.early, 0, path);
    assert.deepEqual(seen.hits.filter((file) => file.endsWith('.avif')), [], `${path} requested ${seen.hits.join(', ')}`);
  }
});

test('opened as a bare file it falls back to hash routing (design preview and double-click)', async () => {
  const page = await browser.newPage();
  await blockExternal(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(resolve(ROOT, 'index.html')).href + '#/reviews');
  await page.waitForSelector('#dc-root h1', { timeout: 15000 });
  await page.waitForFunction((t) => document.title === t, routes.find((r) => r.page === 'reviews').title);
  const href = await page.locator('#dc-root header nav a').first().getAttribute('href');
  assert.match(href, /^#\//, 'nav links must be hash links in file mode');
  assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
  await page.close();
});

// ---------------------------------------------------------------------------
// The confirmation pages. Where the forms send people after they submit, so
// each has to render on its own, without the single-page app around it.
// ---------------------------------------------------------------------------

const STANDALONE = { waitFor: ['#dc-root h1'] };

for (const page of CONFIRMATION_PAGES) {
  test(`${page.path} fires generate_lead and Lead once, and not again on reload`, async () => {
    const { page: pg, errors } = await open(base + page.path, STANDALONE);
    const first = await trackingCalls(pg);
    assert.equal(first.gaConfig, true);
    assert.equal(first.metaPageViews, 1);
    assert.equal(first.gaLeads, 1, `${page.path} did not send GA4 generate_lead`);
    assert.equal(first.metaLeads, 1, `${page.path} did not send Meta Lead`);
    const lead = await pg.evaluate(() => {
      const hit = [...(window.dataLayer || [])].map((item) => Array.from(item))
        .find((args) => args[0] === 'event' && args[1] === 'generate_lead');
      return hit && hit[2];
    });
    assert.equal(lead.site, 'morayfield');
    assert.equal(lead.page_path, page.path);
    await pg.reload({ waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('#dc-root h1', { timeout: 15000 });
    const second = await trackingCalls(pg);
    assert.equal(second.metaPageViews, 1, `${page.path} dropped PageView on reload`);
    assert.equal(second.gaLeads, 0, `${page.path} counted generate_lead again on reload`);
    assert.equal(second.metaLeads, 0, `${page.path} counted Lead again on reload`);
    assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
    await pg.close();
  });

  test(`${page.path} renders the ${page.form} confirmation and stays out of search`, async () => {
    const { page: pg, errors, failed } = await open(base + page.path, STANDALONE);
    assert.equal(await pg.title(), page.title);
    assert.equal(await pg.getAttribute('meta[name="robots"]', 'content'), 'noindex, nofollow');
    assert.equal((await pg.locator('#dc-root h1').first().innerText()).trim(), page.h1);
    const holes = await pg.evaluate(() => {
      const root = document.querySelector('#dc-root');
      return {
        unresolved: root.querySelectorAll('.sc-missing, .sc-unresolved, .sc-placeholder-error, .sc-logic-error').length,
        braces: (root.innerText.match(/\{\{/g) || []).length
      };
    });
    assert.deepEqual(holes, { unresolved: 0, braces: 0 });
    assert.deepEqual(firstParty(failed), []);
    assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
    if (shots) await pg.screenshot({ path: join(shots, `${page.path.slice(1)}-desktop.png`), fullPage: true });
    await pg.close();
  });

  test(`${page.path} loads every image it shows`, async () => {
    const { page: pg } = await open(base + page.path, STANDALONE);
    const state = await pg.evaluate(() => ({
      broken: Array.from(document.images).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')),
      total: document.images.length
    }));
    assert.deepEqual(state.broken, [], 'images failed to load');
    assert.ok(state.total >= 2, `expected the logo and at least one photo, found ${state.total}`);
    await pg.close();
  });

  test(`${page.path} is served as its own file, not swallowed by the app router`, async () => {
    const res = await fetch(base + page.path);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('noindex, nofollow'), 'served the app shell instead of the confirmation page');
    assert.ok(html.length < 40000, `expected the small standalone page, got ${html.length} bytes`);
  });

  test(`${page.path} header does not collide at any phone width`, async () => {
    // Both pages arrived with a logo anchor missing flex-shrink, so the header
    // row squeezed it and the wordmark slid under the phone number.
    for (const width of [320, 360, 390, 430]) {
      const { page: pg } = await open(base + page.path, { ...STANDALONE, width, height: 800 });
      const problem = await pg.evaluate(() => {
        const boxes = [...document.querySelectorAll('#dc-root header *')]
          .filter((e) => e.children.length === 0 && e.getBoundingClientRect().width > 0)
          .map((e) => { const r = e.getBoundingClientRect();
            return { text: (e.textContent || 'image').trim().slice(0, 20) || 'image', x: r.x, right: r.right }; });
        for (let i = 0; i < boxes.length - 1; i++) {
          if (boxes[i].right > boxes[i + 1].x + 1) return `"${boxes[i].text}" overlaps "${boxes[i + 1].text}"`;
        }
        const scroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        return scroll > 0 ? `page scrolls sideways by ${scroll}px` : null;
      });
      assert.equal(problem, null, `${page.path} at ${width}px: ${problem}`);
      if (shots && width === 390) await pg.screenshot({ path: join(shots, `${page.path.slice(1)}-mobile.png`), fullPage: true });
      await pg.close();
    }
  });
}

// ---------------------------------------------------------------------------
// The campaign landing pages. Public, indexed, and served as their own files,
// so each has to render, embed its form and behave on a phone on its own.
// ---------------------------------------------------------------------------

for (const page of LANDING_PAGES) {
  test(`${page.path} renders, is indexable and carries its own canonical`, async () => {
    const { page: pg, errors, failed } = await open(base + page.path, STANDALONE);
    assert.equal(await pg.title(), page.title);
    assert.equal(await pg.locator('meta[name="robots"]').count(), 0, 'a campaign page must not be noindex');
    assert.equal(
      await pg.getAttribute('link[rel="canonical"]', 'href'),
      `https://knightfitness-morayfield.com.au${page.path}`
    );
    assert.equal((await pg.locator('#dc-root h1').first().innerText()).replace(/\s+/g, ' ').trim(), page.h1);
    const holes = await pg.evaluate(() => {
      const root = document.querySelector('#dc-root');
      return {
        unresolved: root.querySelectorAll('.sc-missing, .sc-unresolved, .sc-placeholder-error, .sc-logic-error').length,
        braces: (root.innerText.match(/\{\{/g) || []).length
      };
    });
    assert.deepEqual(holes, { unresolved: 0, braces: 0 });
    assert.deepEqual(firstParty(failed), []);
    assert.deepEqual(errors.filter((e) => !EXTERNAL.test(e)), []);
    if (shots) await pg.screenshot({ path: join(shots, `${page.path.slice(1)}-desktop.png`), fullPage: true });
    await pg.close();
  });

  test(`${page.path} is served as its own file, not swallowed by the app router`, async () => {
    const res = await fetch(base + page.path);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes(`<link rel="canonical" href="https://knightfitness-morayfield.com.au${page.path}">`),
      'served the app shell instead of the landing page');
    assert.ok(html.length < 40000, `expected the small standalone page, got ${html.length} bytes`);
  });

  test(`${page.path} loads its images and embeds the registration form`, async () => {
    const { page: pg } = await open(base + page.path, STANDALONE);
    const broken = await pg.evaluate(() => Array.from(document.images)
      .filter((i) => !i.complete || i.naturalWidth === 0)
      .map((i) => i.getAttribute('src')));
    assert.deepEqual(broken, [], 'images failed to load');
    if (page.closed) {
      assert.equal(await pg.locator('iframe[src*="leadconnectorhq"]').count(), 0, 'the closed round still embeds the payment form');
      assert.match(await pg.locator('#signup').innerText(), /Registrations for this round have closed/);
      assert.equal(await pg.locator('a[href="tel:+61482075085"]').count() > 0, true);
      assert.equal(await pg.locator('a[href="https://knightfitness-morayfield.com.au/get-started"]').count() > 0, true);
      await pg.close();
      return;
    }
    if (page.registrationForm) {
      // HighLevel's paid registration form: blocked here like every third-party host (EXTERNAL), so only its embed is checked.
      assert.equal(await pg.locator(`iframe[src*="widget/form/${page.registrationForm}"]`).count(), 1, 'the registration form is not embedded');
      await pg.close();
      return;
    }
    const frame = `iframe[data-kf-form][src*="src=${page.formSource}"]`;
    assert.equal(await pg.locator(frame).count(), 1, `the enquiry form for ${page.formSource} is not embedded`);
    await pg.locator(frame).scrollIntoViewIfNeeded();
    await pg.waitForFunction((sel) => document.querySelector(sel)?.style.height === '731px', frame, { timeout: 5000 });
    await pg.frameLocator(frame).locator('#send').click();
    await pg.waitForURL(base + '/message-received', { timeout: 5000 });
    await pg.close();
  });

  test(`${page.path} counts down to the kickoff and scrolls to the form`, async () => {
    const { page: pg } = await open(base + page.path, STANDALONE);
    // The four counter values are the only tabular-nums text on the page, which
    // is a sturdier handle than the labels around them. Once kickoff has passed
    // the page hides the counter (showCountdown) instead of ticking at zero.
    const readCounter = () => pg.evaluate(() => [...document.querySelectorAll('#dc-root div')]
      .filter((d) => getComputedStyle(d).fontVariantNumeric === 'tabular-nums')
      .map((d) => d.textContent.trim()));
    const kickoff = Date.parse((await pg.locator('script[type="text/x-dc"]').innerText())
      .match(/const KICKOFF = Date\.parse\('([^']+)'\)/)[1]);
    const first = await readCounter();
    if (Date.now() >= kickoff) {
      assert.deepEqual(first, [], 'countdown should be hidden once the challenge has started');
    } else {
      assert.equal(first.length, 4, `the countdown should show four units, showed ${first.length}`);
      assert.ok(first.every((v) => /^\d+$/.test(v)), `countdown values should be numbers, got ${first.join(':')}`);
      await pg.waitForTimeout(1200);
      assert.notDeepEqual(await readCounter(), first, 'the countdown is frozen');
    }

    if (page.closed) {
      const href = await pg.locator('#dc-root header a').last().getAttribute('href');
      assert.equal(href, 'https://knightfitness-morayfield.com.au/get-started');
      await pg.close();
      return;
    }
    // The header CTA scrolls the registration card up under the sticky header
    // rather than navigating anywhere, so check where the card ends up.
    await pg.locator('#dc-root header button').first().click();
    await pg.waitForFunction(
      () => Math.abs(document.getElementById('signup').getBoundingClientRect().top - 80) < 12,
      undefined,
      { timeout: 5000 }
    );
    await pg.close();
  });

  test(`${page.path} is reachable by clicking through from the site`, async () => {
    const { page: pg } = await open(base + '/6-week-challenge');
    const link = pg.locator(`#dc-root a[href="${page.path}"]`).first();
    assert.ok(await link.count(), `no link to ${page.path} on /6-week-challenge`);
    await link.click();
    await pg.waitForURL(base + page.path);
    await pg.waitForFunction((t) => document.title === t, page.title, { timeout: 15000 });
    await pg.close();
  });

  test(`${page.path} does not collide, clip or scroll sideways at any phone width`, async () => {
    for (const width of [320, 360, 390, 430]) {
      const { page: pg } = await open(base + page.path, { ...STANDALONE, width, height: 800 });
      // The page wrapper sets overflow-x: hidden, so a column that cannot shrink
      // — a bare minmax(330px, 1fr), say — is silently cropped instead of
      // producing a sideways scrollbar. Measure the content, not the scrollbar.
      const clipped = await pg.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        return [...document.querySelectorAll('#dc-root *')]
          .filter((el) => el.children.length === 0 && (el.textContent.trim() || el.tagName === 'IMG'))
          // The oversized "42" watermarks and the marquee run off-screen by design.
          .filter((el) => getComputedStyle(el).position !== 'absolute' && !el.closest('[data-marquee]'))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > vw + 1 || r.left < -1);
          })
          .map((el) => `"${(el.textContent.trim() || el.getAttribute('alt') || 'image').slice(0, 30)}"`);
      });
      assert.deepEqual(clipped, [], `${page.path} at ${width}px: content is cut off`);

      const problem = await pg.evaluate(() => {
        const boxes = [...document.querySelectorAll('#dc-root header *')]
          .filter((e) => e.children.length === 0 && e.getBoundingClientRect().width > 0)
          .map((e) => { const r = e.getBoundingClientRect();
            return { text: (e.textContent || 'image').trim().slice(0, 20) || 'image', x: r.x, right: r.right }; });
        for (let i = 0; i < boxes.length - 1; i++) {
          if (boxes[i].right > boxes[i + 1].x + 1) return `"${boxes[i].text}" overlaps "${boxes[i + 1].text}"`;
        }
        const scroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        return scroll > 0 ? `page scrolls sideways by ${scroll}px` : null;
      });
      assert.equal(problem, null, `${page.path} at ${width}px: ${problem}`);
      if (shots && width === 390) await pg.screenshot({ path: join(shots, `${page.path.slice(1)}-mobile.png`), fullPage: true });
      await pg.close();
    }
  });
}
