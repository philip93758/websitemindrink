# Privacy-minimized website analytics

Mindrink uses a locally bundled slim build of `posthog-js` with a PostHog Cloud EU project. Analytics starts without a banner, but remains deliberately limited to aggregate page traffic, internal page transitions, calculator interactions and the existing app discovery/store CTAs.

## Build configuration

Set these variables for the website build:

```text
POSTHOG_PUBLIC_TOKEN=phc_...
POSTHOG_HOST=https://eu.i.posthog.com
```

`npm run analytics:build` copies the pinned slim SDK into `scripts/vendor/` and generates the ignored public configuration module. If the token is absent or the host is not the exact EU ingestion host, analytics remains inert. `npm run analytics:pages:update` puts the current module loader on every HTML page.

## GitHub Pages deployment

The GitHub Pages workflow reads `POSTHOG_PUBLIC_TOKEN` from a repository Actions variable, or from an Actions secret with the same name when no variable is present. It fixes the ingestion host to `https://eu.i.posthog.com`. Pushes to `dev` run the complete test and build checks without deploying. A push to `main` builds the same clean static artifact and deploys it to the existing `github-pages` environment.

The generated `scripts/analytics-config.js` file remains ignored. Do not commit it; GitHub creates it during the Pages build.

## What is measured

| Event | Trigger | Approved properties |
|---|---|---|
| `site_page_viewed` | Once when any website page loads | `locale`, `page_path`; on selected pages only, `arrival_source` |
| `page_foreground_reached` | Once at each cumulative visible, focused threshold on selected pages | `locale`, `page_path`, numeric `threshold_seconds` (10 or 30) |
| `internal_navigation_clicked` | A link to a different page on mindrink.me is clicked | `locale`, `from_page_path`, `to_page_path` |
| `calculator_started` | First meaningful calculator interaction on a page | `locale`, `page_path`, `calculator_type` |
| `calculation_completed` | A valid, deliberately committed calculation that differs from the previous completed draft | `locale`, `page_path`, `calculator_type` |
| `calculator_total_added` | A successful click on “Add to total” | `locale`, `page_path`, `calculator_type` |
| `calculator_guide_viewed` | Once per guide per page load when at least half of its calculator link is visible in a foreground document | calculator properties plus `guide: drink_units` or `weekly_patterns` |
| `app_cta_clicked` | Click on the calculator journey’s app CTA | calculator properties plus `cta_location: calculator_footer` |
| `app_cta_viewed` | Once per page when at least 50% of the existing calculator CTA button intersects the viewport while the document is visible | calculator properties plus `cta_location: calculator_footer` |
| `app_store_clicked` | Click on an existing Mindrink store button on a homepage or the app-comparison article | `locale`, `page_path`, `page_family: home` or `app_comparison`, `cta_location: home_hero`, `home_footer` or `comparison_footer`, `store: app_store` or `google_play` |
| `app_store_viewed` | Once per placement and store per page when at least half of that store button is visible in a foreground document | Same fixed properties as `app_store_clicked` |
| `app_comparison_section_viewed` | Once per page when at least half of the existing Mindrink section heading is visible in a foreground document | `locale`, `page_path`, `page_family: app_comparison`, `section: mindrink` |

Selected pages are the eight homepages, all nine calculators (both International and UK use `en`), and the eight editions each of the app comparison, drink units and weekly patterns articles. On these pages only, the browser reduces the immediate referrer to `internal`, `google`, `other_search`, `other_external` or `unknown`. Absence of the property is not `unknown`. The category does not establish a search or its terms. Foreground time excludes hidden, unfocused, frozen and prerendered intervals and does not prove reading. A cache restore continues the same document.

Paths never contain query parameters or fragments. Link text, referring addresses, search terms, full URLs, calculator inputs, drink values, results, health information, and free text are never sent.

Store detection accepts only HTTPS links to Mindrink's exact Apple app ID or Google Play package, and only the existing button placements above. URL parameters are used locally to recognize the Google Play package; the URL and app ID are not event properties. The existing calculator CTA still links to the same-language homepage, not directly to a store. `app_cta_clicked` therefore must not be interpreted as a store click.

`app_cta_viewed` means viewport exposure, not attention or proof the person read the CTA. An unavailable IntersectionObserver produces no exposure event. Background tabs do not count; returning to the tab requests a fresh intersection. Exposure is deduplicated in page memory and subject to the same GPC/DNT/opt-out gates. A store click is not an install. Do not reconstruct ordered, cross-page funnels or unique people from these aggregate events.

Before evaluating production results for a newly added event, record the actual deployment date, exclude known QA runs, and update any downstream report that uses an explicit event allowlist. Existing historical exports are not backfilled by website instrumentation changes.

`internal_navigation_clicked` describes an aggregate edge such as `/discover/` → `/about.html`. The destination page receives a new memory-only identifier, so these events do not create a stitched multi-page visitor journey. PostHog can still show the most common transitions by grouping the explicit from/to paths.

