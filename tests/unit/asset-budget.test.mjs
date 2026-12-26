// Asset budget guardrails: keep images small and total JS lean, and ensure
// every JS/CSS file in src/ is content-hashed by scripts/assemble.mjs.

import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HASHED } from '../../scripts/assemble.mjs';

const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const MAX_IMAGE_BYTES = 300 * 1024; // 300 KB per image
const MAX_TOTAL_JS_BYTES = 220 * 1024; // 220 KB total JS across src/

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

test('asset budget: no single image in src/ exceeds 300 KB', () => {
  const images = walk(SRC_DIR).filter((f) => /\.(png|jpe?g|webp|avif|gif|ico|svg)$/i.test(f));
  assert.ok(images.length > 0, 'expected images in src/');
  for (const file of images) {
    const size = statSync(file).size;
    const rel = path.relative(SRC_DIR, file);
    assert.ok(size <= MAX_IMAGE_BYTES, `${rel} is ${(size / 1024).toFixed(1)} KB (limit: 300 KB)`);
  }
});

test('asset budget: total JS in src/ stays within 220 KB', () => {
  const jsFiles = walk(SRC_DIR).filter((f) => f.endsWith('.js'));
  const total = jsFiles.reduce((sum, f) => sum + statSync(f).size, 0);
  assert.ok(
    total <= MAX_TOTAL_JS_BYTES,
    `total JS in src/ is ${(total / 1024).toFixed(1)} KB (limit: ${MAX_TOTAL_JS_BYTES / 1024} KB)`,
  );
});

test('assemble HASHED list covers every JS and CSS file in src/', () => {
  const assets = readdirSync(SRC_DIR).filter((f) => /\.(js|css)$/.test(f));
  for (const file of assets) {
    assert.ok(HASHED.includes(file), `${file} is missing from scripts/assemble.mjs HASHED`);
  }
});
