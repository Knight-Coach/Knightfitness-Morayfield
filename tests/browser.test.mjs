// Renders the built site (dist/) in headless Chromium against a local server that
// mirrors Vercel's cleanUrls / trailingSlash / redirects / 404 handling.
// Run `npm run build` first. Needs `npx playwright install chromium`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { listen } from '../scripts/serve-dist.mjs';

const ROUTES = [
  '/',
  '/about',
  '/your-first-visit',
  '/schedule',
  '/reviews',
  '/contact',
  '/get-started',
  '/thank-you',
  '/message-received',
  '/privacy',
  '/404',
];
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

const FORM_ORIGIN = 'https://knight-agent.vercel.app';
const FORM_BASE = `${FORM_ORIGIN}/form/enquiry?embed=1&site=morayfield&program=not-sure-yet&fix=program&src=`;
const FORMS = {
  '/': [['morayfield-home-3-day-pass', '/thank-you']],
  '/get-started': [['morayfield-get-started-3-day-pass', '/thank-you']],
  '/contact': [['morayfield-contact', '/message-received']],
  '/reviews': [['morayfield-reviews', '/message-received']],
};

// Third-party hosts are never contacted during the run: Google Maps, GA4 and the
// Meta Pixel are aborted at the browser. The tracking stubs in kf-tracking.js still
// queue their calls, which is what the tracking test reads.
const EXTERNAL = /google\.com\/maps|googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|facebook\.net|facebook\.com|fonts\.g(oogleapis|static)\.com/;

// Knight Admin's enquiry form, as the site sees it: it posts its height as it
// renders and {submitted: true} once sent.
const FAKE_FORM = `<!doctype html><html lang="en"><title>Enquiry</title><body><button id="send">Send</button><script>
  parent.postMessage({ type: 'kf-form', height: 731 }, '*');
  document.getElementById('send').onclick = () => parent.postMessage({ type: 'kf-form', height: 240, submitted: true }, '*');
</script></body></html>`;

let server;
let base;
let browser;

before(async () => {
  const s = await listen(0);
  server = s.server;
  base = s.url;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function open(path, viewport = VIEWPORTS.desktop, { waitUntil = 'load' } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const at = (m.location() && m.location().url) || '';
    if (EXTERNAL.test(at) || EXTERNAL.test(m.text())) return;
    if (/ERR_BLOCKED_BY_CLIENT|net::ERR_FAILED/.test(m.text())) return;
    errors.push(at ? `${m.text()} (${at})` : m.text());
  });
  await page.route((u) => EXTERNAL.test(u.href), (route) => route.abort('blockedbyclient'));
  await page.route(`${FORM_ORIGIN}/**`, (route) => route.fulfill({ contentType: 'text/html', body: FAKE_FORM }));
  const response = await page.goto(base + path, { waitUntil });
  return { page, context, errors, response };
}

