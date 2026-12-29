import { classifyArrival, engagementLocale, observeForeground } from './analytics-engagement.js?v=analytics-20261216';

export const ANALYTICS_EVENTS = Object.freeze({
  foregroundReached: 'page_foreground_reached',
  sitePageViewed: 'site_page_viewed',
  internalNavigationClicked: 'internal_navigation_clicked',
  calculatorStarted: 'calculator_started',
  calculationCompleted: 'calculation_completed',
  calculatorTotalAdded: 'calculator_total_added',
  calculatorGuideViewed: 'calculator_guide_viewed',
  appCtaClicked: 'app_cta_clicked',
  appCtaViewed: 'app_cta_viewed',
  appStoreClicked: 'app_store_clicked',
  appStoreViewed: 'app_store_viewed',
  appComparisonSectionViewed: 'app_comparison_section_viewed',
});

export const ANALYTICS_OPT_OUT_KEY = 'mindrink_analytics_opt_out';

const SUPPORTED_LOCALES = new Set(['en', 'de', 'fr', 'es', 'pt', 'id', 'it', 'ja']);
const ALLOWED_CTA_LOCATIONS = new Set(['calculator_footer']);
const ALLOWED_CALCULATOR_GUIDES = new Set(['drink_units', 'weekly_patterns']);
const ALLOWED_EVENT_NAMES = new Set(Object.values(ANALYTICS_EVENTS));
const SDK_PROPERTY_KEYS = new Set([
  'token',
  'distinct_id',
  '$device_id',
  '$lib',
  '$lib_version',
]);
const SOURCES = new Set(['internal', 'google', 'other_search', 'other_external', 'unknown']);

function validComparisonSection(section, pathname) {
  return section === 'mindrink'
    && /^\/(?:de\/|fr\/|es\/|pt\/|id\/|it\/|ja\/)?blog\/best-alcohol-tracking-apps\.html$/.test(normalizePagePath(pathname));
}

function storePageFamily(pathname, placement) {
  const path = normalizePagePath(pathname);
  const localePrefix = '(?:(?:en|de|fr|es|pt|id|it|ja)/)?';
  const home = new RegExp(`^/${localePrefix}(?:index\\.html)?$`).test(path);
  const comparison = new RegExp(`^/${localePrefix}blog/best-alcohol-tracking-apps\\.html$`).test(path);
  if (home && ['home_hero', 'home_footer'].includes(placement)) return 'home';
  if (comparison && placement === 'comparison_footer') return 'app_comparison';
  return null;
}

export function resolveStoreCta(href, pathname, placement) {
  const pageFamily = storePageFamily(pathname, placement);
  if (!pageFamily) return null;

  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    let store;
    if (url.hostname === 'apps.apple.com'
      && /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id6756892721\/?$/.test(url.pathname)) {
      store = 'app_store';
    } else if (url.hostname === 'play.google.com'
      && url.pathname === '/store/apps/details'
      && url.searchParams.get('id') === 'com.mindrink.app') {
      store = 'google_play';
    } else return null;
    return { store, cta_location: placement, page_family: pageFamily };
  } catch {
    return null;
  }
}

