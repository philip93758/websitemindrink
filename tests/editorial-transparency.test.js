import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Regression coverage for WEB-20261228-EDITORIAL (P1.1-P1.3):
// guide author structured data, About editorial sections and Reduce Drinking
// withdrawal guidance across all eight languages. The expected localized copy
// lives in tests/fixtures/editorial-copy.json.
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const copy = JSON.parse(read('tests/fixtures/editorial-copy.json'));

const locales = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'];
const prefix = locale => (locale === 'en' ? '' : locale + '/');
const guides = [
  'am-i-drinking-too-much-without-judgment.html',
  'best-alcohol-tracking-apps.html',
  'how-alcohol-guidelines-are-created.html',
  'how-much-alcohol-is-too-much-weekly-consumption.html',
  'how-to-track-alcohol-consumption-without-rules.html',
  'occasional-vs-regular-drinking.html',
  'should-i-worry-about-my-drinking-if-i-feel-fine.html',
  'what-counts-as-a-drink-alcohol-units.html',
  'why-weekly-drinking-patterns-matter.html',
];
const EXPECTED_AUTHOR = { '@type': 'Organization', name: 'Mindrink', url: 'https://mindrink.me/' };

const schemas = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit));
  if (node && typeof node === 'object') {
    visit(node);
    Object.values(node).forEach(child => walk(child, visit));
  }
};
const collect = (html, type) => {
  const found = [];
  walk(schemas(html), node => { if (node['@type'] === type) found.push(node); });
  return found;
};

test('P1.1: all 72 guides name Mindrink as Organization author and preserve publisher, dates and breadcrumbs', () => {
  for (const locale of locales) {
    for (const guide of guides) {
      const file = prefix(locale) + 'blog/' + guide;
      const html = read(file);
      const postings = collect(html, 'BlogPosting');
      assert.equal(postings.length, 1, file + ': exactly one BlogPosting');
      const posting = postings[0];
      assert.deepEqual(posting.author, EXPECTED_AUTHOR, file + ': organization author');
      assert.equal(posting.publisher?.['@type'], 'Organization', file + ': publisher type');
      assert.equal(posting.publisher?.name, 'Mindrink', file + ': publisher name');
      assert.ok(posting.publisher?.logo?.url, file + ': publisher logo');
      assert.ok(posting.datePublished && posting.dateModified, file + ': article dates');
      assert.ok(posting.headline && posting.description, file + ': headline and description');
      assert.equal(collect(html, 'BreadcrumbList').length, 1, file + ': breadcrumb preserved');
      assert.ok(!html.includes('Mindrink Team'), file + ': no Person author remains');
    }
  }
});

test('P1.1: the eight methodology pages keep their separate Article author for the scientific review', () => {
  for (const locale of locales) {
    const file = prefix(locale) + 'methodology.html';
    const articles = collect(read(file), 'Article');
    assert.equal(articles.length, 1, file + ': exactly one Article');
    assert.deepEqual(articles[0].author, { '@type': 'Person', name: 'Mindrink Team' }, file + ': methodology author untouched');
  }
});

