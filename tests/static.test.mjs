// Checks the built site in dist/ without a browser. Run `npm run build` first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, DIST } from '../scripts/serve-dist.mjs';

const SITE = 'https://knightfitness-morayfield.com.au';

/** route -> built file */
export const ROUTES = {
  '/': 'index.html',
  '/about': 'about/index.html',
  '/your-first-visit': 'your-first-visit/index.html',
  '/schedule': 'schedule/index.html',
  '/reviews': 'reviews/index.html',
  '/contact': 'contact/index.html',
  '/get-started': 'get-started/index.html',
  '/thank-you': 'thank-you/index.html',
  '/message-received': 'message-received/index.html',
  '/privacy': 'privacy/index.html',
  '/404': '404.html',
};

const REQUIRED_REDIRECTS = {
  '/6-week-challenge': '/',
  '/6-week-challenge/': '/',
  '/42-hard': '/',
  '/42-hard.html': '/',
  '/home': '/',
  '/price': '/get-started',
  '/prices': '/get-started',
  '/team-training': '/about',
  '/contact-us': '/contact',
  '/contact-us2-903709': '/contact',
  '/get-started2-703458': '/get-started',
  '/get-started2': '/get-started',
};

const pages = new Map();
async function html(route) {
  if (!pages.has(route)) pages.set(route, await readFile(join(DIST, ROUTES[route]), 'utf8'));
  return pages.get(route);
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};
const findTag = (src, re) => (src.match(re) || [])[0] || '';
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

test('dist/ has every route, favicon.ico, robots.txt and sitemap-index.xml', () => {
  assert.ok(existsSync(DIST), 'dist/ is missing — run `npm run build` first');
  for (const [route, file] of Object.entries(ROUTES)) {
    assert.ok(existsSync(join(DIST, file)), `${route} was not built (${file})`);
  }
  for (const file of ['favicon.ico', 'robots.txt', 'sitemap-index.xml']) {
    assert.ok(existsSync(join(DIST, file)), `dist/${file} is missing`);
  }
});

test('robots.txt and the sitemap point at the live domain and skip noindex pages', async () => {
  const robots = await readFile(join(DIST, 'robots.txt'), 'utf8');
  assert.match(robots, /Sitemap: https:\/\/knightfitness-morayfield\.com\.au\/sitemap-index\.xml/);
  const index = await readFile(join(DIST, 'sitemap-index.xml'), 'utf8');
  const child = /<loc>https:\/\/knightfitness-morayfield\.com\.au\/(sitemap-\d+\.xml)<\/loc>/.exec(index);
  assert.ok(child, 'sitemap-index.xml does not list a child sitemap on the live domain');
  const map = await readFile(join(DIST, child[1]), 'utf8');
  for (const route of ['/about', '/your-first-visit', '/schedule', '/reviews', '/contact', '/get-started', '/privacy']) {
    assert.ok(map.includes(`<loc>${SITE}${route}</loc>`), `sitemap is missing ${route}`);
  }
  for (const route of ['/thank-you', '/message-received', '/404']) {
    assert.ok(!map.includes(`${SITE}${route}<`), `sitemap lists ${route}`);
  }
});

