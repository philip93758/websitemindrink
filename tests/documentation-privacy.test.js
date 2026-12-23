import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');
const LOCAL_ONLY = [
  'AGENTS.md',
  'docs/AI_CONTEXT.md',
  'docs/ANALYTICS.md',
  'docs/SEO_ACTION_LOG.md',
  'docs/Ai/README.md',
  'blog how to count translation.xlsx - Sheet1.csv',
  'tools/history-article-preview.mjs',
  'tools/history-china-preview.mjs',
  'tools/history-draft-preview.mjs',
  'tools/history-japan-preview.mjs',
  'tools/history-preview-server.mjs',
  'tools/history-rome-preview.mjs',
  'tests/history-china-preview.test.js',
  'tests/history-japan-preview.test.js',
  'tests/history-rome-preview.test.js',
];

function trackedFiles() {
  return execFileSync('git', ['ls-files', '--cached', '-z'], {cwd:ROOT, encoding:'utf8'})
    .split('\0').filter(Boolean);
}

function isIgnored(path) {
  return spawnSync('git', ['check-ignore', '--no-index', '-q', path], {cwd:ROOT}).status === 0;
}

// A bounded regression guard for the known internal log, not a general scanner
// or a claim that arbitrary internal information cannot be published elsewhere.
test('the internal SEO action log is absent from the public repository working tree', () => {
  const tracked = trackedFiles().filter(path => existsSync(resolve(ROOT, path)));
  assert.deepEqual(tracked.filter(path => /(^|\/)SEO_ACTION_LOG\.md$/i.test(path)), []);
  assert.equal(existsSync(resolve(ROOT, 'docs/SEO_ACTION_LOG.md')), false);
});

test('local notes and unpublished preview tooling stay out of the public repository', () => {
  const tracked = new Set(trackedFiles());
  for (const path of LOCAL_ONLY) {
    assert.equal(isIgnored(path), true, `${path} must be ignored`);
    assert.equal(tracked.has(path), false, `${path} must not be tracked`);
  }
});