test('P1.2: every About page has one editorial section between the intro and Contact', () => {
  for (const locale of locales) {
    const file = prefix(locale) + 'about.html';
    const html = read(file);
    const c = copy[locale].about;
    assert.equal(html.split('<h2 class="section-title">' + c.h2 + '</h2>').length - 1, 1, file + ': exactly one editorial H2');
    const introIdx = html.indexOf('<p class="about-intro">');
    const editorialIdx = html.indexOf(c.h2);
    const contactIdx = html.indexOf('<section class="how-it-works" id="contact"');
    assert.ok(introIdx > -1, file + ': intro present');
    assert.ok(editorialIdx > introIdx, file + ': editorial section follows the intro');
    assert.ok(contactIdx > editorialIdx, file + ': editorial section precedes Contact');
    const editorial = html.slice(editorialIdx, contactIdx);
    assert.ok(editorial.includes(c.p1), file + ': first paragraph');
    assert.equal(editorial.split('href="#contact"').length - 1, 1, file + ': one correction link');
    assert.ok(editorial.includes('<a href="#contact">' + c.p2Link + '</a>'), file + ': invitation link text');
    assert.ok(!editorial.includes('tally.so') && !editorial.includes('mailto:'), file + ': no new contact channels');
    // Existing Contact section, feedback destination and email are preserved.
    const contact = html.slice(contactIdx);
    assert.ok(contact.includes('https://tally.so/r/WOr06N?source=website_about'), file + ': feedback form destination');
    assert.ok(contact.includes('mailto:'), file + ': email link');
    // Metadata and language routing are preserved.
    assert.equal((html.match(/<link rel="canonical"/g) || []).length, 1, file + ': one canonical');
    assert.equal((html.match(/<link rel="alternate" hreflang=/g) || []).length, 9, file + ': nine hreflang alternates');
    assert.equal((html.match(/<h1\b/g) || []).length, 1, file + ': one H1');
  }
});

test('P1.2: About section structure is consistent across all eight languages', () => {
  const counts = locales.map(locale => (read(prefix(locale) + 'about.html').match(/<section\b/g) || []).length);
  assert.equal(new Set(counts).size, 1, 'About section counts differ: ' + counts.join(','));
  assert.equal(counts[0], 5, 'intro, editorial, contact, privacy and terms sections');
});

test('P1.3: every Reduce Drinking page shows the safety paragraph first in #short-answer with its localized source', () => {
  for (const locale of locales) {
    const file = prefix(locale) + 'reduce-drinking.html';
    const html = read(file);
    const s = copy[locale].safety;
    const section = html.match(/<section id="short-answer"[^>]*>([\s\S]*?)<\/section>/);
    assert.ok(section, file + ': short-answer section present');
    const body = section[1];
    const headingEnd = body.indexOf('</h2>') + '</h2>'.length;
    const firstParagraphStart = body.indexOf('<p>', headingEnd);
    const firstParagraph = body.slice(firstParagraphStart, body.indexOf('</p>', firstParagraphStart) + '</p>'.length);
    assert.ok(firstParagraph.startsWith('<p>' + s.text), file + ': safety text is the first paragraph after the heading');
    assert.ok(
      firstParagraph.includes('<a href="' + s.url + '" target="_blank" rel="noopener noreferrer">' + s.linkText + '</a>'),
      file + ': localized source link with site-standard attributes',
    );
    assert.equal(html.split(s.url).length - 1, 1, file + ': source URL appears exactly once');
    assert.ok(body.indexOf(s.text) < body.indexOf('alcohol-unit-calculator'), file + ': practical advice and calculator link retained after the safety note');
    assert.equal((html.match(/<link rel="canonical"/g) || []).length, 1, file + ': one canonical');
    assert.equal((html.match(/<section id="short-answer"/g) || []).length, 1, file + ': one short-answer section');
  }
});

test('P1.3: visible Reduce Drinking FAQs still match their structured answers', () => {
  for (const locale of locales) {
    const file = prefix(locale) + 'reduce-drinking.html';
    const html = read(file);
    // The schema stores plain text; visible answers may wrap phrases in links.
    const plain = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const visible = [...html.matchAll(/<details[^>]*>[\s\S]*?<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>[\s\S]*?<\/details>/g)]
      .map(match => ({ name: plain(match[1]), text: plain(match[2]) }));
    const schema = schemas(html).find(item => item['@type'] === 'FAQPage');
    assert.ok(schema, file + ': FAQPage schema present');
    assert.ok(visible.length > 0, file + ': visible FAQs present');
    assert.deepEqual(schema.mainEntity.map(item => ({ name: item.name, text: item.acceptedAnswer.text })), visible, file + ': FAQ parity');
  }
});