/** Scroll the whole page so lazy images and iframes load, then return to the top. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 120));
    window.scrollTo(0, 0);
  });
}

async function visibleImagesLoaded(page) {
  // Every image the layout actually displays must resolve, including the lazy ones
  // further down the page, so ask the browser to fetch them all now.
  await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((img) => (img.loading = 'eager')));
  await page.waitForFunction(
    () =>
      [...document.images]
        .filter((img) => {
          const r = img.getBoundingClientRect();
          const cs = getComputedStyle(img);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && img.getAttribute('src');
        })
        .every((img) => img.complete),
    null,
    { timeout: 20000 }
  );
  return page.evaluate(() =>
    [...document.images]
      .filter((img) => {
        const r = img.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && img.getAttribute('src');
      })
      .map((img) => ({ src: img.currentSrc || img.src, ok: img.complete && img.naturalWidth > 0 }))
  );
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  for (const route of ROUTES) {
    test(`${route} @ ${name} ${viewport.width}px: axe WCAG 2.1 AA, no overflow, images load, no errors`, async () => {
      const { page, context, errors, response } = await open(route, viewport);
      try {
        // /404 requested directly serves 404.html; unknown paths get a real 404 (tested below).
        assert.ok(route === '/404' ? [200, 404].includes(response.status()) : response.status() === 200, `${route} status ${response.status()}`);
        await page.waitForSelector('h1');
        await scrollThrough(page);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .exclude('iframe')
          .analyze();
        const bad = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
        const report = bad
          .map((v) => `${v.impact} ${v.id}: ${v.help}\n` + v.nodes.slice(0, 6).map((n) => `    ${n.target.join(' ')} — ${n.failureSummary?.split('\n').slice(1).join(' ')}`).join('\n'))
          .join('\n');
        assert.equal(bad.length, 0, `axe found serious/critical violations on ${route} @ ${viewport.width}px:\n${report}`);

        const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
        assert.ok(overflow.sw <= overflow.iw + 1, `${route} @ ${viewport.width}px scrolls sideways: ${overflow.sw} > ${overflow.iw}`);

        const images = await visibleImagesLoaded(page);
        assert.ok(images.length > 0, `${route} shows no images`);
        const broken = images.filter((i) => !i.ok).map((i) => i.src);
        assert.deepEqual(broken, [], `${route} @ ${viewport.width}px has broken images`);

        const h1s = await page.locator('h1').count();
        assert.equal(h1s, 1, `${route} should have exactly one h1`);
        assert.deepEqual(errors, [], `${route} logged errors`);
      } finally {
        await context.close();
      }
    });
  }
}

test('enquiry form iframes carry the exact Morayfield Knight Admin URLs, size to fit, and go to the confirmation page', async () => {
  for (const [route, forms] of Object.entries(FORMS)) {
    const { page, context } = await open(route);
    try {
      const frames = await page.$$eval('iframe[data-kf-form]', (els) => els.map((f) => ({ src: f.src, thanks: f.dataset.thanks, title: f.title })));
      assert.equal(frames.length, forms.length, `${route} form count`);
      forms.forEach(([src, thanks], i) => {
        assert.equal(frames[i].src, FORM_BASE + src, `${route} form URL`);
        assert.equal(frames[i].thanks, thanks, `${route} form confirmation page`);
        assert.ok(frames[i].title, `${route} form has no title`);
      });
      const frame = page.locator('iframe[data-kf-form]').first();
      await frame.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector('iframe[data-kf-form]').style.height === '731px', null, { timeout: 10000 });
      await page.frameLocator('iframe[data-kf-form]').first().locator('#send').click();
      await page.waitForURL((u) => u.pathname === forms[0][1], { timeout: 10000 });
    } finally {
      await context.close();
    }
  }
});

test('GA4 + Meta tracking loads on every page and kfTrackLead fires on the confirmation pages', async () => {
  for (const route of ROUTES) {
    const { page, context } = await open(route);
    try {
      const t = await page.evaluate(() => ({
        lead: typeof window.kfTrackLead,
        version: window.__kfTracking && window.__kfTracking.version,
        ga: (window.dataLayer || []).map((x) => Array.from(x)),
        meta: ((window.fbq && window.fbq.queue) || []).map((x) => Array.from(x)),
        script: !!document.querySelector('head script[src^="/assets/kf-tracking.js"]'),
      }));
      assert.ok(t.script, `${route}: kf-tracking.js is not in <head>`);
      assert.equal(t.lead, 'function', `${route}: kfTrackLead is not defined`);
      assert.equal(t.version, '2');
      assert.ok(t.ga.some((c) => c[0] === 'config' && c[1] === 'G-LPDJZ1128B'), `${route}: GA4 config was not queued`);
      assert.ok(t.meta.some((c) => c[0] === 'init' && c[1] === '408666429737807'), `${route}: Meta Pixel init was not queued`);
      assert.ok(t.meta.some((c) => c[0] === 'track' && c[1] === 'PageView'), `${route}: Meta PageView was not queued`);

      const want = { '/thank-you': 'morayfield-3-day-pass', '/message-received': 'morayfield-message' }[route];
      const gaLead = t.ga.find((c) => c[0] === 'event' && c[1] === 'generate_lead');
      const metaLead = t.meta.find((c) => c[0] === 'track' && c[1] === 'Lead');
      if (want) {
        assert.ok(gaLead, `${route}: GA4 generate_lead was not sent`);
        assert.equal(gaLead[2].site, 'morayfield');
        assert.equal(gaLead[2].lead_source, want);
        assert.ok(metaLead, `${route}: Meta Lead was not sent`);
      } else {
        assert.ok(!gaLead && !metaLead, `${route}: a lead event fired on a non-confirmation page`);
      }
    } finally {
      await context.close();
    }
  }
});

test('all 8 member stories open the modal and play their own local H.264 video with a real picture', async () => {
  for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.phone]) {
    const { page, context, errors } = await open('/', viewport);
    try {
      const cards = page.locator('[data-story-card]');
      assert.equal(await cards.count(), 8, 'expected 8 story cards');
      const modal = page.locator('#kf-story-modal');
      const closers = ['escape', 'button', 'backdrop'];

      for (let i = 0; i < 8; i++) {
        const card = cards.nth(i);
        const want = await card.getAttribute('data-story-video');
        const poster = await card.getAttribute('data-story-poster');
        const posterOk = await card.locator('img').evaluate((img) => img.getAttribute('src'));
        assert.equal(posterOk, poster, `story ${i + 1} card shows the wrong poster`);
        await card.scrollIntoViewIfNeeded();
        await card.click();
        await page.waitForFunction(() => document.getElementById('kf-story-modal').open, null, { timeout: 5000 });
        await page.waitForFunction(
          () => {
            const v = document.getElementById('kf-story-video');
            return v.readyState >= 2 && v.videoWidth > 0;
          },
          null,
          { timeout: 20000 }
        );
        const v = await page.evaluate(() => {
          const el = document.getElementById('kf-story-video');
          return { src: new URL(el.currentSrc).pathname, w: el.videoWidth, h: el.videoHeight, rs: el.readyState, label: document.querySelector('[data-story-label]').textContent };
        });
        assert.equal(v.src, want, `story ${i + 1} plays the wrong video`);
        assert.ok(v.w > 0 && v.h > 0, `story ${i + 1} has no picture`);
        assert.ok(v.rs >= 2, `story ${i + 1} readyState ${v.rs}`);
        assert.equal(v.label, `Story ${i + 1} of 8`);

        const box = await page.locator('#kf-story-video').boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 1, `story ${i + 1} player does not fit the screen`);

        const how = closers[i % closers.length];
        if (how === 'escape') await page.keyboard.press('Escape');
        else if (how === 'button') await modal.locator('[data-story-close]').click();
        else await page.mouse.click(4, 4); // the ::backdrop
        await page.waitForFunction(() => !document.getElementById('kf-story-modal').open, null, { timeout: 5000 });
        const closed = await page.evaluate(() => {
          const el = document.getElementById('kf-story-video');
          return { paused: el.paused, src: el.getAttribute('src') };
        });
        assert.deepEqual(closed, { paused: true, src: null }, `story ${i + 1}: closing with ${how} did not stop and reset the video`);
      }

      // Previous / Next swap the story inside the open modal.
      await cards.nth(2).click();
      await page.waitForFunction(() => document.getElementById('kf-story-modal').open);
      await modal.locator('[data-story-next]').click();
      assert.equal(await page.locator('[data-story-label]').textContent(), 'Story 4 of 8');
      assert.equal(
        await page.evaluate(() => new URL(document.getElementById('kf-story-video').src).pathname),
        await cards.nth(3).getAttribute('data-story-video')
      );
      await modal.locator('[data-story-prev]').click();
      assert.equal(await page.locator('[data-story-label]').textContent(), 'Story 3 of 8');
      await page.keyboard.press('Escape');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('the before & after lightbox opens, steps and closes', async () => {
  const { page, context } = await open('/reviews');
  try {
    const cards = page.locator('[data-tf-card]');
    assert.equal(await cards.count(), 4);
    await cards.nth(0).click();
    await page.waitForFunction(() => document.getElementById('kf-tf-modal').open);
    await page.waitForFunction(() => {
      const i = document.getElementById('kf-tf-img');
      return i.complete && i.naturalWidth > 0;
    });
    await page.locator('[data-tf-next]').click();
    assert.equal(await page.locator('#kf-tf-label').textContent(), 'Real member result 2 of 4');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('kf-tf-modal').open);
  } finally {
    await context.close();
  }
});

test('the charcoal hero shows the bright, unobstructed session-group photo at both widths', async () => {
  for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.phone]) {
    const { page, context } = await open('/', viewport);
    try {
      const hero = await page.evaluate(() => {
        const section = document.querySelector('[data-kf-hero]');
        const img = section.querySelector('img');
        const r = img.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = Math.min(r.top + r.height / 2, innerHeight - 100);
        const top = document.elementFromPoint(cx, Math.max(cy, r.top + 10));
        return {
          imgs: section.querySelectorAll('img').length,
          videos: section.querySelectorAll('video').length,
          complete: img.complete && img.naturalWidth > 0,
          src: img.currentSrc,
          w: r.width,
          h: r.height,
          top: r.top,
          onTop: top === img || img.contains(top) || top?.tagName === 'PICTURE',
          bg: getComputedStyle(section).backgroundColor,
          filter: getComputedStyle(img).filter,
          opacity: getComputedStyle(img).opacity,
          headerBg: getComputedStyle(document.getElementById('header')).backgroundColor,
          fit: getComputedStyle(img).objectFit,
          ratio: r.width / r.height,
        };
      });
      assert.equal(hero.imgs, 1, 'the hero should paint exactly one photo');
      assert.equal(hero.videos, 0, 'the hero should not have a video');
      assert.ok(hero.complete, 'the hero photo did not load');
      assert.match(hero.src, viewport.width < 768 ? /hero-session-phone-(480|828)\.avif/ : /hero-session-(800|1100)\.avif/);
      assert.ok(hero.w > viewport.width * 0.4 && hero.h > 250, `the hero photo is too small (${hero.w}x${hero.h})`);
      assert.ok(hero.top < viewport.height, 'the hero photo starts below the first screen');
      assert.ok(hero.onTop, 'something is layered over the hero photo');
      assert.notEqual(hero.bg, 'rgb(255, 255, 255)', 'the hero should sit on the charcoal band, not plain white');
      assert.equal(hero.headerBg, hero.bg, 'the header and hero should share the charcoal ink');
      assert.ok(hero.fit === 'cover' && hero.ratio > 1.3, `the photo crop should keep the whole group in frame (${hero.ratio})`);
      assert.equal(hero.filter, 'none');
      assert.equal(hero.opacity, '1');
    } finally {
      await context.close();
    }
  }
});

test('the sticky phone bar shows on phones and steps aside while the enquiry form is on screen', async () => {
  const { page, context } = await open('/', VIEWPORTS.phone);
  try {
    const bar = page.locator('[data-kf-mobile-cta]');
    assert.ok(await bar.isVisible(), 'the sticky bar is hidden on a phone');
    assert.equal(await bar.getByRole('link', { name: 'Claim 3 free sessions' }).getAttribute('href'), '/get-started');
    await page.locator('#book iframe[data-kf-form]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('[data-kf-mobile-cta]').hasAttribute('data-hide'), null, { timeout: 5000 });
    assert.equal(await bar.evaluate((el) => el.inert), true, 'the hidden bar can still take focus');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => !document.querySelector('[data-kf-mobile-cta]').hasAttribute('data-hide'), null, { timeout: 5000 });
  } finally {
    await context.close();
  }
  const desk = await open('/', VIEWPORTS.desktop);
  try {
    assert.ok(!(await desk.page.locator('[data-kf-mobile-cta]').isVisible()), 'the sticky bar shows on desktop');
  } finally {
    await desk.context.close();
  }
});

test('both hero links sit fully above the sticky phone bar on first view', async () => {
  const { page, context } = await open('/', VIEWPORTS.phone);
  try {
    const barTop = await page.locator('[data-kf-mobile-cta]').evaluate((el) => el.getBoundingClientRect().top);
    for (const name of ['Claim your 3-day pass', 'See the timetable']) {
      const box = await page.locator('[data-kf-hero]').getByRole('link', { name, exact: true }).boundingBox();
      assert.ok(box, `the hero is missing "${name}"`);
      const bottom = box.y + box.height;
      assert.ok(bottom <= barTop, `"${name}" ends at ${bottom}px, under the sticky bar at ${barTop}px`);
    }
  } finally {
    await context.close();
  }
});

test('the mobile navigation menu opens and closes', async () => {
  const { page, context } = await open('/about', VIEWPORTS.phone);
  try {
    const toggle = page.locator('[data-kf-menu-toggle]');
    const menu = page.locator('#kf-menu');
    assert.ok(await toggle.isVisible(), 'menu button is hidden on a phone');
    assert.ok(!(await menu.isVisible()), 'menu starts open');
    await toggle.click();
    assert.ok(await menu.isVisible(), 'menu did not open');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    const menuAxe = await new AxeBuilder({ page }).include('#header').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const menuBad = menuAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    assert.equal(menuBad.length, 0, `axe found issues in the open mobile menu: ${menuBad.map((v) => v.id).join(', ')}`);
    for (const label of ['Home', 'About', 'Your first visit', 'Schedule', 'Reviews', 'Contact']) {
      assert.ok(await menu.getByRole('link', { name: label, exact: true }).isVisible(), `menu is missing ${label}`);
    }
    await toggle.click();
    assert.ok(!(await menu.isVisible()), 'menu did not close');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.click();
    await page.keyboard.press('Escape');
    assert.ok(!(await menu.isVisible()), 'Escape did not close the menu');
    await toggle.click();
    await menu.getByRole('link', { name: 'Schedule', exact: true }).click();
    await page.waitForURL((u) => u.pathname === '/schedule');
  } finally {
    await context.close();
  }
  const desk = await open('/about', VIEWPORTS.desktop);
  try {
    assert.ok(!(await desk.page.locator('[data-kf-menu-toggle]').isVisible()), 'menu button shows on desktop');
    assert.ok(await desk.page.getByRole('navigation', { name: 'Main' }).isVisible(), 'desktop nav is hidden');
  } finally {
    await desk.context.close();
  }
});

test('the FAQ accordion toggles', async () => {
  for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.phone]) {
    const { page, context } = await open('/your-first-visit', viewport);
    try {
      const items = page.locator('details[data-kf-faq]');
      assert.equal(await items.count(), 6);
      const first = items.first();
      assert.equal(await first.evaluate((d) => d.open), false);
      await first.locator('summary').click();
      assert.equal(await first.evaluate((d) => d.open), true);
      assert.ok(await first.locator('p').isVisible());
      await first.locator('summary').click();
      assert.equal(await first.evaluate((d) => d.open), false);
    } finally {
      await context.close();
    }
  }
});

test('reviews search, sort and show-more work', async () => {
  const { page, context } = await open('/reviews', VIEWPORTS.phone);
  try {
    const visible = () => page.locator('[data-review]:not([hidden])').count();
    assert.equal(await visible(), 20);
    await page.locator('[data-review-more]').click();
    assert.equal(await visible(), 75);
    await page.locator('#kf-review-search').fill('Teresa');
    assert.ok((await visible()) >= 1);
    assert.match(await page.locator('[data-review-count]').textContent(), /matching review/);
    await page.locator('#kf-review-search').fill('zzzzqqq');
    assert.equal(await visible(), 0);
    assert.ok(await page.locator('[data-review-empty]').isVisible());
    await page.locator('[data-review-clear]').click();
    await page.locator('[data-sort="longest"]').click();
    assert.equal(await page.locator('[data-sort="longest"]').getAttribute('aria-pressed'), 'true');
    const toggle = page.locator('[data-review-toggle]').first();
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  } finally {
    await context.close();
  }
});

test('old URLs redirect permanently, retired pages land home, and unknown paths get the branded 404', async () => {
  for (const [from, to] of [
    ['/42-hard', '/'],
    ['/6-week-challenge', '/'],
    ['/team-training', '/about'],
    ['/prices', '/get-started'],
  ]) {
    const res = await fetch(base + from, { redirect: 'manual' });
    assert.equal(res.status, 308, `${from} status`);
    assert.equal(res.headers.get('location'), to, `${from} location`);
  }
  const { page, context, response } = await open('/no-such-page');
  try {
    assert.equal(response.status(), 404);
    assert.match(await page.locator('h1').textContent(), /couldn't find/i);
    assert.ok(await page.locator('main a[href="/get-started"]').first().isVisible());
  } finally {
    await context.close();
  }
});
