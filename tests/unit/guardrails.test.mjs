// Mechanical checks for the rules in CLAUDE.md that code review tends to miss.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { ENTRY_KEYS, STATUSES } from '../../scripts/schema.mjs';
import { CHIP_KEYS, FIELD_LABELS, PRAYER_KEYS, SPECIAL_KEYS, STATUS_LABELS, SUMMARY_KEYS } from '../../src/guide.js';

const root = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
// Text files only: src/ also holds the background photograph.
const srcFiles = readdirSync(new URL('src/', root))
  .filter((name) => /\.(html|css|js)$/.test(name))
  .map((name) => [name, read(`src/${name}`)]);

test('rule 3: no runtime dependencies, dev dependencies pinned exactly', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  for (const [name, version] of Object.entries(pkg.devDependencies ?? {})) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${name}@${version} must be an exact version`);
  }
});

const ALLOWED_EXTERNAL_HOSTS = [
  'https://static.cloudflareinsights.com',
  'https://cloudflareinsights.com',
];

test('the page may only load what this site serves (plus Cloudflare Web Analytics)', () => {
  const html = read('src/index.html');
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(policy, 'index.html has no Content-Security-Policy');
  for (const directive of [
    "default-src 'self'",
    "script-src 'self' https://static.cloudflareinsights.com",
    "connect-src 'self' https://cloudflareinsights.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ]) {
    assert.ok(policy.includes(directive), `the policy is missing ${directive}`);
  }
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-(inline|eval)/, 'inline script would defeat the policy');
  let stripped = policy;
  for (const host of ALLOWED_EXTERNAL_HOSTS) stripped = stripped.replaceAll(host, '');
  assert.doesNotMatch(stripped, /https?:/, 'the policy must not allow any other external site');
});

test('rule 4: no CDN or external resources in the site (except Cloudflare Web Analytics)', () => {
  // The SVG namespace is an identifier createElementNS needs, never a request.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  for (const [name, text] of srcFiles) {
    let cleaned = text.split(SVG_NS).join('');
    for (const host of ALLOWED_EXTERNAL_HOSTS) cleaned = cleaned.replaceAll(host, '');
    assert.doesNotMatch(cleaned, /https?:\/\//, `${name} references an external URL`);
  }
});

test('rule 5: no innerHTML or other HTML-string APIs', () => {
  for (const [name, text] of srcFiles) {
    assert.doesNotMatch(text, /\.(innerHTML|outerHTML)\b|insertAdjacentHTML|document\.write/, name);
  }
});

test('rule 7: no browser storage or caches', () => {
  for (const [name, text] of srcFiles) {
    assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|caches\.|serviceWorker/, name);
  }
});

test('every allowed key has a place on screen, so nothing vanishes silently', () => {
  for (const key of ENTRY_KEYS) {
    const placed = SUMMARY_KEYS.includes(key) || CHIP_KEYS.includes(key) || PRAYER_KEYS.includes(key) || SPECIAL_KEYS.includes(key) || FIELD_LABELS[key];
    assert.ok(placed, `key "${key}" has no place in src/guide.js`);
  }
});

test('the site has a distinct word for exactly the four allowed statuses', () => {
  assert.deepEqual(Object.keys(STATUS_LABELS).sort(), [...STATUSES].sort());
  const words = Object.values(STATUS_LABELS).map((s) => s.label);
  assert.equal(new Set(words).size, words.length);
});

test('the page prevents rubber-band overscroll bounce on phones', () => {
  const css = read('src/styles.css');
  const html = css.slice(css.indexOf('html {'), css.indexOf('}', css.indexOf('html {')));
  assert.match(html, /overscroll-behavior:\s*none/);
});
