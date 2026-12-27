// Checks that need no browser: file integrity, SEO plumbing, vendored dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import {
  ROOT, SITE, read, routesFromIndex, indexableUrls, knownPaths,
  ENTRY_POINTS, CONFIRMATION_PAGES, LANDING_PAGES, STANDALONE_PAGES, FORM_ORIGIN
} from './helpers.mjs';

const exists = (rel) => access(resolve(ROOT, rel)).then(() => true, () => false);

test('every asset referenced by an HTML entry point exists on disk', async () => {
  for (const entry of ENTRY_POINTS) {
    const html = await read(entry);
    const refs = new Set(html.match(/assets\/[A-Za-z0-9_./@-]+/g));
    assert.ok(refs.size > 0, `${entry} references no assets`);
    const missing = [];
    for (const ref of refs) if (!(await exists(ref))) missing.push(ref);
    assert.deepEqual(missing, [], `missing assets referenced by ${entry}`);
  }
});

test('every file under assets/ is referenced by an HTML entry point', async () => {
  const html = (await Promise.all(ENTRY_POINTS.map(read))).join('\n');
  const walk = async (dir) => {
    const out = [];
    for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) out.push(...(await walk(rel)));
      else out.push(rel);
    }
    return out;
  };
  const files = (await walk('assets')).filter((f) => !f.endsWith('/LICENSE'));
  const unused = files.filter((f) => !html.includes(f));
  assert.deepEqual(unused, []);
});

test('sitemap.xml lists exactly the routes in index.html plus the landing pages', async () => {
  const xml = await read('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  assert.deepEqual(locs, (await indexableUrls()).sort());
});

test('robots.txt allows crawling and points at the sitemap', async () => {
  const txt = await read('robots.txt');
  assert.match(txt, /^Allow: \/$/m);
  assert.match(txt, new RegExp(`^Sitemap: ${SITE.replace(/\./g, '\\.')}/sitemap\\.xml$`, 'm'));
});

test('vercel.json routes the standalone pages before the catch-all, and redirects only to real routes', async () => {
  const cfg = JSON.parse(await read('vercel.json'));
  const slugs = await knownPaths();
  // Order matters: Vercel takes the first matching rewrite, so the catch-all
  // that feeds the single-page app has to come last or it swallows the
  // confirmation pages and every form submission lands on the home page.
  assert.deepEqual(cfg.rewrites, [
    ...STANDALONE_PAGES.map((p) => ({ source: p.path, destination: `/${p.file}` })),
    { source: '/(.*)', destination: '/index.html' }
  ]);
  for (const page of STANDALONE_PAGES) {
    assert.ok(
      cfg.headers.some((h) => h.source === `/${page.file}`),
      `${page.file} needs a revalidate cache header like index.html`
    );
  }
  assert.equal(cfg.framework, null, 'framework must be the Other preset');
  assert.equal(cfg.installCommand, '', 'installs must be skipped so the dev package.json never runs on Vercel');
  for (const r of cfg.redirects) {
    assert.ok(slugs.has(r.destination), `redirect ${r.source} points at unknown route ${r.destination}`);
    assert.ok(!slugs.has(r.source), `redirect ${r.source} would shadow a live route`);
    assert.equal(r.permanent, true, `${r.source} should be a permanent redirect`);
  }
});

test('index.html keeps the Search Console verification tag and absolute social image URLs', async () => {
  const html = await read('index.html');
  assert.match(html, /<meta name="google-site-verification" content="wPEI4AUmJK-R1IlC3kCtrHCOIJxc0Zu-cQ5fQK8vMT0" \/>/);
  assert.match(html, new RegExp(`<meta property="og:image" content="${SITE}/assets/og-image.jpg" />`));
  assert.match(html, new RegExp(`<meta name="twitter:image" content="${SITE}/assets/og-image.jpg" />`));
  assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}/" />`));
  assert.match(html, /"@type": "HealthClub"/);
});

