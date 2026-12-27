// Runs Google Lighthouse against the built site (dist/) served locally.
//
//   npm run build && npm run lighthouse
//
// Prints Performance, Accessibility, Best Practices and SEO (0-100) for each page,
// writes lighthouse-report.json, and exits non-zero if Accessibility, Best
// Practices or SEO falls below 90 on any page. Uses CHROME_PATH, the system
// Chrome, or Playwright's Chromium, in that order.
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import { listen, ROOT, DIST } from './serve-dist.mjs';

const PAGES = ['/', '/about', '/get-started'];
const MIN = { accessibility: 90, 'best-practices': 90, seo: 90 };
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const LABELS = { performance: 'Performance', accessibility: 'Accessibility', 'best-practices': 'Best Practices', seo: 'SEO' };

// Third-party hosts are blocked so scores reflect this site, not Google Maps,
// the enquiry iframe's host or the analytics endpoints, and runs are repeatable.
const BLOCKED = ['*google.com/maps*', '*googletagmanager.com*', '*google-analytics.com*', '*facebook.net*', '*facebook.com*', '*knight-agent.vercel.app*'];

async function chromePath() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (existsSync(p)) return p;
  }
  const { chromium } = await import('playwright');
  return chromium.executablePath();
}

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/ is missing. Run `npm run build` first.');
  process.exit(1);
}

const { server, url } = await listen(0);
const chrome = await chromeLauncher.launch({
  chromePath: await chromePath(),
  chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const summary = { generatedAt: new Date().toISOString(), thresholds: MIN, pages: [] };
let failed = false;
try {
  for (const path of PAGES) {
    const result = await lighthouse(
      url + path,
      { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: CATEGORIES, blockedUrlPatterns: BLOCKED },
      undefined
    );
    const lhr = result.lhr;
    if (lhr.runtimeError) throw new Error(`${path}: ${lhr.runtimeError.code} ${lhr.runtimeError.message}`);
    const scores = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round((lhr.categories[c]?.score ?? 0) * 100)]));
    const metrics = Object.fromEntries(
      ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index'].map((id) => [
        id,
        lhr.audits[id]?.displayValue ?? null,
      ])
    );
    const failingAudits = Object.values(lhr.audits)
      .filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'manual' && a.scoreDisplayMode !== 'notApplicable')
      .map((a) => ({ id: a.id, title: a.title, score: a.score, displayValue: a.displayValue || '' }));
    const below = Object.entries(MIN).filter(([c, min]) => scores[c] < min).map(([c]) => c);
    if (below.length) failed = true;
    summary.pages.push({ path, url: url + path, scores, metrics, below, failingAudits });

    console.log(`\n${path}`);
    for (const c of CATEGORIES) console.log(`  ${LABELS[c].padEnd(15)} ${String(scores[c]).padStart(3)}${MIN[c] && scores[c] < MIN[c] ? `  < ${MIN[c]} FAIL` : ''}`);
    console.log(`  LCP ${metrics['largest-contentful-paint']} · FCP ${metrics['first-contentful-paint']} · TBT ${metrics['total-blocking-time']} · CLS ${metrics['cumulative-layout-shift']}`);
    if (failingAudits.length) console.log(`  audits under 0.9: ${failingAudits.map((a) => a.id).join(', ')}`);
  }
} finally {
  await chrome.kill();
  server.close();
}

summary.passed = !failed;
await writeFile(join(ROOT, 'lighthouse-report.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`\nWrote lighthouse-report.json — ${failed ? 'FAILED' : 'passed'} (Accessibility, Best Practices, SEO >= 90)`);
process.exit(failed ? 1 : 0);
