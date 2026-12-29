import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Deterministic contrast regression for WEB-20261228-CONTRAST-QA (P2.1).
// Statically checks the shared rules in styles.css and computes WCAG 2.2
// contrast ratios (unrounded) for the declared colour pairs. Rendered-state
// verification lives in the browser QA matrix; this test guards the source.
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lum = rgb => {
  const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (fg, bg) => {
  const l1 = lum(typeof fg === 'string' ? hex(fg) : fg);
  const l2 = lum(typeof bg === 'string' ? hex(bg) : bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

// Extracts one rule block for an exact selector (no nested braces in this file's rules).
const rule = selector => {
  const start = css.indexOf(selector + ' {');
  assert.ok(start >= 0, 'rule missing: ' + selector);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
};
const varValue = name => {
  const m = css.match(new RegExp('--' + name + ':\\s*(#[0-9A-Fa-f]{6})'));
  assert.ok(m, 'variable missing: --' + name);
  return m[1];
};

test('scoped accessible text variables exist with the ticket-specified values', () => {
  assert.equal(varValue('link-text'), '#145FC6');
  assert.equal(varValue('amber-text'), '#8F531F');
  // Original palette variables are preserved.
  assert.equal(varValue('amber'), '#F4A261');
  assert.equal(varValue('blue-accent'), '#3A86FF');
  assert.equal(varValue('text-dark'), '#1A1A1A');
  assert.equal(varValue('soft-amber-bg'), '#FFF4E6');
});

test('declared colour pairs meet WCAG 2.2 AA with unrounded ratios', () => {
  const LINK = varValue('link-text');
  const AMBER_TEXT = varValue('amber-text');
  const DARK = varValue('text-dark');
  // Normal text needs 4.5:1; non-text cues need 3:1.
  assert.ok(ratio(LINK, '#FFFFFF') >= 4.5, 'link-text on white: ' + ratio(LINK, '#FFFFFF'));
  assert.ok(ratio(LINK, '#FFF4E6') >= 4.5, 'link-text on soft amber: ' + ratio(LINK, '#FFF4E6'));
  assert.ok(ratio(AMBER_TEXT, '#FFFFFF') >= 4.5, 'amber-text on white: ' + ratio(AMBER_TEXT, '#FFFFFF'));
  assert.ok(ratio(AMBER_TEXT, '#FFF4E6') >= 4.5, 'amber-text on soft amber: ' + ratio(AMBER_TEXT, '#FFF4E6'));
  // The Science link sits on a gradient. Check the darker endpoint, not just the white parent.
  const card = rule('.science-episode-card');
  assert.match(card, /linear-gradient\(145deg, #fff 0%, #fff8ef 100%\)/i);
  assert.ok(ratio(AMBER_TEXT, '#FFF8EF') >= 4.5, 'episode hover on the tinted end of the card');
  assert.ok(ratio(DARK, '#F4A261') >= 4.5, 'button text on amber: ' + ratio(DARK, '#F4A261'));
  assert.ok(ratio(DARK, '#E8944F') >= 4.5, 'button text on amber hover: ' + ratio(DARK, '#E8944F'));
  assert.ok(ratio('#3A86FF', '#FFFFFF') >= 3, 'focus ring on white (non-text): ' + ratio('#3A86FF', '#FFFFFF'));
  assert.ok(ratio(AMBER_TEXT, '#FFFFFF') >= 3, 'input focus ring on white (non-text)');
  assert.ok(ratio('#034965', '#F4A261') >= 4.5, 'unit helper text on amber chip: ' + ratio('#034965', '#F4A261'));
});

// Matches a text `color:` declaration only (not background-color/border-color).
const TEXT_COLOR = /(^|\n)\s*color:\s*([^;]+);/;
const textColor = body => {
  const m = body.match(TEXT_COLOR);
  return m ? m[2].trim() : null;
};

test('primary button keeps the amber background and uses dark text, including hover', () => {
  const base = rule('.btn-primary');
  assert.match(base, /background-color:\s*var\(--amber\)/);
  assert.equal(textColor(base), 'var(--text-dark)');
  const hover = rule('.btn-primary:hover');
  assert.match(hover, /background-color:\s*#E8944F/);
  assert.equal(textColor(hover), null, 'hover must not reintroduce a light text color');
});

test('text-link selectors use the scoped link colour, not the bright accent', () => {
  for (const selector of ['.footer-link', '.contact-strip-email', '.breadcrumb a', '.breadcrumbs a', '.web-mentions article a']) {
    assert.equal(textColor(rule(selector)), 'var(--link-text)', selector);
  }
  // The bright accent remains available for non-text uses (focus rings).
  assert.equal(textColor(rule('a:focus,\nbutton:focus')) === null, true);
  assert.match(rule('a:focus,\nbutton:focus'), /outline:\s*2px solid var\(--blue-accent\)/);
});

test('amber text on light surfaces uses the accessible amber-text variable', () => {
  for (const selector of [
    '.language-option.is-active',
    '.language-option:hover',
    '.nav-link:hover',
    '.footer-link:hover',
    '.contact-strip-email:hover',
    '.breadcrumbs a:hover',
    '.knowledge-link:hover',
    '.science-card-link:hover',
    '.history-copy a:not(.citation):hover',
    '.discover-kicker',
  ]) {
    assert.equal(textColor(rule(selector)), 'var(--amber-text)', selector + ' must use --amber-text for text');
  }
  const open = rule('.language-dropdown[open] .language-toggle');
  assert.equal(textColor(open), 'var(--amber-text)');
  const labels = rule('.science-kicker,\n.history-series-label,\n.science-card-label') || '';
  assert.equal(textColor(labels), 'var(--amber-text)');
  const hubHover = css.match(/\.hub-funnel a:hover,\s*\.hub-links a:hover\s*\{([^}]*)\}/);
  assert.ok(hubHover && textColor(hubHover[1]) === 'var(--amber-text)', 'hub link hover');
});

test('links inside prose stay underlined without changing standalone footer links', () => {
  assert.match(rule('main p .footer-link'), /text-decoration:\s*underline/);
  assert.match(rule('.footer-link'), /text-decoration:\s*none/);
});

test('calculator input focus keeps a visible ring instead of outline: none', () => {
  const focus = rule('.calculator-input:focus');
  assert.doesNotMatch(focus, /outline:\s*none/);
  assert.match(focus, /outline:\s*2px solid var\(--amber-text\)/);
  // The amber border and soft shadow decoration are preserved.
  assert.match(focus, /border-color:\s*var\(--amber\)/);
  assert.match(focus, /box-shadow:/);
});

test('unit helper links use the darker existing teal that passes on the amber chip', () => {
  const body = rule('.unit-question,\n.unit-return');
  assert.equal(textColor(body), '#034965');
  assert.ok(ratio('#034965', '#F4A261') >= 4.5);
});

test('inline links on the dark answer CTA use white underlined text', () => {
  const body = rule('.answer-cta p a');
  assert.equal(textColor(body), 'var(--white)');
  assert.match(body, /text-decoration:\s*underline/);
  // White on the dark navy CTA background passes AA with a wide margin;
  // the underline distinguishes the link from the muted paragraph text.
  assert.ok(ratio(varValue('white'), varValue('navy-outline')) >= 4.5, 'cta link on dark: ' + ratio(varValue('white'), varValue('navy-outline')));
  assert.equal(textColor(rule('.answer-cta p')), 'rgba(255, 255, 255, 0.82)');
});

test('no rule sets bright amber or white text on the amber button surfaces', () => {
  // Guard against regressions reintroducing white-on-amber or amber-on-light text.
  const btnRules = [...css.matchAll(/\.btn-primary[^{]*\{([^}]*)\}/g)].map(m => m[1]);
  for (const body of btnRules) {
    const color = textColor(body);
    assert.ok(color === null || !/var\(--white\)|#FFFFFF|^white$/.test(color), 'btn-primary rule reintroduced light text: ' + color);
  }
});