test('local copy does not publish a stale Google review count or the old postal suburb', async () => {
  const pages = ['index.html', 'thank-you.html', 'message-received.html', '42-hard.html'];
  for (const file of pages) {
    const html = await read(file);
    assert.doesNotMatch(html, /256 Google|256 five-star|256 locals|256 reasons|from 256|value: '256'|target = 256/);
    assert.doesNotMatch(html, /Morayfield QLD 4506|\b4506\b/);
    assert.doesNotMatch(html, /aggregateRating/);
  }
  const html = await read('index.html');
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, 'site-wide structured data is missing');
  const data = JSON.parse(block[1]);
  assert.equal(data['@type'], 'HealthClub');
  assert.equal(data.name, 'Knight Fitness Morayfield');
  assert.equal(data.url, `${SITE}/`);
  assert.equal(data.telephone, '+61482075085');
  assert.equal(data.address.streetAddress, '125 Morayfield Road');
  assert.equal(data.address.addressLocality, 'Caboolture South');
  assert.equal(data.address.addressRegion, 'QLD');
  assert.equal(data.address.postalCode, '4510');
  assert.equal(data.address.addressCountry, 'AU');
  assert.equal(data.geo['@type'], 'GeoCoordinates');
  assert.equal(typeof data.geo.latitude, 'number');
  assert.equal(typeof data.geo.longitude, 'number');
  assert.ok(data.openingHoursSpecification.length >= 4, 'session hours should be in the structured data');
  assert.equal(data.parentOrganization.name, 'Knight Fitness');
  assert.equal(data.parentOrganization.url, 'https://knightfitness.com.au');
  assert.equal(data.aggregateRating, undefined);
  assert.equal(data.reviewCount, undefined);
  assert.ok(data.sameAs.some((url) => url.includes('facebook.com')));
  assert.ok(data.sameAs.some((url) => url.includes('instagram.com')));
  assert.ok(data.sameAs.some((url) => url.includes('google.com/maps')));
  const home = (await routesFromIndex()).find((r) => r.page === 'home');
  assert.match(home.title, /Gym in Morayfield/);
  assert.match(home.desc, /Morayfield/);
  assert.match(home.desc, /Caboolture/);
  assert.match(home.desc, /Burpengary/);
  assert.doesNotMatch(home.desc, /256/);
  assert.match(html, /Get directions/);
  assert.match(html, /maps\?q=125\+Morayfield\+Road,\+Caboolture\+South\+QLD\+4510&output=embed/);
  assert.doesNotMatch(html, /<video\b[^>]*\ssrc=/, 'a video src in the HTML is downloaded on every route');
  assert.match(html, /lang="en-AU"/);
});

test('index.html keeps the FILE_MODE fallback that makes local double-click preview work', async () => {
  const html = await read('index.html');
  assert.match(html, /const FILE_MODE = window\.location\.protocol === 'file:'/);
});

test('the app component defines each lifecycle method once', async () => {
  // A class body with two methods of the same name keeps only the last, with no warning.
  // Two componentDidUpdates is how the member stories stopped playing: the first, which
  // hydrated the story player, was silently replaced by the second.
  const html = await read('index.html');
  for (const name of ['componentDidMount', 'componentDidUpdate', 'componentWillUnmount', 'hydrateStoryVideos']) {
    const defs = html.match(new RegExp(`^\\s+${name}\\s*\\([^)]*\\)\\s*\\{`, 'gm')) || [];
    assert.equal(defs.length, 1, `${name} is defined ${defs.length} times in index.html`);
  }
});

