# Mindrink Website — Agent Context

Agent entry for the public website repository (`websitemindrink`).

## Website docs (this repo)

| Need | Path |
|---|---|
| Active tickets (local) | `docs/Ai/active/` — **gitignored** in this repo |
| Internal SEO/UX actions and release evidence | Private Atrium: [SEO documentation entry](../../mindrink-atrium/docs/marketing/seo/README.md). Do not create a local/public copy. |
| Closed workstreams | **Moved to Atrium** — see below |

## Ownership

- **This public repo:** website pages, locale SEO implementation, tests, build/deployment configuration and public-safe engineering instructions
- **Private Atrium:** internal SEO/growth strategy, audits, action logs, experiment/measurement decisions, detailed release evidence, GSC workflow, ticket intake and platform KB

Every tracked website file and its Git history is public, including `docs/` even
though that directory is not deployed by Pages. Sanitizing an internal action log
does not make this repository its appropriate home. Keep only public-safe technical
guidance and pointers here; never copy private operational records into public
files, commit messages, issues or PRs. The ignore rules help prevent accidental
recreation of the old log; they do not hide tracked files or prior history.

## Archive (Atrium)

| | Path |
|---|---|
| Local | `../../mindrink-atrium/docs/atrium/archive/mindrink-website/` |
| GitHub | https://github.com/philip93758/mindrink-atrium/tree/dev/docs/atrium/archive/mindrink-website |

## Platform rules (Atrium — separate repo)

Clone sibling repos under the same `Dev/` parent for local paths below.

| Need | Local (sibling) | GitHub |
|---|---|---|
| Hard agent boundaries | [../../mindrink-atrium/AGENTS.md](../../mindrink-atrium/AGENTS.md) | https://github.com/philip93758/mindrink-atrium/blob/dev/AGENTS.md |
| Platform KB entry | [../../mindrink-atrium/docs/atrium/AI_CONTEXT.md](../../mindrink-atrium/docs/atrium/AI_CONTEXT.md) | https://github.com/philip93758/mindrink-atrium/blob/dev/docs/atrium/AI_CONTEXT.md |
| Atrium website index | [../../mindrink-atrium/docs/mindrink-website/README.md](../../mindrink-atrium/docs/mindrink-website/README.md) | https://github.com/philip93758/mindrink-atrium/blob/dev/docs/mindrink-website/README.md |

Public website implementation docs stay here; private business/SEO records belong
in Atrium and must not be mirrored here. Do not edit Atrium from a website session
unless the human explicitly authorizes the cross-repo targets or opens that repo
separately. If that authorization/access is missing, complete the approved website
work and report the pending private documentation handoff rather than saving it
publicly. History removal and force-pushing require separate explicit approval.

## Shared navigation

Use the versioned `/scripts/navigation.js` module from an existing page for the mobile menu and footer year. Keep the localized toggle before the navigation links in new templates. Check Tab, Escape and the last language on a short screen. Calculator initialization and navigation must work even when the analytics module is unavailable.

## Sitemap `lastmod` workflow

The sitemap updater ignores analytics cache-version changes and the migration from inline menu scripts to the shared navigation loader. These rules apply to both working changes and committed history. Changes to page content and link destinations still count.

`sitemap.xml` is committed static output. Keep its per-URL `<lastmod>` values synchronized with significant source changes:

```bash
npm run sitemap:update
npm run sitemap:check
```

- Run `sitemap:update` before committing changes to page content, headings, internal links, structured data, or calculator behaviour.
- The updater maps every sitemap URL to its local HTML file. Calculator pages also track the shared calculator script and alcohol-formula modules.
- A currently edited source receives today's date; unchanged sources use their latest Git commit date.
- Do not hand-stamp every URL with the deployment or sitemap-generation date.
- Do not update `lastmod` for copyright-only, formatting-only, or asset-compression changes that do not significantly change the indexed page. Shared styling and image assets are intentionally not automatic dependencies.
- Keep the existing sitemap URL, canonical, and hreflang structure intact. The updater changes `<lastmod>` values only.
- `npm test` includes the sitemap synchronization check and will direct the agent to run `sitemap:update` when significant page sources are newer.

## Automated static SEO gate

