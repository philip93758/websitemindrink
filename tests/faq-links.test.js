import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('routes each English FAQ answer to the page promised by its question', () => {
  const faq = readFileSync(join(ROOT, 'faq.html'), 'utf8');
  const weeklyArticle = join(ROOT, 'blog', 'why-weekly-drinking-patterns-matter.html');

  assert.match(faq, /href="\/reduce-drinking\.html" class="faq-card">\s*<strong>Reduce drinking without quitting<\/strong>/);
  assert.match(faq, /href="\/blog\/why-weekly-drinking-patterns-matter\.html#example-week" class="faq-card">\s*<strong>How does a week of entries help\?<\/strong>/);
  assert.ok(existsSync(weeklyArticle), 'weekly-pattern FAQ target must exist');
});

const privacyQuestions = {
  en: ["Is my drinking history stored in the cloud?", "Is private alcohol tracking possible?", "Data Management", "privacy policy"],
  fr: ["Mon historique de consommation est-il stocké dans le cloud ?", "Puis-je suivre ma consommation d’alcool en privé ?", "Gestion des données", "politique de confidentialité"],
  de: ["Wird mein Trinkverlauf in der Cloud gespeichert?", "Kann ich meinen Alkoholkonsum privat erfassen?", "Datenverwaltung", "Datenschutzerklärung"],
  es: ["¿Mi historial de consumo se guarda en la nube?", "¿Puedo llevar un registro privado de mi consumo de alcohol?", "Gestión de datos", "política de privacidad"],
  pt: ["Meu histórico de consumo fica na nuvem?", "Posso registrar meu consumo de álcool de forma privada?", "Gestão de dados", "política de privacidade"],
  id: ["Apakah riwayat konsumsi saya disimpan di cloud?", "Apakah saya bisa mencatat konsumsi alkohol secara privat?", "Data Management (pengelolaan data)", "Kebijakan privasi"],
  it: ["I miei dati sulle consumazioni sono archiviati nel cloud?", "Posso tenere un registro privato del mio consumo di alcol?", "Gestione dati", "informativa sulla privacy"],
  ja: ["飲酒データはクラウドに保存されますか？", "飲酒記録を非公開でつけられますか？", "データ管理", "プライバシーポリシー"],
};

const normalize = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

for (const [locale, [cloudQuestion, trackingQuestion, settingsLabel, policyLabel]] of Object.entries(privacyQuestions)) {
  const prefix = locale === 'en' ? '' : `${locale}/`;
  for (const [kind, name] of [['cloud storage', cloudQuestion], ['private tracking', trackingQuestion]]) {
    test(`${locale}: ${kind} FAQ has one visible answer and matching structured data`, () => {
      const html = readFileSync(join(ROOT, prefix, 'faq.html'), 'utf8');
      const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map(match => JSON.parse(match[1])).filter(item => item['@type'] === 'FAQPage');
      assert.equal(schemas.length, 1);
      assert.equal(schemas[0].mainEntity.length, 6);
      const questions = schemas[0].mainEntity.filter(item => item.name === name);
      assert.equal(questions.length, 1);
      assert.equal(questions[0]['@type'], 'Question');
      assert.equal(questions[0].acceptedAnswer['@type'], 'Answer');

      const entries = [...html.matchAll(/<details class="feature"[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)]
        .filter(match => normalize(match[1]) === name);
      assert.equal(entries.length, 1);
      const visibleAnswer = [...entries[0][2].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1]).join(' ');
      assert.equal(normalize(visibleAnswer), questions[0].acceptedAnswer.text);
      assert.match(visibleAnswer, /Mindrink/);
      if (kind === 'cloud storage') {
        assert.ok(visibleAnswer.includes(settingsLabel));
        assert.ok(visibleAnswer.includes(`<a href="/${prefix}privacy.html" class="footer-link">${policyLabel}</a>`));
        assert.ok(existsSync(join(ROOT, prefix, 'privacy.html')));
      } else {
        assert.match(visibleAnswer, /iPhone/);
        assert.match(visibleAnswer, /Android/);
      }
    });
  }
}
