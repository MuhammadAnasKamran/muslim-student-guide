// Cloudflare Workers Static Assets readiness checks.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assemble } from '../../scripts/assemble.mjs';

const root = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

function parseJsonc(text) {
  const stripped = text.replace(/^\s*\/\/.*$/gm, '');
  return JSON.parse(stripped);
}

test('wrangler.jsonc points to _site with 404-page handling', () => {
  const config = parseJsonc(read('wrangler.jsonc'));
  assert.equal(config.name, 'muslim-student-guide');
  assert.match(config.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(config.assets?.directory, './_site');
  assert.equal(config.assets?.not_found_handling, '404-page');
});

test('assemble copies _headers into _site untouched', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'musa-cf-'));
  try {
    assemble(out);
    const srcHeaders = read('src/_headers');
    const outHeaders = readFileSync(path.join(out, '_headers'), 'utf8');
    assert.equal(outHeaders, srcHeaders);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('every CSP directive in index.html meta tag also appears in _headers', () => {
  const html = read('src/index.html');
  const metaPolicy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(metaPolicy, 'index.html must define a CSP meta tag');

  const headers = read('src/_headers');
  const headerPolicy = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1]?.trim();
  assert.ok(headerPolicy, 'src/_headers must define a Content-Security-Policy header');

  const headerDirectives = new Set(headerPolicy.split(';').map((d) => d.trim()).filter(Boolean));
  for (const directive of metaPolicy.split(';').map((d) => d.trim()).filter(Boolean)) {
    assert.ok(headerDirectives.has(directive), `src/_headers CSP is missing directive: ${directive}`);
  }
  assert.ok(headerDirectives.has("frame-ancestors 'none'"), "src/_headers CSP must include frame-ancestors 'none'");
});