The check belongs in this website repository, not Atrium. Run `npm run seo:check` to check the public source inventory without network access or credentials. `npm run build` includes it, and the existing GitHub Actions deployment depends on a successful build. A failure exits nonzero and prevents that release from deploying; it does not run continuously against the live site.

- `tools/check-site-seo.js` checks exactly the directories/root files staged by `.github/workflows/deploy-pages.yml`. Its tests guard that contract. Private docs, dependencies and authoring tools are not public targets, and the checker itself is not published.
- Every current public HTML page requires one non-empty title, description and H1, its expected document language and self-canonical, consistent Open Graph URL when present, and no `noindex`. Each family requires eight equivalent language versions and English `x-default`. The calculator also requires the regional `en-GB` alternate. All language targets must be published, self-inclusive, reciprocal and consistent within each family.
- `/de/hilfe/` is a standalone German resource for support in Germany. Publish it with a self-canonical URL and sitemap entry, and add language alternates when equivalent pages exist.
- Internal hyperlinks must resolve to published files, including relative links, query strings, encoded fragments and cross-page anchor IDs. The sitemap must contain each published canonical exactly once, with the same language alternatives as its HTML. Existing `sitemap:check` separately validates modification dates.
- This is a bounded static HTML/XML scanner, not a browser crawler or general schema validator. It does not verify external-site availability, robots.txt/server headers, deployed HTTP behaviour, Google crawl/indexing/snippet choices, copy quality or traffic impact. Keep live GSC analysis in Atrium; do not put analytics credentials into this gate.
- `npm test` exercises positive and deliberately broken fixtures, failure exit status, the real website inventory and deployment wiring. If changing the publishing contract or adding a new language/page family, update the checker and tests deliberately rather than bypassing failures.
- `tests/methodology-references.test.js` protects the equivalent WHO edition notes. Keep the 2018 citation distinct from the newer 2024 background link; editing a reference does not authorize changing calculator thresholds or formulas.

## Multilingual SEO and UX changes

- Record internal SEO/content/UX actions and detailed release evidence only in private Atrium's `docs/marketing/seo/SEO_ACTION_LOG.md`, through an authorized private-repo workflow. Keep affected URLs/locales, changed slots, implementation revision, actual deployment evidence and later analysis there. Never treat a commit or sitemap date as publication evidence. Keep raw exports/credentials/service logs in Atrium's ignored `inputs/` or `reports/`, not in either repository's tracked docs. Do not recreate the former public log, including under another filename.
- Use corresponding existing content slots across all eight languages. Local search terms and natural wording may differ; new explanations, section roles, features and CTA journeys must have equivalent coverage.
- Do not introduce new locale-only sections or restore intentionally removed content. A shared structural change needs explicit approval and localized coverage before release.
- `tests/seo-ux.test.js` and its locale fixture protect the current sections, heading hierarchy, language routing, calculator labels, CTA meaning and comparison disclosures. Existing differences in localized FAQs and comparison introductions are preserved by the baseline, not endorsed as a pattern for new divergence. Update that structural baseline only for an approved change.
- Keep the calculator CTA pointed at the same-language homepage. Store-click measurement belongs on existing homepage/comparison buttons. See [ANALYTICS.md](ANALYTICS.md) for event meaning and privacy constraints.

### Calculator reference units

- The English calculator at `/alcohol-unit-calculator/` is International and owns the `en` and `x-default` alternates. The calculator family also includes `en-GB` at `/en-gb/alcohol-unit-calculator/`. Both editions use English language resources and the same calculator engine. General English links open International. Edition links sit above the form and start a fresh calculation. Keep the two static English pages on the same calculator layout when changing fields or result panels.

