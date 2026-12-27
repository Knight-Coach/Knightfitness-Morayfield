# Knight Fitness Morayfield — website

The public site for Knight Fitness Morayfield, live at <https://knightfitness-morayfield.com.au>.

Built with [Astro 7](https://astro.build/) and Tailwind CSS v4 on the AstroWind architecture, as a fully static
site (`output: 'static'`) deployed on Vercel.

| Path                                      | What it is                                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `src/data/site.ts`, `src/data/reviews.json` | Every fact, quote, session time, member result and Google review on the site. Verbatim from the previous site; do not paraphrase. |
| `src/pages/`                              | One file per route: `/`, `/about`, `/your-first-visit`, `/schedule`, `/reviews`, `/contact`, `/get-started`, `/thank-you`, `/message-received`, `/privacy`, `/404` |
| `src/components/kf/`                      | Site components: enquiry form embed, member story video modal, before & after lightbox, FAQ, result cards |
| `src/components/widgets/Header.astro`, `Footer.astro` | Site header (with mobile menu) and footer                                     |
| `src/layouts/`                            | `Layout.astro` (head, SEO, fonts, tracking) and `PageLayout.astro` (header, footer, phone CTA bar) |
| `src/config.yaml`                         | Site URL, default SEO, light-only theme                                                 |
| `public/assets/`                          | Photos, videos, logos, favicons, the social card and `kf-tracking.js`                    |
| `vercel.json`                             | Astro build settings, clean URLs, permanent redirects from old URLs, cache headers       |

## Develop

```bash
npm ci
npm run dev        # http://localhost:4321
npm run build      # static site in dist/
npm run serve      # serve dist/ the way Vercel does (clean URLs, redirects, 404)
```

## Tracking and enquiries

- `/assets/kf-tracking.js?v=2` loads on every page from `<head>`: GA4 (`G-LPDJZ1128B`) and the Meta Pixel, plus
  `window.kfTrackLead()`. `/assets` is cached immutably, so bump `ASSET_VERSION` in the file and the `?v=` in
  `src/layouts/Layout.astro` together when it changes.
- The enquiry forms are Knight Admin iframes (`https://knight-agent.vercel.app/form/enquiry?...`). They post their
  height so the frame fits, and `{ submitted: true }` once sent, which sends the visitor to `/thank-you` (3-day pass)
  or `/message-received` (messages). Those pages call `kfTrackLead()` once.
- There is no `<ClientRouter />`: every navigation is a full page load so tracking and embeds start cleanly.

## Tests

```bash
npm run build
npx playwright install --with-deps chromium   # once
npm test              # static + browser suites
npm run lighthouse    # Lighthouse on /, /about, /get-started → lighthouse-report.json
```

- `tests/static.test.mjs` checks `dist/`: every route, favicon, robots and sitemap; unique titles, descriptions,
  canonicals and Open Graph tags; tracking on every page and `kfTrackLead` on the confirmation pages; the exact
  form URLs; no links to the retired 42 Hard / 6 Week Challenge pages; `vercel.json` redirects and headers; every
  referenced image and video exists.
- `tests/browser.test.mjs` serves `dist/` locally and, in Chromium, runs axe (WCAG 2.0/2.1 AA) on every page at
  1440px and 390px, checks horizontal overflow and image loading, plays all 8 member story videos in the modal, and
  covers the forms, tracking, mobile menu, FAQ, reviews search and redirects. Third-party hosts are never contacted.
- `scripts/lighthouse.mjs` fails if Accessibility, Best Practices or SEO drops below 90 on any tested page.

CI (`.github/workflows/ci.yml`) runs the build, both test suites and Lighthouse on every push and pull request.