test('every page has a unique title, a description, a canonical URL, Open Graph tags, favicons and tracking', async () => {
  const titles = new Map();
  const descriptions = new Map();
  for (const route of Object.keys(ROUTES)) {
    const src = await html(route);
    const title = (/<title>([^<]*)<\/title>/.exec(src) || [])[1];
    assert.ok(title && title.trim(), `${route} has no <title>`);
    assert.ok(!titles.has(title), `${route} repeats the title of ${titles.get(title)}: ${title}`);
    titles.set(title, route);

    const descTag = findTag(src, /<meta[^>]*name="description"[^>]*>/);
    const desc = attr(descTag, 'content');
    assert.ok(desc && desc.trim().length > 30, `${route} has no meaningful meta description`);
    assert.ok(!descriptions.has(desc), `${route} repeats the description of ${descriptions.get(desc)}`);
    descriptions.set(desc, route);

    const canonTag = findTag(src, /<link[^>]*rel="canonical"[^>]*>/);
    const canon = attr(canonTag, 'href');
    assert.ok(canon, `${route} has no canonical link`);
    const want = route === '/' ? `${SITE}/` : `${SITE}${route}`;
    assert.equal(canon, want, `${route} canonical`);

    const og = (p) => attr(findTag(src, new RegExp(`<meta[^>]*property="${p}"[^>]*>`)), 'content');
    assert.ok(og('og:title'), `${route} has no og:title`);
    assert.ok(og('og:description'), `${route} has no og:description`);
    assert.equal(og('og:image'), `${SITE}/assets/og-image.jpg`, `${route} og:image`);
    assert.ok(og('og:url')?.startsWith(SITE), `${route} og:url`);

    assert.match(src, /<link[^>]*href="\/favicon\.ico"/, `${route} does not link /favicon.ico`);
    assert.match(src, /<link[^>]*href="\/assets\/favicon-180\.png"/, `${route} does not link the apple-touch-icon`);
    assert.match(src, /<script[^>]*src="\/assets\/kf-tracking\.js(\?v=\d+)?"/, `${route} does not load /assets/kf-tracking.js`);
    const head = src.slice(0, src.indexOf('</head>'));
    assert.match(head, /\/assets\/kf-tracking\.js/, `${route} loads kf-tracking.js outside <head>`);
    assert.match(src, /<html[^>]*lang="en-AU"/, `${route} lang`);
    assert.ok(!/astro-view-transitions|ClientRouter|data-astro-transition|astro:transitions/.test(src), `${route} uses view transitions`);
  }
});

test('confirmation pages are noindex and fire kfTrackLead exactly as the old site did', async () => {
  const want = {
    '/thank-you': "window.kfTrackLead({ site: 'morayfield', source: 'morayfield-3-day-pass' })",
    '/message-received': "window.kfTrackLead({ site: 'morayfield', source: 'morayfield-message' })",
  };
  for (const [route, call] of Object.entries(want)) {
    const src = await html(route);
    assert.match(src, /<meta[^>]*content="noindex, nofollow"[^>]*name="robots"|<meta[^>]*name="robots"[^>]*content="noindex, nofollow"/, `${route} is indexable`);
    assert.ok(src.includes(call), `${route} lost its kfTrackLead call`);
    assert.ok(src.includes('if (window.kfTrackLead)'), `${route} calls kfTrackLead without guarding for it`);
  }
});

test('the tracking script ships unchanged with the GA4 and Meta Pixel IDs', async () => {
  const shipped = await readFile(join(DIST, 'assets/kf-tracking.js'), 'utf8');
  const source = await readFile(join(ROOT, 'public/assets/kf-tracking.js'), 'utf8');
  assert.equal(shipped, source, 'dist/assets/kf-tracking.js differs from public/assets/kf-tracking.js');
  assert.match(shipped, /GA4_ID = 'G-LPDJZ1128B'/);
  assert.match(shipped, /META_PIXEL_ID = '408666429737807'/);
  assert.match(shipped, /window\.kfTrackLead = function/);
});

test('nothing links to or mentions the retired 42 Hard / 6 Week Challenge pages', async () => {
  for (const route of Object.keys(ROUTES)) {
    const src = await html(route);
    assert.ok(!/\/42-hard|\/6-week-challenge/i.test(src), `${route} references a retired page`);
    assert.ok(!/href="[^"]*(42-hard|6-week|six-week)[^"]*"/i.test(src), `${route} links to a retired page`);
  }
  assert.ok(!existsSync(join(DIST, '42-hard')) && !existsSync(join(DIST, '6-week-challenge')), 'a retired page was built');
});

test('the enquiry form iframes keep their exact Knight Admin URLs and confirmation pages', async () => {
  const base = 'https://knight-agent.vercel.app/form/enquiry?embed=1&site=morayfield&program=not-sure-yet&fix=program&src=';
  const want = {
    '/': [['morayfield-home-3-day-pass', '/thank-you']],
    '/get-started': [['morayfield-get-started-3-day-pass', '/thank-you']],
    '/contact': [['morayfield-contact', '/message-received']],
    '/reviews': [['morayfield-reviews', '/message-received']],
  };
  for (const [route, forms] of Object.entries(want)) {
    const src = await html(route);
    const frames = [...src.matchAll(/<iframe[^>]*data-kf-form[^>]*>/g)].map((m) => m[0]);
    assert.equal(frames.length, forms.length, `${route} should have ${forms.length} enquiry form(s)`);
    forms.forEach(([srcParam, thanks], i) => {
      assert.equal(decode(attr(frames[i], 'src')), base + srcParam, `${route} form URL`);
      assert.equal(attr(frames[i], 'data-thanks'), thanks, `${route} form confirmation page`);
    });
  }
});

