const origins = new Set(['https://mindrink.me', 'https://www.mindrink.me']);
const google = new Set([
  'www.google.com', 'www.google.co.uk', 'www.google.de', 'www.google.fr',
  'www.google.es', 'www.google.pt', 'www.google.it', 'www.google.co.jp', 'www.google.co.id',
]);
const otherSearch = new Set(['www.bing.com', 'duckduckgo.com', 'search.yahoo.com', 'www.ecosia.org']);
const routes = /^\/(?:(de|es|fr|id|it|ja|pt)\/)?(?:alcohol-unit-calculator\/|blog\/(?:best-alcohol-tracking-apps|what-counts-as-a-drink-alcohol-units|why-weekly-drinking-patterns-matter)\.html)?$/;

export function engagementLocale(path) {
  if (path === '/en-gb/alcohol-unit-calculator/') return 'en';
  if (path === '/pt-pt/alcohol-unit-calculator/') return 'pt';
  const match = routes.exec(path);
  return match ? match[1] || 'en' : null;
}

export function classifyArrival(value) {
  // Reject ambiguous authorities before URL can repair them (including empty credentials).
  if (typeof value !== 'string' || /[\\\s]/.test(value)
    || !/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(value)) return 'unknown';
  try {
    const { hostname, origin, port } = new URL(value);
    if (port || hostname.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return 'unknown';
    if (origins.has(origin)) return 'internal';
    if (google.has(hostname)) return 'google';
    if (otherSearch.has(hostname)) return 'other_search';
    return 'other_external';
  } catch {
    return 'unknown';
  }
}

export function observeForeground(win, enabled, emit) {
  const doc = win.document;
  const thresholds = [10, 30];
  let elapsed = 0;
  let since = null;
  let timer;
  let frozen = false;
  let away = false;
  let stopped = false;
  const listeners = [
    [win, ['focus', 'blur', 'pagehide', 'pageshow']],
    [doc, ['visibilitychange', 'prerenderingchange', 'freeze', 'resume']],
  ];
  function stop() {
    stopped = true;
    win.clearTimeout(timer);
    since = null;
    elapsed = 0;
    for (const [target, names] of listeners) {
      for (const name of names) target.removeEventListener(name, update);
    }
  }
  function update(event) {
    if (stopped) return;
    if (!enabled()) return stop();
    win.clearTimeout(timer);
    const now = win.performance.now();
    const type = event?.type;
    if (type === 'freeze' || type === 'resume') frozen = type === 'freeze';
    if (type === 'pagehide' || type === 'pageshow') away = type === 'pagehide';
    const active = !away && !frozen && type !== 'blur' && doc.visibilityState === 'visible'
      && !doc.prerendering && doc.hasFocus();
    // A timer that discovers a missed pause cannot establish when focus was lost.
    if (since !== null && (active || event)) elapsed += now - since;
    since = null;
    if (!active) return;
    while (thresholds.length && elapsed >= thresholds[0] * 1000) {
      if (!enabled()) return stop();
      emit(thresholds.shift());
    }
    if (!thresholds.length) return stop();
    since = now;
    timer = win.setTimeout(update, thresholds[0] * 1000 - elapsed);
  }
  for (const [target, names] of listeners) {
    for (const name of names) target.addEventListener(name, update);
  }
  update();
  return stop;
}