test('each member story has its own poster, carried in data-poster rather than a fetched attribute', async () => {
  const html = await read('index.html');
  const block = html.match(/storyData\(\) \{\s*return \[([\s\S]*?)\]\.map/);
  assert.ok(block, 'storyData() not found');
  const posters = [...block[1].matchAll(/poster: '([^']+)'/g)].map((m) => m[1]);
  const videos = [...block[1].matchAll(/video: STORY_VIDEOS\[(\d+)\]/g)].map((m) => Number(m[1]));
  const hosted = [...html.matchAll(/'assets\/video\/(story-[a-z-]+\.mp4)'/g)].map((m) => m[1]);
  assert.equal(posters.length, 8, 'expected 8 story posters');
  assert.deepEqual(videos, [0, 1, 2, 3, 4, 5, 6, 7], 'storyData is not wired to STORY_VIDEOS in order');
  assert.equal(new Set(posters).size, posters.length, `story posters repeat: ${posters.join(', ')}`);
  assert.equal(new Set(hosted).size, 8, `story videos repeat or are missing: ${hosted.join(', ')}`);
  for (const p of posters) assert.match(p, /^assets\/img\/story-[a-z-]+\.webp$/);
  for (const v of hosted) assert.match(v, /^story-[a-z-]+\.mp4$/);
  assert.match(html, /<video data-src="\{\{ s\.video \}\}" data-poster="\{\{ s\.poster \}\}"/);
  assert.doesNotMatch(html, /<video\b[^>]*\sposter=/, 'a poster in the HTML is fetched on every route');
});

test('vendored React matches the SRI hashes support.js expects from unpkg', async () => {
  const runtime = await read('support.js');
  const html = await read('index.html');
  const sri = (name) => runtime.match(new RegExp(`${name} = "(sha384-[^"]+)"`))[1];
  const url = (name) => runtime.match(new RegExp(`${name} = "https://unpkg.com/([^"]+)"`))[1];
  const pairs = [
    ['REACT_URL', 'REACT_SRI', 'react'],
    ['REACT_DOM_URL', 'REACT_DOM_SRI', 'react-dom']
  ];
  for (const [urlKey, sriKey, pkg] of pairs) {
    const version = url(urlKey).match(new RegExp(`^${pkg}@([0-9.]+)/`))[1];
    const rel = `assets/vendor/${pkg}-${version}.production.min.js`;
    assert.match(html, new RegExp(`<script defer(?: fetchpriority="low")? src="\\./${rel.replace(/\./g, '\\.')}"></script>`), `${rel} must be loaded before support.js`);
    const buf = await readFile(resolve(ROOT, rel));
    const hash = 'sha384-' + createHash('sha384').update(buf).digest('base64');
    assert.equal(hash, sri(sriKey), `${rel} is not the same build support.js pins`);
  }
  const head = html.slice(0, html.indexOf('</head>'));
  const order = ['src="./assets/vendor/react-1', 'src="./assets/vendor/react-dom-', 'src="./support.js"'].map((s) => head.indexOf(s));
  assert.ok(order[0] < order[1] && order[1] < order[2], 'React, then ReactDOM, then support.js');
});

test('index.html does not import JSX modules that would pull Babel from unpkg at runtime', async () => {
  const html = await read('index.html');
  assert.doesNotMatch(html, /<x-import/);
});

// ---------------------------------------------------------------------------
// The standalone pages. Each is served as its own file rather than as a route
// of the single-page app, so each needs its own checks. They all arrive as
// self-extracting exports that inline React, the runtime, the fonts and every
// image, and every one of them has to be stripped back to the shared files.
// ---------------------------------------------------------------------------

for (const page of STANDALONE_PAGES) {
  test(`${page.file} reuses the shared runtime instead of bundling its own`, async () => {
    const html = await read(page.file);
    const head = html.slice(0, html.indexOf('</head>'));
    const order = [
      'src="./assets/vendor/react-18.3.1.production.min.js"',
      'src="./assets/vendor/react-dom-18.3.1.production.min.js"',
      'src="./support.js"'
    ].map((s) => head.indexOf(s));
    assert.ok(order.every((i) => i !== -1), 'React, ReactDOM and support.js must all be loaded');
    assert.ok(order[0] < order[1] && order[1] < order[2], 'React, then ReactDOM, then support.js');
  });

  test(`${page.file} carries no leftover bundler payload`, async () => {
    const html = await read(page.file);
    // All of it is already in this repo, so none of it should survive the import.
    assert.doesNotMatch(html, /base64,/, 'an inlined data URI survived');
    assert.doesNotMatch(html, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/, 'a bundler resource id survived');
    assert.doesNotMatch(html, /__bundler/, 'bundler scaffolding survived');
    assert.doesNotMatch(html, /\/\/unpkg\.com\//, 'a CDN script URL survived');
    assert.ok(html.length < 40000, `page should stay small, is ${html.length} bytes`);
  });

  test(`${page.file} loads the shared webfonts from Google rather than inlining them`, async () => {
    const html = await read(page.file);
    // The export ships eleven woff2 subsets inline, about 300KB. The rest of the
    // site links the same two families from Google Fonts, so the pages share a
    // cache entry instead of each carrying their own copy.
    assert.doesNotMatch(html, /@font-face/, 'inlined webfonts survived the import');
    assert.match(html, /fonts\.googleapis\.com\/css2\?family=Inter[^"]*Plus\+Jakarta\+Sans/);
  });

  test(`${page.file} never leaves a template hole in a src the parser fetches`, async () => {
    const html = await read(page.file);
    // The parser fetches a src as it reads the tag, before the runtime can
    // substitute anything, so `src="{{ x }}"` is a wasted request on every page
    // load. Deferring the fetch with loading="lazy" is what buys the runtime the
    // time to fill the hole in; anything eager needs a real URL in the markup,
    // or the data-src hydration index.html uses for <video>.
    const eager = [...html.matchAll(/<[a-z]+[^>]*\ssrc="[^"]*\{\{[^>]*>/gi)]
      .map((m) => m[0])
      .filter((tag) => !/loading="lazy"/.test(tag))
      .map((tag) => tag.slice(0, 90));
    assert.deepEqual(eager, [], 'an eagerly fetched src still holds an unresolved template hole');
  });

  test(`every internal link on ${page.file} points at a path that exists`, async () => {
    const html = await read(page.file);
    const known = await knownPaths();
    const prefix = SITE.replace(/[.]/g, '\\.');
    const internal = [...html.matchAll(new RegExp(`href="${prefix}([^"]*)"`, 'g'))]
      .map((m) => m[1] || '/')
      .filter((p) => !p.startsWith('#'));
    assert.ok(internal.length >= 1, `expected internal links, found ${internal.length}`);
    assert.deepEqual(internal.filter((p) => !known.has(p)), [], 'links to paths the site does not have');
  });
}

// ---------------------------------------------------------------------------
// Confirmation pages only. They exist to be landed on after a form submission,
// never to be found in a search result.
// ---------------------------------------------------------------------------

for (const page of CONFIRMATION_PAGES) {
  test(`${page.file} is excluded from search, and stays out of the sitemap`, async () => {
    const html = await read(page.file);
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
    const xml = await read('sitemap.xml');
    const slug = page.path.slice(1);
    assert.ok(!xml.includes(slug), `a noindex confirmation page must not be in the sitemap`);
  });

  test(`${page.file} keeps the header fix that stops the wordmark colliding`, async () => {
    const html = await read(page.file);
    // Both pages arrived with a logo anchor that had no flex-shrink, so the
    // header row squeezed it and the wordmark slid under the phone number.
    const anchor = html.match(/<a href="https:\/\/knightfitness-morayfield\.com\.au\/" style="([^"]*)"\s*>/);
    assert.ok(anchor, 'logo anchor not found');
    assert.match(anchor[1], /flex-shrink:\s*0/, 'logo anchor must not shrink');
    assert.match(html, /@media \(max-width: 560px\) \{ \.ty-wordmark \{ display: none; \} \}/);
  });

  test(`every internal link on ${page.file} reaches the rest of the site`, async () => {
    const html = await read(page.file);
    const prefix = SITE.replace(/[.]/g, '\\.');
    const internal = [...html.matchAll(new RegExp(`href="${prefix}([^"]*)"`, 'g'))];
    assert.ok(internal.length >= 3, `a confirmation page is a dead end with ${internal.length} links out`);
  });
}

// ---------------------------------------------------------------------------
// The campaign landing pages. Public, indexed, and each one carries its own
// canonical, social card and structured data because the router's copy of that
// machinery never runs for them.
// ---------------------------------------------------------------------------

for (const page of LANDING_PAGES) {
  test(`${page.file} is indexable and listed in the sitemap`, async () => {
    const html = await read(page.file);
    assert.doesNotMatch(html, /noindex/, 'a campaign landing page must be indexable');
    const xml = await read('sitemap.xml');
    assert.ok(xml.includes(`${SITE}${page.path}</loc>`), `${page.path} is missing from the sitemap`);
  });

  test(`${page.file} carries its own canonical, title and social card`, async () => {
    const html = await read(page.file);
    assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}${page.path}">`));
    assert.ok(html.includes(`<title>${page.title}</title>`), `title should be "${page.title}"`);
    const desc = html.match(/<meta name="description" content="([^"]+)">/);
    assert.ok(desc && desc[1].length > 60 && desc[1].length <= 165, 'description should be a usable search snippet');
    // Social scrapers do not execute JavaScript and do not resolve relative
    // image paths, so these two have to be absolute in the static HTML.
    assert.match(html, new RegExp(`<meta property="og:image" content="${SITE}/assets/og-image.jpg">`));
    assert.match(html, new RegExp(`<meta name="twitter:image" content="${SITE}/assets/og-image.jpg">`));
  });

  test(`${page.file} has valid structured data`, async () => {
    const html = await read(page.file);
    const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(block, 'no structured data');
    const data = JSON.parse(block[1]);
    assert.equal(data['@type'], 'Event');
    assert.ok(Date.parse(data.startDate) < Date.parse(data.endDate), 'the event ends before it starts');
    assert.ok(data.offers.length > 0 && data.offers.every((o) => o.priceCurrency === 'AUD'));
  });

  test(`${page.file} is reachable from the site rather than orphaned`, async () => {
    const html = await read('index.html');
    // A campaign page nothing links to is invisible to anyone who did not click
    // the ad, and to Google's crawl of the site's internal links.
    assert.ok(
      html.includes(`fileHrefFor('${page.path}')`),
      `nothing in index.html links to ${page.path}`
    );
  });

  test(`${page.file} embeds its registration form, or the enquiry form named for this page, with a real URL`, async () => {
    const html = await read(page.file);
    if (page.closed) {
      assert.match(html, /Registrations for this round have closed/);
      assert.match(html, /href="https:\/\/knightfitness-morayfield\.com\.au\/get-started"/);
      assert.match(html, /href="tel:\+61482075085"/);
      assert.doesNotMatch(html, /leadconnectorhq\.com\/widget\/form|msgsndr\.com|form_embed\.js/);
      return;
    }
    if (page.registrationForm) {
      assert.ok(html.includes(`src="https://api.leadconnectorhq.com/widget/form/${page.registrationForm}"`), 'the paid registration form is not embedded');
      assert.ok(html.includes("sc.src = 'https://link.msgsndr.com/js/form_embed.js';"), 'the registration form has no embed script to size it and run its submit');
      assert.doesNotMatch(html, /\/form\/enquiry/, 'a paid registration page must not take sign-ups on the enquiry form');
      return;
    }
    assert.ok(
      html.includes(`src="${FORM_ORIGIN}/form/enquiry?embed=1&amp;site=morayfield&amp;program=not-sure-yet&amp;fix=program&amp;src=${page.formSource}"`),
      'the enquiry form is not embedded with this page as its source'
    );
  });

  test(`${page.file} makes no numbered scarcity claim`, async () => {
    const html = await read(page.file);
    // "18 of 30 spots left" came with the export as an invented default. A count
    // nobody is updating is a claim the gym cannot stand behind, and it goes
    // stale the moment it is wrong. Limited-without-a-number is still true.
    const counted = [...html.matchAll(/[^\w]\d+\s+(?:of\s+\d+\s+)?(?:spots?|places?|seats?)\b/gi)]
      .map((m) => m[0].trim());
    assert.deepEqual(counted, [], 'a hard-coded spot count is back on the page');
  });

  test(`${page.file} pins its countdown to a real, timezone-explicit instant`, async () => {
    const html = await read(page.file);
    // Built from local date parts the countdown is wrong by hours for anyone
    // outside Queensland. Queensland has no daylight saving, so +10:00 is exact.
    const kickoff = html.match(/const KICKOFF = Date\.parse\('([^']+)'\);/);
    assert.ok(kickoff, 'KICKOFF not found');
    assert.match(kickoff[1], /\+10:00$/, 'the kickoff instant must carry the Queensland offset');
    assert.ok(Number.isFinite(Date.parse(kickoff[1])), 'KICKOFF is not a parseable date');
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(Date.parse(kickoff[1]), Date.parse(data.startDate), 'the countdown and the structured data disagree');
  });
}

test('every form but a paid registration is Knight Admin\'s enquiry form, for Morayfield, with a confirmation page to go to', async () => {
  const confirmations = new Set(CONFIRMATION_PAGES.map((p) => p.path));
  const registrations = new Set(LANDING_PAGES.filter((p) => p.registrationForm).map((p) => p.file));
  const sources = new Set();
  for (const entry of ENTRY_POINTS) {
    const html = await read(entry);
    // A paid registration (42 Hard) is HighLevel's form, which takes the payment on submit; nothing else is.
    if (!registrations.has(entry)) assert.doesNotMatch(html, /leadconnectorhq\.com\/widget\/form|msgsndr\.com|form_embed\.js/, `${entry} still embeds a HighLevel form`);
    for (const tag of html.match(/<iframe[^>]*data-kf-form[^>]*>/g) ?? []) {
      const src = tag.match(/src="([^"]+)"/)[1].replace(/&amp;/g, '&');
      const url = new URL(src);
      assert.equal(url.origin + url.pathname, `${FORM_ORIGIN}/form/enquiry`, `${entry}: ${src}`);
      assert.equal(url.searchParams.get('embed'), '1');
      assert.equal(url.searchParams.get('site'), 'morayfield');
      const source = url.searchParams.get('src');
      assert.match(source ?? '', /^morayfield-[a-z0-9-]+$/, `${entry}: a form without its page named (?src=)`);
      sources.add(source);
      const thanks = tag.match(/data-thanks="([^"]+)"/)?.[1];
      assert.ok(confirmations.has(thanks), `${entry}: ${source} goes to ${thanks}, not a confirmation page`);
    }
  }
  // Home, reviews, get started, contact, the 6 week challenge: each says which page it was.
  assert.deepEqual([...sources].sort(), [
    'morayfield-6-week-challenge', 'morayfield-contact',
    'morayfield-get-started-3-day-pass', 'morayfield-home-3-day-pass', 'morayfield-reviews'
  ]);
});