test('the Google Maps embed is on the homepage and the contact page', async () => {
  for (const route of ['/', '/contact']) {
    const src = await html(route);
    assert.ok(
      decode(src).includes('https://www.google.com/maps?q=125+Morayfield+Road,+Caboolture+South+QLD+4510&output=embed'),
      `${route} lost its map`
    );
  }
});

test('vercel.json is set up for Astro static output with every permanent redirect and no SPA catch-all', async () => {
  const cfg = JSON.parse(await readFile(join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(cfg.framework, 'astro');
  assert.equal(cfg.buildCommand, 'npm run build');
  assert.equal(cfg.outputDirectory, 'dist');
  assert.equal(cfg.trailingSlash, false);
  assert.equal(cfg.cleanUrls, true);
  const redirects = new Map((cfg.redirects || []).map((r) => [r.source, r]));
  for (const [source, destination] of Object.entries(REQUIRED_REDIRECTS)) {
    const r = redirects.get(source);
    assert.ok(r, `missing redirect ${source}`);
    assert.equal(r.destination, destination, `${source} destination`);
    assert.equal(r.permanent, true, `${source} is not permanent`);
  }
  for (const r of cfg.redirects) {
    const dest = r.destination === '/' ? '/' : r.destination;
    assert.ok(ROUTES[dest], `${r.source} redirects to ${dest}, which is not a built route`);
  }
  for (const rw of cfg.rewrites || []) {
    assert.ok(!/index\.html$/.test(rw.destination), `SPA catch-all rewrite still present: ${rw.source} -> ${rw.destination}`);
    assert.notEqual(rw.source, '/(.*)', 'catch-all rewrite still present');
  }
  const header = (source) => (cfg.headers || []).find((h) => h.source === source);
  for (const source of ['/assets/(.*)', '/_astro/(.*)']) {
    const h = header(source);
    assert.ok(h, `no Cache-Control header for ${source}`);
    assert.ok(
      h.headers.some((x) => x.key === 'Cache-Control' && /max-age=31536000/.test(x.value) && /immutable/.test(x.value)),
      `${source} is not cached immutably`
    );
  }
});

test('every /assets/img and /assets/video file referenced by a page exists in dist/', async () => {
  const seen = new Set();
  for (const route of Object.keys(ROUTES)) {
    const src = await html(route);
    for (const m of src.matchAll(/\/assets\/(?:img|video)\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp|avif|mp4)/g)) seen.add(m[0]);
  }
  assert.ok(seen.size > 40, `only ${seen.size} media references found`);
  const missing = [...seen].filter((p) => !existsSync(join(DIST, p)));
  assert.deepEqual(missing, [], `missing media: ${missing.join(', ')}`);
});

test('all 8 member stories keep their own H.264 video, poster and name', async () => {
  const src = await html('/');
  const cards = [...src.matchAll(/<button[^>]*data-story-card[^>]*>/g)].map((m) => m[0]);
  assert.equal(cards.length, 8, 'expected 8 member story cards');
  const want = [
    ['story-winter-warrior', 'Consistency that finally clicked'],
    ['story-bike-woman', 'More energy day to day'],
    ['story-noticeboard', 'Harvey &amp; Linda'],
    ['story-coach', 'Ruby'],
    ['story-bikes', 'Steve Pretsel'],
    ['story-hyped', 'Jo'],
    ['story-floor', 'Vinay Gosain'],
    ['story-kettlebells', 'Best decision I made'],
  ];
  want.forEach(([file, name], i) => {
    assert.equal(attr(cards[i], 'data-story-video'), `/assets/video/${file}.mp4`);
    assert.equal(attr(cards[i], 'data-story-poster'), `/assets/img/${file}.webp`);
    assert.equal(attr(cards[i], 'data-story-name'), name);
  });
});

test('the hero is one headline, one button to #book and the unobstructed session-group photo', async () => {
  const src = await html('/');
  const start = src.indexOf('data-kf-hero');
  assert.ok(start > 0, 'the homepage hero is missing');
  const hero = src.slice(start, src.indexOf('</section>', start));
  assert.equal((hero.match(/<img\b/g) || []).length, 1, 'the hero should render exactly one photo <img>');
  for (const file of [
    'hero-session-1100.avif',
    'hero-session-800.avif',
    'hero-session-1100.webp',
    'hero-session-800.webp',
    'hero-session-phone-828.avif',
    'hero-session-phone-480.avif',
    'hero-session-phone-828.webp',
    'hero-session-phone-480.webp',
  ]) {
    assert.ok(hero.includes(`/assets/img/${file}`), `the hero is missing ${file}`);
    assert.ok(existsSync(join(DIST, 'assets/img', file)), `${file} was not built`);
  }
  assert.equal(attr(findTag(hero, /<img\b[^>]*>/), 'src'), '/assets/img/session-group.jpg');
  assert.ok(!/hero-group-/.test(src), 'the homepage still references the old hero-group photo');
  const preloads = src.match(/<link[^>]*rel="preload"[^>]*as="image"[^>]*>/g) || [];
  assert.equal(preloads.length, 2, 'the homepage should preload the desktop and phone hero photo');
  assert.ok(preloads.every((l) => /hero-session-/.test(l)), 'the preloads should point at the new hero photo');
  const session = src.slice(src.indexOf('What a session looks like'), src.indexOf('id="stories"'));
  assert.ok(session.includes('keri-coaching-43.jpg'), 'section 2 should keep the Keri coaching photo');
  assert.ok(!session.includes('session-group'), 'the hero photo should not repeat in section 2');
  assert.match(hero, /125 Morayfield Road · Men &amp; Women/);
  assert.ok(!/<video\b/.test(hero), 'the hero should not have a video card');
  assert.ok(!/gradient|bg-black\/|backdrop-blur/.test(hero), 'the hero photo should not sit under a dark veil');
  assert.ok(!/absolute/.test(hero), 'nothing should be layered over the hero photo');
  assert.equal((hero.match(/class="[^"]*kf-btn\b/g) || []).length, 1, 'the hero should have one button');
  const cta = findTag(hero, /<a\b[^>]*kf-btn[^>]*>/);
  assert.equal(attr(cta, 'href'), '#book', 'the hero button should go to the enquiry form');
  assert.match(attr(cta, 'class'), /kf-btn-bright/);
  assert.match(hero, /kf-btn-bright[^>]*>Claim your 3-day pass</);
  assert.match(hero, /href="#timetable"[^>]*>\s*See the timetable\s*</);
  assert.match(
    hero,
    /45-minute coached sessions in Morayfield for every fitness level\. Come try your first three sessions free\./,
  );
  const h1 = decode(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(hero)[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  assert.equal(h1, 'Get fit, get strong, and actually enjoy turning up.');
});

test('the homepage has no em dashes, including its title', async () => {
  const src = await html('/');
  const visible = src.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  assert.ok(!visible.includes('\u2014') && !visible.includes('&mdash;'), 'the homepage still has an em dash');
  assert.ok(!src.includes('\u2014'), 'the homepage source still has an em dash');
});

test('real facts from the previous site are preserved', async () => {
  const all = (await Promise.all(Object.keys(ROUTES).map(html))).join('\n');
  for (const fact of [
    '125 Morayfield Road, Caboolture South QLD 4510',
    '0482 075 085',
    'info@knightfitness.com.au',
    'Rated 5.0 on Google',
    'Grant Piper',
    'Kylie Thompson',
    'Coach Keri',
    'Strength &amp; Conditioning',
    'Tough Enough',
    '5:00am, 6:00am, 9:30am, 4:30pm, 5:20pm, 6:10pm',
    'Each session runs for 45 minutes. No Sunday sessions.',
    'next to Lumus Imaging',
  ]) {
    assert.ok(all.includes(fact), `lost fact: ${fact}`);
  }
  const reviews = JSON.parse(await readFile(join(ROOT, 'src/data/reviews.json'), 'utf8'));
  assert.equal(reviews.length, 75, 'expected all 75 Google reviews');
  const reviewsPage = await html('/reviews');
  assert.equal((reviewsPage.match(/data-review(?=[\s>])/g) || []).length, 75, '/reviews should list all 75 reviews');
  const privacy = await html('/privacy');
  for (const fact of ['Knight Fitness Pty Ltd', 'info@knightfitness.com.au', '125 Morayfield Road', '0482 075 085', 'Google Analytics', 'Meta Pixel']) {
    assert.ok(privacy.includes(fact), `privacy policy is missing ${fact}`);
  }
});

test('the timetable runs six sessions Mon – Thu, four on Friday and two on Saturday', async () => {
  const six = ['5:00am', '6:00am', '9:30am', '4:30pm', '5:20pm', '6:10pm'];
  const want = {
    Monday: six,
    Tuesday: six,
    Wednesday: six,
    Thursday: six,
    Friday: ['5:00am', '6:00am', '9:30am', '4:30pm'],
    Saturday: ['6:00am', '7:00am'],
  };
  const src = await html('/schedule');
  const cards = src.split(/<li class="kf-card/).slice(1);
  for (const [day, slots] of Object.entries(want)) {
    const card = cards.find((c) => c.includes(`>${day}</h3>`));
    assert.ok(card, `/schedule is missing ${day}`);
    assert.match(card, new RegExp(`>${slots.length} sessions<`), `${day} should show ${slots.length} sessions`);
    const got = [...card.slice(card.indexOf(`aria-label="${day} session times"`)).matchAll(/<li[^>]*>([^<]+)<\/li>/g)]
      .map((m) => m[1])
      .slice(0, slots.length + 1);
    assert.deepEqual(got.slice(0, slots.length), slots, `${day} slots`);
  }

  const homeTable = (await html('/')).split('data-kf-timetable')[1];
  assert.ok(homeTable, 'the homepage timetable is missing');
  for (const [day, slots] of Object.entries(want)) {
    const at = homeTable.indexOf(`>${day}</h3>`);
    assert.ok(at > 0, `the homepage timetable is missing ${day}`);
    const row = homeTable.slice(at, homeTable.indexOf('</ul>', homeTable.indexOf(`aria-label="${day} session times"`)));
    assert.match(row, new RegExp(`>${slots.length} sessions<`), `homepage ${day} should show ${slots.length} sessions`);
    const got = [...row.matchAll(/<li[^>]*>\s*([^<]+?)\s*<\/li>/g)].map((m) => m[1]);
    assert.deepEqual(got, slots, `homepage ${day} slots`);
  }

  for (const route of ['/', '/contact']) {
    const text = decode((await html(route)).replace(/<[^>]+>/g, ''));
    assert.ok(text.includes('Mon – Thu: 5:00am, 6:00am, 9:30am, 4:30pm, 5:20pm, 6:10pm'), `${route} Mon – Thu hours`);
    assert.ok(text.includes('Friday: 5:00am, 6:00am, 9:30am, 4:30pm'), `${route} Friday hours`);
    assert.ok(text.includes('Saturday: 6:00am, 7:00am'), `${route} Saturday hours`);
    assert.ok(!text.includes('Tue & Thu'), `${route} still shows a separate Tue & Thu row`);
  }

  const home = await html('/');
  const specs = [...home.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]))
    .flatMap((j) => [j, ...(j['@graph'] || [])])
    .flatMap((j) => j.openingHoursSpecification || []);
  const daysAt = (opens) => specs.find((s) => s.opens === opens)?.dayOfWeek;
  const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  assert.deepEqual(daysAt('09:30'), weekdays);
  assert.deepEqual(daysAt('16:30'), weekdays);
  assert.deepEqual(daysAt('17:20'), ['Monday', 'Tuesday', 'Wednesday', 'Thursday']);
  assert.deepEqual(daysAt('18:10'), ['Monday', 'Tuesday', 'Wednesday', 'Thursday']);
  assert.deepEqual([daysAt('07:00')].flat(), ['Saturday']);
});

test('the 404 page links back home and to get-started', async () => {
  const src = await html('/404');
  assert.match(src, /href="\/"/);
  assert.match(src, /href="\/get-started"/);
});
