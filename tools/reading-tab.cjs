const assert = require('node:assert/strict');

async function checkReadingTab(page, link, expected, activate, verify) {
  const snapshot = () => page.evaluate(() => [
    location.href,
    ...Array.from(document.querySelectorAll('.drink-editor input, .drink-editor select'), e => e.value),
    document.querySelector('#total-rows').innerHTML,
    document.querySelector('#total-grams').textContent,
  ]);
  const before = await snapshot();
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.match(await link.getAttribute('rel'), /\bnoopener\b/);
  assert.ok(await link.locator('.guide-tab-note').isVisible());
  const [tab] = await Promise.all([page.waitForEvent('popup'), activate()]);
  try {
    await tab.waitForURL(expected);
    assert.equal(tab.url(), expected);
    assert.ok(await tab.evaluate(() => window.opener === null));
    const hash = new URL(expected).hash;
    if (hash) {
      await tab.waitForFunction(id => {
        const a = document.querySelector(id);
        const box = a?.getBoundingClientRect();
        return a === document.activeElement && box.top >= document.querySelector('header').getBoundingClientRect().bottom
          && box.bottom <= innerHeight;
      }, hash, { timeout: 5000 });
    }
    if (verify) await verify(tab);
  } finally {
    await tab.close();
    await page.bringToFront();
  }
  assert.deepEqual(await snapshot(), before);
}
module.exports = { checkReadingTab };