### Calculator links into the nine-step article path

The 2026-10-12 dev change adds ordinary contextual links from every calculator language to the corresponding `blog/what-counts-as-a-drink-alcohol-units.html` (step 3) and `blog/why-weekly-drinking-patterns-matter.html` (step 6). The existing document-level click handler records them as `internal_navigation_clicked`, with the calculator's `from_page_path`, the same-language article's `to_page_path`, and `locale`. No new event or identity storage is required.

The drink-units link now sits with the selected-drink results. The weekly-patterns link appears with the total after a drink is added. Both destinations and placements have corresponding coverage in all eight languages. Each link records `calculator_guide_viewed` once per page load when at least 50% of the link intersects the viewport in a visible document. The fixed `guide` enum contains no link text, inputs or results. The existing click event and from/to paths still measure outgoing navigation. Exposure does not establish attention, and the weekly link's denominator starts only when that result is shown.

After deployment, compare exposure counts and outgoing-link clicks by language over complete periods. These are event ratios, not unique-visitor conversion: repeated clicks can count more than once, and a click does not prove the destination loaded or was read. Article page loads, onward internal-link clicks, and existing store-click events can be reported separately. These aggregates cannot establish that one person progressed from calculator through articles to a store, or attribute that progression to Google Search. Analytics opt-out, browser privacy signals and blocking still reduce coverage. Record the actual release date before evaluating this change; the new exposure event has no historical backfill.

### Comparison and homepage exposure

The comparison article's ordinary explanation link leads to the same-language homepage's `#how-it-works` section. The existing `internal_navigation_clicked` event records the comparison-to-home transition, with the fragment stripped. It does not distinguish the explanation link from another link on that page to the same homepage.

`app_comparison_section_viewed` records reaching the Mindrink **heading**, not reading the whole section. A heading is used because the full section can exceed a phone viewport. `app_store_viewed` records each store button independently: Apple and Google, and homepage hero/footer, have separate per-page counts. The existing comparison store buttons remain at the bottom. Returning to a previously visible surface does not produce another exposure event on the same page.

Both exposure events require at least 50% intersection in a visible document. They share the existing observer's foreground check, fresh observation after returning to a tab, and graceful fallback when IntersectionObserver is unavailable. Opt-out, GPC and DNT still gate configuration, SDK loading and capture. No new persistence, identity, referrer, free text or personal values are introduced.

These events support aggregate comparisons of page loads, section-heading exposure, store-button exposure and store clicks. They do not prove attention, link-originated installs, a unique-person conversion rate or a stitched comparison-to-home journey. Multiple clicks can exceed exposure counts. Exposure before deployment is not backfilled; analysis must use the verified release date and compatible complete periods.

## Privacy behavior

- PostHog uses `persistence: memory`; its ephemeral distinct and device identifiers are not written to cookies, local storage, or session storage and do not survive a page load.
- The website never calls `identify()` and person profiles are disabled.
- Autocapture, automatic page views and page leaves, heatmaps, dead clicks, performance and exception capture, session replay, surveys, feature flags, and device-model access are disabled.
- A final `before_send` allowlist removes standard browser/device metadata, complete URLs, referrers, session identifiers, and every unapproved custom property.
- Every event sends `$geoip_disable: true`.
- Global Privacy Control and Do Not Track disable analytics before the configuration or SDK is loaded.
- The privacy page has a quiet browser-level opt-out. Only the opt-out preference (`mindrink_analytics_opt_out=true`) is stored across page loads.

The HTTPS connection necessarily exposes the request IP to PostHog at network ingress. In the PostHog EU project, an administrator must verify that **IP capture is disabled**, so PostHog does not retain it or use it for geolocation.

## Required PostHog project settings

Before production use, verify in the PostHog Cloud EU project:

1. IP capture and GeoIP enrichment are disabled.
2. Session replay remains disabled.
3. Event data retention is set to **90 days or less**.
4. No transformation, destination, or plugin adds URL, referrer, identity, or device data.

These server-side settings cannot be enforced by website code.

## Verification

Run:

```text
npm test
npm run build
```

Run `node tools/engagement-browser-qa.cjs` with the same Playwright configuration as the browser suite. The fixture intercepts all requests, supplies a synthetic configuration and lets the pinned SDK accept automated browser traffic only in the test. Check this on SDK upgrades: the controller disables the pinned client's implicit search and session attribution and retry queue before sending. Analytics configuration is loaded only on approved production origins.

For an authorized release, verify:

1. A normal page sends one allowlisted `site_page_viewed` event without showing a banner.
2. An internal page link sends one transition with normalized `from_page_path` and `to_page_path`.
3. The destination page uses a different ephemeral PostHog identifier.
4. GPC, DNT, and the privacy-page opt-out prevent all PostHog files and requests from loading on the next page load.
5. Payloads contain no query strings, full URLs, referrers, input values, results, free text, or persistent identifiers.
