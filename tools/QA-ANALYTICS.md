# QA analytics isolation

Public-safe development instructions for keeping website QA traffic out of
production analytics (WEB-20261228-CONTRAST-QA, P2.2). See `docs/ANALYTICS.md`
(local working copy) for the production measurement design.

## Automated suites: the network guard

`tools/qa-network-guard.cjs` is the reusable test-only guard. Install it
immediately after `browser.newContext()` and **before the first navigation**:

```js
const { installGuard, guardContextOptions, DEFAULT_ORIGIN } = require('./qa-network-guard.cjs');
const context = await browser.newContext(guardContextOptions({ viewport: { width: 1280, height: 900 } }));
const guard = await installGuard(context, { mode: 'disabled' }); // or 'synthetic'
const page = await context.newPage();
await page.goto(DEFAULT_ORIGIN + '/');
// ... checks ...
assert.equal(guard.attempts.length, 0);  // no analytics-bound request was attempted
assert.equal(guard.external.length, 0); // no other external request was attempted
```

Properties:

- Context-level interception covers popups, child tabs, redirects, reloads and
  exit beacons (`sendBeacon`, `fetch`, `XHR` share the same request pipeline).
- `guardContextOptions` blocks service workers so they cannot bypass the guard;
  WebSockets are closed.
- Analytics hosts (`*.posthog.com`) and first-party ingest-like paths are
  recorded in `guard.attempts` and aborted. Every other non-local request is
  recorded in `guard.external` and aborted. Nothing is forwarded.
- `mode: 'disabled'` serves `scripts/analytics-config.js` with an empty token,
  so the production controller stays inert and never loads the SDK.
- `mode: 'synthetic'` serves a test token plus an in-memory SDK stub that
  records events through `window.__events` and the `__recordAnalytics` binding
  (`guard.events`). No real project token is used and no event leaves the
  browser. The real SDK file is never served inside a guarded context.
- `options.fixtures` maps URL paths to in-memory HTML for isolated negative
  controls.

Run the synthetic positive/negative proof suite:

```text
npm run test:analytics-guard
```

It proves that a normal synthetic visit still emits the expected aggregate
events, that opt-out, Do Not Track and Global Privacy Control suppress them,
and that reloads, new tabs, exit beacons, multi-tab runs and deliberate
forbidden sends (fetch, XHR, beacon, first-party ingest-like path, external
host) are all caught and aborted without egress. Coverage includes all eight
languages plus the UK calculator.

Existing suites keep their own established protections
(`tools/calculator-qa-context.cjs`, `tools/homepage-browser-qa.cjs`,
`tools/app-discovery-browser-qa.cjs`, `tools/engagement-browser-qa.cjs`);
`tools/preview-site.py` serves the analytics configuration with an empty token.
The guard reuses the same patterns for new or ad-hoc QA scripts.

## Manual QA opt-out procedure

Use this procedure when a person manually checks the live website and must keep
the visit out of production analytics. Automated suites do not need it; they run
under the guard above.

1. Use a dedicated, disposable browser profile for QA. Do not change a real
   user's browser settings.
2. Set the existing preference before visiting measured pages. It is stored per
   origin in local storage as `mindrink_analytics_opt_out=true`. Set it for the
   site origin through the browser's developer tools (Application → Local
   Storage) before the first measured page load, or use a network-isolated
   context for first setup. A first live visit can run analytics before the
   preference exists; the privacy page's own opt-out control sets the same key
   but only after that first load.
3. Verify the opt-out is active: the privacy page shows the opted-out state and
   the network panel shows no analytics configuration or SDK request on the next
   page load.
4. Complete the manual checks, then restore the previous preference (remove the
   key or re-enable through the same control) so the profile returns to its prior
   state.
5. Record the QA window so aggregate reports can exclude known QA runs.

Browser privacy signals (Global Privacy Control, Do Not Track) suppress
analytics without any stored preference and are honored before the configuration
or SDK loads.

## Limits

- The guard protects managed browser contexts. Unmanaged visits (a person's own
  browser without the opt-out preference or a privacy signal) are ordinary
  visitor measurement, not QA traffic; exclude known QA windows in reports.
- Third-party embeds outside the site's control are not present on the public
  pages; if one is ever added, it needs its own review.
- No fingerprinting, automation detection, additional identifiers, user-agent
  collection, session replay or new tracking properties are introduced anywhere.
