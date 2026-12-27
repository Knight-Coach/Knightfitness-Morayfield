# Knight Fitness Morayfield — website

The public site for Knight Fitness Morayfield, live at
<https://knightfitness-morayfield.com.au>.

It is a static site: no framework, no build step. `index.html` holds all seven
pages and renders them client-side through `support.js`. Vercel serves the
repository root as-is.

| Path | What it is |
|---|---|
| `index.html` | The whole site. Exported from the design project (see [DEPLOY.md](DEPLOY.md#editing)) |
| `thank-you.html` | Confirmation page for the 3-day pass form. Served at `/thank-you` |
| `message-received.html` | Confirmation page for the contact form. Served at `/message-received` |
| `support.js` | The runtime `index.html` depends on. Generated; do not edit or rename |
| `assets/` | Images, favicons, the social-share card, and the vendored React build |
| `vercel.json` | Rewrites, 301s from the old site, cache headers, and the "no install, no build" settings |
| `robots.txt`, `sitemap.xml` | Crawl permission and the seven indexable URLs |
| `scripts/serve.js` | Local preview server that mirrors `vercel.json` |
| `tests/` | The test suite (see below) |
| `DEPLOY.md` | Deployment, routing and editing notes |

## Preview locally

```bash
node scripts/serve.js          # http://localhost:4173
node scripts/serve.js 8080     # any other port
```

The server applies the same redirects, rewrite and cache headers Vercel does,
so `/about` and `/team-training` behave exactly as they will in production.
Opening `index.html` straight from the file system also works: the site
notices it has no server and switches to hash routing (`#/about`).

## Tests

```bash
npm install                                  # once; installs Playwright
npx playwright install --with-deps chromium  # once; the browser used by the tests
npm test
```

`npm run test:static` runs the checks that need no browser:

- every image `index.html` references exists, and nothing in `assets/` is unused
- `sitemap.xml` lists exactly the routes defined in `index.html` and nothing else
- `vercel.json` still rewrites everything to `index.html`, every 301 lands on a
  real route, and Vercel is still told to skip installs
- the retired `/6-week-challenge` and `/42-hard` URLs redirect permanently to `/`,
  and nothing on the site links to them
- the Search Console verification tag, canonical URL, absolute social image
  URLs and the schema.org markup are present
- the vendored React files are byte-for-byte the builds `support.js` pins
- every standalone page reuses the shared runtime and fonts, carries no leftover
  bundler payload, never leaves a template hole in a `src` the parser fetches,
  and links only to paths that exist
- each confirmation page is `noindex`, absent from the sitemap, keeps its header
  fix, and is not a dead end
- no page has CSS leaking out of a `style` attribute, which is how a bad edit silently drops styling

`npm run test:browser` renders the site in headless Chromium against the
local server and checks, for every route: title, description and canonical
tag; a non-empty, unique `h1`; no unresolved template holes; no first-party
request failures or console errors. It also covers client-side navigation and
back/forward, the enquiry form embeds (sized to fit, and a sent enquiry going to its confirmation page), the unknown-path fallback, an
old-site redirect, the retired `/6-week-challenge` and `/42-hard` URLs landing on
the home page, the mobile menu, horizontal overflow at 390px, and the
file-mode hash router. It also covers the confirmation pages: that each
renders on its own rather than being swallowed by the app router, stays out of
search, and does not collide or scroll sideways at four phone widths. Third-party hosts are never contacted
during the run.

Set `KEEP_SCREENSHOTS=1` to save a screenshot per route into `test-results/`.

CI runs both suites on every push and pull request
(`.github/workflows/ci.yml`).

## Vendored React

`support.js` normally fetches React and ReactDOM from unpkg.com on every page
load, and refuses to boot if that fails. `index.html` loads the same two
files from `assets/vendor/` first, which makes the runtime skip the CDN. The
files are the unmodified `umd/*.production.min.js` builds from the npm
packages; the static test suite hashes them against the subresource-integrity
values baked into `support.js`, so a mismatch fails the build.

If a future `support.js` pins a different React version, drop the matching
UMD builds into `assets/vendor/` with the version in the file name and update
the two `<script>` tags at the top of `index.html`. The version is in the
file name so the one-year immutable cache on `/assets/` never serves a stale
build.

## The confirmation pages

Where the forms send people after they submit. Every form on the site is Knight
Admin's enquiry form (see [The forms](#the-forms)); its iframe's `data-thanks`
names the page, and the page's script goes there once the form says it's sent.

| Form | Send it to |
|---|---|
| 3-day pass (home, `/get-started`) | `/thank-you` (fires GA4 `generate_lead` and Meta `Lead`) |
| Contact, reviews | `/message-received` (fires GA4 `generate_lead` and Meta `Lead`) |

Every page loads `assets/kf-tracking.js`, which installs GA4 `G-LPDJZ1128B` and
Meta Pixel `408666429737807` and sends a PageView when the document loads.
Moving between pages inside `index.html` sends another Meta PageView. The two confirmation pages call
`kfTrackLead` from `componentDidMount`, which sends GA4 `generate_lead` and
Meta `Lead`. A reload or back/forward of that same confirmation page does not
send the lead again. `/assets` is cached immutable for a year, so the script
URL carries `?v=` and that query has to match `ASSET_VERSION` in the file.

They are plain pages rather than routes of the single-page app, so they render
immediately and do not depend on the router. `vercel.json` maps each path to
its file with a rewrite that sits **before** the catch-all, which would
otherwise hand the URL to the app and show the home page instead. The list in
`tests/helpers.mjs` drives both the rewrite test and the browser tests, so
adding a third page means adding one entry there.

Both arrived as self-extracting exports that inlined their own copy of React,
the runtime, the fonts and every photo, at 969KB and 620KB. All of it was
already in this repo and byte-identical, verified by hash, so each import
swapped them for the shared files. The pages are now 16KB and 14KB and share
the browser cache of the main site. A test fails if any of that payload
reappears.

Both also arrived with the same header bug: the logo anchor had no
`flex-shrink`, so the header row squeezed it and the wordmark slid underneath
the phone number on phones. Both are fixed and both are tested at four widths.

They are deliberately `noindex, nofollow` and deliberately absent from
`sitemap.xml`. A confirmation page in the search results is both useless to
searchers and a corruption of your conversion numbers.

## Deploying

See [DEPLOY.md](DEPLOY.md).

## The forms

Every form on the site is Knight Admin's enquiry form (`https://knight-agent.vercel.app/form/enquiry`,
knight-agent `docs/FORMS.md` §Website enquiries) in an iframe, not a HighLevel form. The tests keep it that way: a
HighLevel form on any page fails. Each enquiry is posted in
Slack (#new-trialists, with the lead card tagging whoever `lead_routing` names for Morayfield, and a card in
#morayfieldleads that's chased until someone acts on it), tagged and noted on the person's contact in the Morayfield
HighLevel sub-account, and counted on the staff boards' sales pipeline.

```html
<iframe src="https://knight-agent.vercel.app/form/enquiry?embed=1&amp;site=morayfield&amp;program=not-sure-yet&amp;fix=program&amp;src=morayfield-contact"
        data-kf-form="enquiry" data-thanks="/message-received" title="…" loading="lazy" style="width: 100%; height: 640px; …"></iframe>
```

- `site=morayfield` and `program=…&fix=program` answer the gym and program for them, so the form is name, mobile,
  email and an optional message.
- `src=` names the page (`morayfield-<page>`): it's on the Slack cards, in the HighLevel note, and a HighLevel tag
  `from-<src>` that a follow-up workflow can trigger on (*Contact Tag Added*), alongside `website-enquiry`.
- The page's `mountFormResizer` takes the form's `{type: 'kf-form', height}` messages from `FORM_ORIGIN` only, sizes
  the frame, and on `submitted: true` goes to `data-thanks`.
- Knight Admin only lets the sites in the form's `embed_origins` frame it; this site's two addresses are there
  (knight-agent migration 125). A preview deployment's address isn't, so the form shows a refused frame there.