export function normalizePagePath(pathname) {
  if (typeof pathname !== 'string') return null;
  const path = pathname.split(/[?#]/, 1)[0];
  if (!/^\/[a-zA-Z0-9._/-]*$/.test(path) || path.length > 240 || path.includes('//')
    || /\/\.{1,2}(?:\/|$)/.test(path)) return null;
  const directory = path.replace(/\/index\.html$/, '/');
  return engagementLocale(directory) ? directory : path;
}

export function resolveInternalNavigation(href, { origin, pathname } = {}) {
  try {
    const siteOrigin = new URL(origin).origin;
    const destination = new URL(href, siteOrigin);
    if (destination.origin !== siteOrigin || !/^https?:$/.test(destination.protocol)) return null;

    const fromPagePath = normalizePagePath(pathname);
    const toPagePath = normalizePagePath(destination.pathname);
    if (!fromPagePath || !toPagePath || fromPagePath === toPagePath) return null;

    return {
      from_page_path: fromPagePath,
      to_page_path: toPagePath,
    };
  } catch {
    return null;
  }
}

export function browserPrivacySignalActive({
  globalPrivacyControl,
  navigatorDoNotTrack,
  windowDoNotTrack,
  msDoNotTrack,
} = {}) {
  const doNotTrackValues = [navigatorDoNotTrack, windowDoNotTrack, msDoNotTrack]
    .map((value) => String(value ?? '').toLowerCase());
  return globalPrivacyControl === true
    || doNotTrackValues.includes('1')
    || doNotTrackValues.includes('yes');
}

export function sanitizePosthogEvent(event) {
  const name = event?.event;
  if (!ALLOWED_EVENT_NAMES.has(name)) return null;
  const input = event.properties || {};
  const properties = {};
  for (const key of SDK_PROPERTY_KEYS) {
    if (typeof input[key] === 'string' && /^[a-zA-Z0-9._+-]{1,160}$/.test(input[key])) properties[key] = input[key];
  }
  if ('$process_person_profile' in input) properties.$process_person_profile = false;
  if ('$geoip_disable' in input) properties.$geoip_disable = true;
  if (SUPPORTED_LOCALES.has(input.locale)) properties.locale = input.locale;
  const path = normalizePagePath(input.page_path);
  const eligible = path && path === input.page_path && engagementLocale(path) === properties.locale;
  if (name === ANALYTICS_EVENTS.internalNavigationClicked) {
    const from = normalizePagePath(input.from_page_path);
    const to = normalizePagePath(input.to_page_path);
    if (!from || !to || from === to) return null;
    properties.from_page_path = from;
    properties.to_page_path = to;
  } else if (path) {
    properties.page_path = path;
  } else if (input.page_path !== undefined) return null;

  switch (name) {
    case ANALYTICS_EVENTS.sitePageViewed:
      if (eligible && SOURCES.has(input.arrival_source)) properties.arrival_source = input.arrival_source;
      break;
    case ANALYTICS_EVENTS.foregroundReached:
      if (!eligible || ![10, 30].includes(input.threshold_seconds)) return null;
      properties.threshold_seconds = input.threshold_seconds;
      break;
    case ANALYTICS_EVENTS.internalNavigationClicked:
      break;
    case ANALYTICS_EVENTS.appComparisonSectionViewed:
      if (!validComparisonSection(input.section, path)) return null;
      properties.section = 'mindrink';
      properties.page_family = 'app_comparison';
      break;
    case ANALYTICS_EVENTS.appStoreClicked:
    case ANALYTICS_EVENTS.appStoreViewed:
      if (!['app_store', 'google_play'].includes(input.store)
        || !input.page_family || storePageFamily(path, input.cta_location) !== input.page_family) return null;
      properties.store = input.store;
      properties.page_family = input.page_family;
      properties.cta_location = input.cta_location;
      break;
    default:
      if (input.calculator_type === 'alcohol_unit') properties.calculator_type = input.calculator_type;
      if (name === ANALYTICS_EVENTS.calculatorGuideViewed) {
        if (!ALLOWED_CALCULATOR_GUIDES.has(input.guide)) return null;
        properties.guide = input.guide;
      }
      if ([ANALYTICS_EVENTS.appCtaViewed, ANALYTICS_EVENTS.appCtaClicked].includes(name)) {
        if (!ALLOWED_CTA_LOCATIONS.has(input.cta_location)) return null;
        properties.cta_location = input.cta_location;
      }
  }

  const safe = { event: name, properties };
  if (typeof event.uuid === 'string' && /^[a-f0-9-]{36}$/i.test(event.uuid)) safe.uuid = event.uuid;
  if (event.timestamp instanceof Date || Number.isFinite(event.timestamp)) safe.timestamp = event.timestamp;
  if (Number.isFinite(event.offset)) safe.offset = event.offset;
  return safe;
}

function validConfig(config) {
  if (!config?.publicToken || typeof config.publicToken !== 'string') return null;

  try {
    const apiHost = new URL(config.apiHost || 'https://eu.i.posthog.com');
    if (!config.publicToken.trim() || apiHost.href !== 'https://eu.i.posthog.com/') return null;
    return { publicToken: config.publicToken.trim(), apiHost: apiHost.origin };
  } catch {
    return null;
  }
}

function safeStorageRead(storage) {
  try {
    return storage?.getItem(ANALYTICS_OPT_OUT_KEY) === 'true';
  } catch {
    return false;
  }
}

function safeStorageWrite(storage, optedOut) {
  try {
    if (optedOut) storage?.setItem(ANALYTICS_OPT_OUT_KEY, 'true');
    else storage?.removeItem(ANALYTICS_OPT_OUT_KEY);
  } catch {
    // The in-memory choice still applies for this page visit.
  }
}

export function createAnalyticsController({
  loadConfig,
  loadPosthog,
  storage,
  getContext,
  privacySignal = false,
  browser,
  onView,
  onStop,
}) {
  const veto = () => typeof privacySignal === 'function' ? privacySignal() : privacySignal;
  let blockedByPrivacySignal = veto();
  let optedOut = blockedByPrivacySignal || safeStorageRead(storage);
  let stopForeground;
  let failed = false;
  let sdk = null;
  let initialization = null;
  let eventQueue = [];
  let sitePageViewRequested = false;
  let sitePageViewQueued = false;
  let calculatorStarted = false;
  let appCtaViewed = false;
  const calculatorGuidesViewed = new Set();
  const comparisonSectionsViewed = new Set();
  const storeButtonsViewed = new Set();

  function contextProperties({ includePagePath = true, calculator = false } = {}) {
    const context = getContext?.() || {};
    const properties = {
      locale: SUPPORTED_LOCALES.has(context.locale) ? context.locale : 'en',
    };
    if (includePagePath) properties.page_path = normalizePagePath(context.pathname);
    if (calculator) properties.calculator_type = 'alcohol_unit';
    return properties;
  }

  function suspend() {
    optedOut = true;
    eventQueue = [];
    stopForeground?.();
    onStop?.();
    try {
      sdk?.stopSessionRecording?.();
      sdk?.persistence?.clear?.();
      sdk?.sessionPersistence?.clear?.();
    } catch {
      // The controller gate still blocks all further events.
    }
  }

  function enabled() {
    blockedByPrivacySignal ||= veto();
    if (!optedOut && (blockedByPrivacySignal || safeStorageRead(storage))) suspend();
    return !optedOut && !failed;
  }

  function captureNow(item) {
    if (!enabled() || !sdk) return false;
    try {
      const { locale, page_path } = item.properties;
      const view = item.event === ANALYTICS_EVENTS.sitePageViewed;
      const eligible = view && engagementLocale(page_path) === locale;
      const properties = { ...item.properties, $geoip_disable: true };
      if (eligible) {
        try {
          properties.arrival_source = classifyArrival(browser?.document.referrer);
        } catch {
          properties.arrival_source = 'unknown';
        }
      }
      const captured = sdk.capture(item.event, properties);
      if (sdk.__loaded && !captured) return false;
      if (view && enabled()) {
        if (eligible && browser) {
          stopForeground = observeForeground(browser, () => enabled()
            && normalizePagePath(getContext().pathname) === page_path, threshold_seconds => {
            captureNow({ event: ANALYTICS_EVENTS.foregroundReached, properties: { locale, page_path, threshold_seconds } });
          });
        }
        onView?.();
      }
      return true;
    } catch {
      return false;
    }
  }

  function flushQueue() {
    const queued = eventQueue;
    eventQueue = [];
    queued.forEach(captureNow);
  }

  async function ensureInitialized() {
    if (!enabled()) return null;
    if (sdk) {
      flushQueue();
      return sdk;
    }
    if (initialization) return initialization;

    initialization = (async () => {
      const config = validConfig(await loadConfig());
      if (!config || !enabled()) return null;

      const loadedSdk = await loadPosthog();
      if (!loadedSdk || typeof loadedSdk.init !== 'function' || !enabled()) return null;

      loadedSdk.init(config.publicToken, {
        api_host: config.apiHost,
        ip: false,
        debug: false,
        get_current_url: () => 'https://mindrink.me/',
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_heatmaps: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
        capture_performance: false,
        rageclick: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        person_profiles: 'never',
        persistence: 'memory',
        disableDeviceModel: true,
        save_referrer: false,
        save_campaign_params: false,
        disable_scroll_properties: true,
        disable_external_dependency_loading: true,
        disable_web_experiments: true,
        disable_capture_url_hashes: true,
        request_batching: false,
        disable_beacon: true,
        __preview_disable_xhr_credentials: true,
        before_send: event => enabled() ? sanitizePosthogEvent(event) : null,
      });

      if (!enabled()) return null;
      // Pinned slim SDK: save_referrer alone does not disable search keywords
      // or session attribution. Do not retain failed requests for later replay.
      if (loadedSdk.__loaded) {
        if (typeof loadedSdk.sessionPersistence?.update_search_keyword !== 'function'
          || typeof loadedSdk.sessionPropsManager?._sessionSourceParamGenerator !== 'function'
          || typeof loadedSdk._retryQueue?._enqueue !== 'function') return null;
        loadedSdk.sessionPersistence.update_search_keyword = () => {};
        loadedSdk.sessionPropsManager._sessionSourceParamGenerator = () => ({});
        loadedSdk._retryQueue._enqueue = () => {};
      }
      sdk = loadedSdk;
      flushQueue();
      return sdk;
    })().catch(() => {
      eventQueue = [];
      return null;
    }).finally(() => {
      if (!sdk) {
        eventQueue = [];
        failed = true;
      }
      initialization = null;
    });

    return initialization;
  }

  function enqueue(event, extraProperties = {}, contextOptions = {}) {
    if (!enabled() || !ALLOWED_EVENT_NAMES.has(event)) return false;
    const item = {
      event,
      properties: { ...contextProperties(contextOptions), ...extraProperties },
    };
    if (item.properties.page_path === null) return false;
    if (sdk) return captureNow(item);
    eventQueue.push(item);
    void ensureInitialized();
    return true;
  }

  function requestSitePageView() {
    sitePageViewRequested = true;
    if (sitePageViewQueued || optedOut) return false;
    sitePageViewQueued = true;
    return enqueue(ANALYTICS_EVENTS.sitePageViewed);
  }

  async function setOptOut(nextOptOut) {
    if ((blockedByPrivacySignal || veto()) && !nextOptOut) return false;
    safeStorageWrite(storage, nextOptOut);
    if (nextOptOut) {
      suspend();
      return true;
    }
    optedOut = false;
    if (sitePageViewRequested) requestSitePageView();
    await ensureInitialized();
    return true;
  }

  return Object.freeze({
    getState: () => (blockedByPrivacySignal ? 'blocked' : optedOut ? 'opted_out' : 'enabled'),
    setOptOut,
    recheck: enabled,
    suspend,
    ready: () => initialization || Promise.resolve(sdk),
    sitePageViewed: requestSitePageView,
    internalNavigationClicked(toPagePath) {
      const context = getContext?.() || {};
      const fromPagePath = normalizePagePath(context.pathname);
      const normalizedDestination = normalizePagePath(toPagePath);
      if (!fromPagePath || !normalizedDestination || fromPagePath === normalizedDestination) return false;
      return enqueue(
        ANALYTICS_EVENTS.internalNavigationClicked,
        {
          from_page_path: fromPagePath,
          to_page_path: normalizedDestination,
        },
        { includePagePath: false },
      );
    },
    calculatorStarted() {
      if (calculatorStarted || optedOut) return false;
      calculatorStarted = true;
      return enqueue(ANALYTICS_EVENTS.calculatorStarted, {}, { calculator: true });
    },
    calculationCompleted: () => enqueue(
      ANALYTICS_EVENTS.calculationCompleted,
      {},
      { calculator: true },
    ),
    calculatorTotalAdded: () => enqueue(
      ANALYTICS_EVENTS.calculatorTotalAdded,
      {},
      { calculator: true },
    ),
    calculatorGuideViewed(guide) {
      const path = normalizePagePath(getContext?.()?.pathname);
      if (optedOut || calculatorGuidesViewed.has(guide) || !ALLOWED_CALCULATOR_GUIDES.has(guide)
        || !/^\/(?:(?:en-gb|pt-pt|de|fr|es|pt|id|it|ja)\/)?alcohol-unit-calculator\/$/.test(path)) return false;
      calculatorGuidesViewed.add(guide);
      return enqueue(ANALYTICS_EVENTS.calculatorGuideViewed, { guide }, { calculator: true });
    },
    appCtaClicked(ctaLocation) {
      if (!ALLOWED_CTA_LOCATIONS.has(ctaLocation)) return false;
      return enqueue(
        ANALYTICS_EVENTS.appCtaClicked,
        { cta_location: ctaLocation },
        { calculator: true },
      );
    },
    appCtaViewed(ctaLocation) {
      if (appCtaViewed || optedOut || !ALLOWED_CTA_LOCATIONS.has(ctaLocation)) return false;
      appCtaViewed = true;
      return enqueue(
        ANALYTICS_EVENTS.appCtaViewed,
        { cta_location: ctaLocation },
        { calculator: true },
      );
    },
    appStoreClicked(href, placement) {
      const properties = resolveStoreCta(href, getContext?.()?.pathname, placement);
      return properties ? enqueue(ANALYTICS_EVENTS.appStoreClicked, properties) : false;
    },
    appStoreViewed(href, placement) {
      const properties = resolveStoreCta(href, getContext?.()?.pathname, placement);
      if (optedOut || !properties) return false;
      const key = `${placement}:${properties.store}`;
      if (storeButtonsViewed.has(key)) return false;
      storeButtonsViewed.add(key);
      return enqueue(ANALYTICS_EVENTS.appStoreViewed, properties);
    },
    appComparisonSectionViewed(section) {
      if (optedOut || comparisonSectionsViewed.has(section)
        || !validComparisonSection(section, getContext?.()?.pathname)) return false;
      comparisonSectionsViewed.add(section);
      return enqueue(ANALYTICS_EVENTS.appComparisonSectionViewed, { section, page_family: 'app_comparison' });
    },
  });
}