test('every page loads the shared GA4 and Meta snippet, cache-busted', async () => {
  const js = await read('assets/kf-tracking.js');
  const version = js.match(/var ASSET_VERSION = '(\d+)';/);
  assert.ok(version, 'ASSET_VERSION missing from assets/kf-tracking.js');
  assert.match(js, /var GA4_ID = 'G-LPDJZ1128B';/);
  assert.match(js, /var META_PIXEL_ID = '408666429737807';/);
  assert.match(js, /gtag\('event', 'generate_lead'/);
  assert.match(js, /fbq\('track', 'PageView'\)/);
  assert.match(js, /fbq\('track', 'Lead'/);
  assert.match(js, /sessionStorage/);
  const tag = new RegExp(`<script(?: defer)?(?: fetchpriority="low")? src="\\./assets/kf-tracking\\.js\\?v=${version[1]}"></script>`);
  for (const entry of ENTRY_POINTS) {
    const html = await read(entry);
    assert.match(html, tag, `${entry} must load the shared tracking snippet`);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.ok(tag.test(head) && head.search(tag) < head.indexOf('src="./support.js"'),
      `${entry} must load tracking before support.js`);
  }
});

test('confirmation pages report the enquiry through kfTrackLead', async () => {
  const thanks = await read('thank-you.html');
  const message = await read('message-received.html');
  assert.match(thanks, /kfTrackLead\(\{ site: 'morayfield', source: 'morayfield-3-day-pass' \}\)/);
  assert.match(message, /kfTrackLead\(\{ site: 'morayfield', source: 'morayfield-message' \}\)/);
  for (const page of CONFIRMATION_PAGES) {
    const html = await read(page.file);
    assert.doesNotMatch(html, /fbq\('track',\s*'Contact'\)/);
    assert.doesNotMatch(html, /lead_thank_you|contact_thank_you/);
  }
});

test('no page has CSS declarations leaking out of a style attribute', async () => {
  // A malformed edit can turn `style="a; b"` into `style="a" b;` which parses as
  // stray attributes and silently drops the properties.
  for (const entry of ENTRY_POINTS) {
    const html = await read(entry);
    const stray = [...html.matchAll(/<[a-z]+[^>]*"\s+[a-z-]+:\s*[^>]*>/gi)].map((m) => m[0].slice(0, 90));
    assert.deepEqual(stray, [], `${entry} has CSS outside a style attribute`);
  }
});