- The Japanese calculator retains **10 g per ドリンク**. Use `純アルコール量（g）` for grams and `ドリンク（10 g）` for its reference output; distinguish Japan's traditional roughly 20 g `単位` and the physical volume `1合 = 180 ml`. These reference quantities are not drinking recommendations. Keep the shared 0.789 g/ml density; Japanese official illustrations often use the simplified 0.8 factor, explained in the existing Japanese formula/reference slots. `tests/japanese-units.test.js` and browser QA protect the examples, quantity/totals, FAQ parity, preserved structure and unchanged app threshold table. Sources and review limits are recorded in SEO-20261012-04.
- The owner-approved Italian calculator shows **Mindrink units (10 g)** alongside **Italian UA (12 g)**. Its original reference result stays `selected-global` / `total-global`; `selected-italian` / `total-italian` replace the UK result slots in Italian only. Added-drink summaries and examples also show both measures. `CALCULATOR_REFERENCE_GRAMS_BY_LOCALE` in `shared/alcohol/constants.js` selects 12 g only for the Italian UA calculation; the other seven languages and default formula callers retain 10 g. Do not replace the app result with the national reference again. The 10 g definition is also used by WHO's AUDIT; cite that specific context rather than claiming a universal national unit.
- `calculateDrinkResult(input, referenceGrams)` returns `referenceUnits`; `calculateTotals(rows, referenceGrams)` returns `totalReferenceUnits`. Quantity is included before conversion, and totals use unrounded grams. Round only the display results. The existing `globalStandardDrinks` / `totalGlobalStandardDrinks` fields and `GLOBAL_STANDARD_DRINK_GRAMS = 10` retain the app comparison reference. UK units remain based on 10 ml of pure alcohol; US standard drinks remain 14 g; calories represent alcohol alone.
- The Italian methodology's app thresholds, source editions and quantities in grams remain unchanged. Do not relabel its 10 g threshold tables as 12 g units or imply that the app changed convention. The Italian explanation cites [ISS/PASSI's 12 g definition](https://www.epicentro.iss.it/passi/indicatori/alcol); this is a measurement definition, not a new drinking recommendation.
- The Italian entries in the accuracy/SEO fixtures were deliberately refreshed for this localization on 2026-10-12. Formula, table, FAQ-schema and browser checks protect the Italian conversion, unrounded totals, unchanged app threshold table, and calculations in the other seven languages. Cache versions and sitemap dependency dates do not establish deployment or Google crawl dates.

## History episode content sync

### Local draft preview

`node tools/history-draft-preview.mjs <private-config.json>` starts a local-only,
noindex preview at `http://127.0.0.1:4179/`. Keep the configuration and draft
sources outside tracked website files. The configuration maps all eight locale
codes to `{ "path": "<absolute Markdown path>", "sha256": "<source hash>",
"status": "reviewed" | "unverified" }`. It validates source bytes and the
expected article/reference structure before serving. It does not create site
routes, update navigation or sitemap, or authorize publication. Treat it as a
review aid; article integration and publication require the applicable approvals.

Episode 1.5 uses `node tools/history-rome-preview.mjs <private-episode-web-handoff-folder> [port]`.
It verifies the eight colocated files against `manifest.json` and `WEB_IMPLEMENTER_PROMPT.md`
and serves the Rome article, the Season 1 card and the Greece forward link
in memory at `127.0.0.1:38965` by default. It leaves public HTML, sitemap and
source files untouched and serves preview pages with noindex and no analytics.
The image-free article uses the existing History layout without assigning a
publication date.

For a separate in-memory comparison of Episode 1.7 with its sources, run `node tools/history-japan-preview.mjs "<Japan handoff>" "<China handoff>" "<Rome handoff>" "<Japan images>" "<China images>" [port]`.
Use the same China and Rome directories as the Episode 1.6 preview. Keep all
handoffs and image directories outside the public checkout. Save the three
original responses from the `image` URLs in `japanFigures` as `senju.jpg`,
`white-sake.jpg` and `sake-feast.jpg` in the Japan image directory. The tool
checks the article and image hashes and serves the Season 1 overlay at
`http://127.0.0.1:38967/science/` by default. It writes no public routes or sitemap entries.

Episode 1.1's approved Markdown is in Atrium's `docs/marketing/Content/History series/Ep 1.1/approved/` folder. From this website repository, import the six revised editions and verify all eight with:

```bash
npm run science:episode:sync -- "../mindrink-atrium/docs/marketing/Content/History series/Ep 1.1/approved" --approved --locales de,es,it,pt,id,ja
npm run science:episode:sync -- "../mindrink-atrium/docs/marketing/Content/History series/Ep 1.1/approved" --approved --check
npm run sitemap:update
npm run build
npm test
```

- Keep the first source paragraph as the article deck in the hero; the remaining introductory paragraphs belong in the article body.
- `--approved` requires exactly one canonical or dated `pipeline-polished` source per language in the explicitly supplied directory. Multiple candidates stop the import; do not silently select the latest draft. It validates all eight sources before writing and reuses the website's existing credited images. Legacy canonical filenames plus `_assets/selected` remain supported without this flag.
- `--locales` limits the write/check set. English and French were frozen for the 13 October 2026 six-language refresh; keep the scoped write command above unless the owner explicitly includes them in a subsequent edit. A full `--check` remains read-only and confirms they match their approved originals.
- Editorial `<!-- section:... -->` markers are validated and omitted from rendered headings and prose. Preserve all fifteen references and the source's paragraph divisions, including the five-paragraph Spanish/Italian conclusions. Next-episode teaser variants link to Episode 1.2's actual localized title, not its superseded planned title.
- All eight editions are continuous essays: five `##` sections (including references), no body `###` subsections, and no argument-map diagrams. Image placement follows first-mention anchors (Jiahu, Georgian jar sites, Göbekli Tepe enclosure then pillar). If that structure changes, update the importer before running it.
- Preserve credited images and captions. When references or the opening change, reconcile the article checks with the approved source. Verify that every citation resolves and review the page on mobile and desktop.
- `--check` verifies article content without writing files. Re-importing unchanged content preserves its article modification date.

### Episode 1.2 — Mesopotamia

The approved eight-language source is Atrium's `docs/marketing/Content/History series/Ep 1.2/approved/`. Import without editing that sibling repository:

```bash
npm run science:episode12:sync -- "../mindrink-atrium/docs/marketing/Content/History series/Ep 1.2/approved" --approved
npm run science:episode12:sync -- "../mindrink-atrium/docs/marketing/Content/History series/Ep 1.2/approved" --approved --locale fr
npm run science:episode12:sync -- "../mindrink-atrium/docs/marketing/Content/History series/Ep 1.2/approved" --approved --check
npm run sitemap:update
npm run build
npm test
```

- The route is `science/mesopotamia-beer-written-records.html` under each language prefix. The importer always validates all eight sources and all seven approved originals before writing. `--locale fr` writes only the French article (and French hub/Episode 1.1 only if their substance changed). A full sync still writes all eight editions. Missing sitemap entries are added; `sitemap:update` refreshes `lastmod` after a significant page change. It does not publish or commit.
- `--approved` requires exactly one canonical or dated `pipeline-output` file per locale in the selected directory; missing or ambiguous candidates stop the import rather than selecting a draft. Its original image assets are validated in the parent episode's `_assets/selected/` and against the website copies. Legacy canonical filenames and assets directly inside the source directory remain supported without the flag. Editorial `<!-- section:... -->` markers must identify the three body sections in order and are omitted from the rendered text.
- Source markers control all five image positions. All eight editions are continuous essays: a one-paragraph `###` standfirst, opening image, continuum paragraphs before the first section, three body sections without `###` subsections or the source-comparison table, and the shared figure set (`straw-drinking-seal`, `hammurabi-stele` rather than the earlier Puabi/Rama pair). Unsupported structural changes must fail for review, not silently omit content.
- Keep captions, credits and mobile image-height limits readable; never crop artifacts to fit.
- Approved original images and responsive derivatives live in `assets/science/history/episode-1-2/`. Its [provenance record](../assets/science/history/episode-1-2/README.md) documents rights, hashes and regeneration. Normal content sync needs no image-processing dependency.
- Run both episode importers with `--check` after changing series navigation. Episode 1.1 now uses the approved next page title/number rather than its outdated planned teaser.
- `--check` is read-only; repeat imports preserve publication/modification dates when content is unchanged. Source dates are not verified deployment dates. Record actual release evidence separately in private Atrium, never in this public repo.

### Episode 1.3 — Egypt

- The route is `science/egypt-drinking-with-the-gods.html` under all eight language prefixes. The explicit inputs are in Atrium's read-only `docs/marketing/Content/History series/Ep 1.3/web-handoff/`. Read its README and manifest. Use only the manifest-selected English reference and seven supplied translations; never substitute the older `Approved/` text or search draft folders for alternatives.
- `npm run science:episode13:sync -- "../mindrink-atrium/docs/marketing/Content/History series/Ep 1.3/web-handoff"` imports the exact manifest-selected sources; add `--check` for a read-only comparison or `--locale fr` to scope the writes. The manifest must match the explicit source pins, reference/figure inventory and European Portuguese locale. All eight raw source hashes, the handoff's local Wilkinson PNG and five credited website originals are validated before writing. If an input changes, review the exact user-selected replacement and its new hash rather than bypassing the guard. Do not edit the sibling repository.
- Preserve the source's three main sections with three subsections each, separate conclusion, sixteen numbered references and image-rights paragraph. The selected handoff places the opening image after all three introductory paragraphs in every language. Preserve the order in each source, all five illustration markers and their exact alt text, caption, qualifications and credits. Editorial section comments are not visible text. Do not copy-edit or retranslate the supplied content.
- The proportional, uncropped responsive illustrations and their provenance live in `assets/science/history/episode-1-3/`. The builder is optional local authoring tooling only; it does not install dependencies, call providers or change originals. Keep width/height and `--history-image-ratio` on every image to reserve space before lazy loading and preserve cold citation jumps on phones.
- The importer adds the third same-language hub card when missing and the CollectionPage entry, reciprocal Episode 1.2 next / Episode 1.3 previous navigation, language switches, canonical/hreflang and eight sitemap entries. Episode 1.1 is unchanged. The shared navigation helper keeps the Episode 1.2 forward link intact on later Episode 1.2 imports. Existing season overview copy and the prominent methodology panel stay unchanged.
- Run all three episode source checks, `science:metadata:check`, `sitemap:update`, tests, build and browser QA after changes. Source checks must be no-ops for unchanged inputs. `tests/history-episode13.test.js` independently reconstructs Markdown from the rendered pages and hashes every selected word, paragraph, citation, illustration and bibliography URL. Update those source expectations only after comparing a newly approved selection.
- Preserve the existing article publication date when updating a published route, with Article/social dates consistent. Content updates change modification metadata and sitemap lastmod, not publication scheduling. Source filenames, edition labels and dates are not publication evidence and must not be rendered to readers. Record detailed deployment evidence separately in private Atrium only when authorized; a local import does not publish, commit or push.

### Episode 1.4 — Greece

- The route is `science/greece-wine-and-the-human-mind.html` in all eight languages. Preserve the selected article text, three sections with nine subsections, conclusion, 15 references and citation links. `tests/history-episode14.test.js` reconstructs the selected text and checks the localized navigation and hreflang links.
- The handoff has pending editorial approval and two unverified translations. Website integration does not grant editorial or publication approval; check the current private handoff and resolve its release hold before deploying.
- The new article has no source illustrations and no publication date has been assigned. Do not copy Egypt imagery or invent a date. At release, align publication metadata with the authorized release date. Update sitemap `lastmod` for meaningful page changes.
- The Episode 1.3 importer preserves an existing forward link; the season overview importer preserves the Episode 1.4 link and the selected overview wording. Run their `--check` commands and browser QA after navigation changes.

### Episode 1.7 — Japan

- The eight static routes use `science/japan-and-the-shared-cup.html` and share the three credited images in `assets/science/history/episode-1-7/`. Run `python tools/preview-site.py` to review the actual site without private source files. The separate in-memory overlay above still links to the China draft.
- The static pages link back to the latest available article, Episode 1.4, and the localized hub. Revisit the series links when 1.5 and 1.6 have static routes. Preserve the localized article H1 as the Episode 1.7 card title. The original season headings are provisional.
- `tests/history-episode17.test.js` checks the selected text, captions, sources, images, navigation and metadata without access to the private handoff. The handoff still requires editorial approval before publication. Use the authorized release date for publication metadata, never a draft date.

### History-series overview on the science hubs

- The selected eight-language season overview is in Atrium's `docs/marketing/Content/History series/season-1/`: `season-1.en.md` and the explicitly named dated V2 files for the other seven languages. Read the actual workspace files, not Git snapshots. Do not rewrite them or edit Atrium as part of the website import.
- Run `npm run science:overview:sync -- "../mindrink-atrium/docs/marketing/Content/History series/season-1"` and add `--check` for read-only comparison. The importer validates all eight editions before writing and preserves same-language links to Episodes 1.1–1.4 and 1.7. Episodes 1.5, 1.6 and 1.8–1.11 use the source's localized forthcoming labels and have no links. A route in the checkout does not establish publication or editorial approval. Review each locale's status and deliberately update the importer when another episode is published.
- `tests/science-hub.test.js` reconstructs all eleven episodes from each hub and compares source hashes, including the selected German and Italian working-copy edits. Update hashes only after independently checking the intended source. Episode 1.2 and 1.3 importers retain existing overview cards so article updates cannot silently replace their editorial text.
- Keep methodology prominent above the overview and preserve hub metadata, canonicals, hreflang and localized destinations. Run `sitemap:update`, episode source checks and browser QA after changes. Refresh both hub stylesheet URLs together when changing overview styling; browser QA covers 320/390/768/1280 px and same-language article journeys.

### Search snippets for science pages

- `scripts/science-search-metadata.js` owns the search/social title and description copy for all eight hubs and three history episodes. It is independent of approved article Markdown, editorial headings and visible hub-card copy. Episode 1.1 retains its existing question-led titles; Episode 1.2 uses a compact search title without replacing the long editorial H1. Episode 1.3's search titles make ancient Egypt/alcohol explicit without replacing its approved headline.
- Run `npm run science:metadata:update` and `npm run science:metadata:check` after an approved snippet change, then `sitemap:update`, build and tests. The updater validates all 32 pages before writing and only changes `<title>` and description/title meta tags inside `<head>`. It does not change body markup, JSON-LD, canonicals, hreflang, publication dates or article modification dates. A metadata-only edit is not an article rewrite; record its implementation and deployment separately.
- All three article importers reapply this metadata before comparing output, so content syncs cannot restore old snippets or use new descriptions for visible hub cards. Keep `EPISODE12_LOCALES.description` as the existing editorial/card summary, not the SEO description. Run all three article source checks after changing snippet handling; they must remain no-ops for unchanged content.

## Pre-release QA regressions

- `npm test` covers localized header-logo destinations, FAQ schema/visible-answer parity, corrected article modification metadata, calculator editor-state preservation and image-ratio markup. Keep original publication dates; maintain applicable Article/BlogPosting `dateModified` and `article:modified_time` separately from sitemap lastmod.
- Both history importers must retain each image's `--history-image-ratio` derived from its width/height. The responsive CSS uses a definite, proportionally capped width to reserve space before lazy decoding. Do not revert to auto width on phones: cold citation jumps can miss their targets even when warm screenshots look correct.
- Run `npm run test:reading-paths` alongside the browser suite for Discover, FAQ or short-answer changes. It uses the same Playwright module and channel settings, serves the checkout locally and blocks outside traffic. To compare layouts across edits, set `READING_PATHS_REPORT` to an absolute, private directory outside the site. Run `npm run test:reading-paths -- --before` before editing, then `npm run test:reading-paths` with the same directory for screenshots, comparisons and journey results. The normal test also works without a report.
- Run `npm run test:calculator-examples` for the nine calculator editions using the same Playwright module and its Chromium binary. The suite intercepts all requests locally. Set `MINDRINK_QA_SCREENSHOT_DIR` to an existing private directory for screenshots. Optional filters after `--` are `normal static failed width zoom protect guide privacy`.
- Run `npm run test:browser` before releasing changes to calculator input, article figures/citations or localized navigation. This optional authoring check needs an installed Playwright module/browser; it is separate from the production build. Set `MINDRINK_PLAYWRIGHT_MODULE` to an existing module path if it is not locally resolvable; optionally set `MINDRINK_BROWSER_CHANNEL` (Windows defaults to Edge). Do not commit machine-specific runtime paths or automatically install a browser in production.
- The browser check blocks external traffic and tests actual character-by-character decimal input, invalid quantities, cold/delayed image loads, stable sizing in both episodes at 320/390/768/1280 px, methodology phone overflow and same-language logo clicks across eight languages. A warm-image test or whole-value field fill alone is not sufficient.
- The release browser check also covers homepage text and store badges in all eight languages at 240 and 320 CSS px. It checks for horizontal overflow, badge stacking at 240 px, side-by-side badges at 320 px, and visible keyboard focus at 240 px. Run `npm run test:homepage:zoom` for the same offline checks using native 200% tab zoom with an already installed Playwright Chromium. The ordinary release check sets CSS viewport widths directly; it does not claim native-zoom coverage.
