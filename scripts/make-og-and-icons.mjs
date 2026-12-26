#!/usr/bin/env node
// Generates src/og-image.png (1200x630) and PNG app/favicon icons from the
// site's own brand colours, Plus Jakarta Sans font, and splash emblem SVG.
//
// Usage: node scripts/make-og-and-icons.mjs

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

const fontBase64 = readFileSync(path.join(SRC, 'fonts/plus-jakarta-sans.woff2')).toString('base64');

const EMBLEM_PATHS = `
  <path d="M10 42V22C10 13.5 17 7.5 24 4.5C31 7.5 38 13.5 38 22V42" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M16.5 42V24.5C16.5 18.8 20.3 14.8 24 12.6C27.7 14.8 31.5 18.8 31.5 24.5V42" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>
  <path d="M26.6 21.8A5.2 5.2 0 1 0 29.8 30.2A4.2 4.2 0 1 1 26.6 21.8Z" fill="currentColor"/>
`;

const ogHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'Plus Jakarta Sans';
    src: url("data:font/woff2;base64,${fontBase64}") format("woff2");
    font-weight: 400 700;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
    background: linear-gradient(135deg, #FFFFFF 0%, #F4F7F6 55%, #E6F4F0 100%);
    color: #0F172A;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 72px 84px;
    position: relative;
    overflow: hidden;
  }
  .accent-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 12px;
    background: #12695A;
  }
  .left {
    max-width: 720px;
    display: flex;
    flex-direction: column;
    gap: 22px;
    z-index: 1;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #12695A;
  }
  h1 {
    font-size: 68px;
    line-height: 1.06;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: #0F172A;
  }
  .sub {
    font-size: 28px;
    line-height: 1.4;
    color: #334155;
    font-weight: 500;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
  }
  .pill {
    background: #FFFFFF;
    border: 2px solid #C7E6DC;
    color: #12695A;
    font-size: 20px;
    font-weight: 600;
    padding: 10px 20px;
    border-radius: 999px;
  }
  .emblem-card {
    width: 280px;
    height: 280px;
    border-radius: 56px;
    background: #12695A;
    color: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 24px 60px rgba(18, 105, 90, 0.22);
    flex-shrink: 0;
  }
  .emblem-card svg {
    width: 176px;
    height: 176px;
  }
</style>
</head>
<body>
  <div class="accent-bar"></div>
  <div class="left">
    <div class="eyebrow">MUSA · PolyU Muslim Association</div>
    <h1>Muslim Student Guide</h1>
    <p class="sub">Your campus companion at PolyU, Hong Kong</p>
    <div class="pills">
      <span class="pill">Prayer Rooms</span>
      <span class="pill">Halal Food</span>
      <span class="pill">Washrooms</span>
      <span class="pill">Supermarkets</span>
    </div>
  </div>
  <div class="emblem-card">
    <svg viewBox="0 0 48 48" fill="none">${EMBLEM_PATHS}</svg>
  </div>
</body>
</html>`;

function iconHtml(size, { maskable = false, radius = 0.24 } = {}) {
  const pad = maskable ? Math.round(size * 0.22) : Math.round(size * 0.14);
  const svgSize = size - pad * 2;
  const br = maskable ? 0 : Math.round(size * radius);
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${size}px; height: ${size}px; background: transparent; overflow: hidden; }
  .box {
    width: ${size}px;
    height: ${size}px;
    background: #12695A;
    border-radius: ${br}px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #FFFFFF;
  }
  svg { width: ${svgSize}px; height: ${svgSize}px; }
</style></head>
<body><div class="box"><svg viewBox="0 0 48 48" fill="none">${EMBLEM_PATHS}</svg></div></body></html>`;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(ogHtml, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(SRC, 'og-image.png'), type: 'png' });
  console.log('Wrote src/og-image.png');

  const icons = [
    { file: 'favicon-32.png', size: 32, opts: { maskable: false, radius: 0.22 } },
    { file: 'apple-touch-icon.png', size: 180, opts: { maskable: true } },
    { file: 'icon-192.png', size: 192, opts: { maskable: false, radius: 0.22 } },
    { file: 'icon-512.png', size: 512, opts: { maskable: false, radius: 0.22 } },
    { file: 'icon-512-maskable.png', size: 512, opts: { maskable: true } },
  ];
  for (const { file, size, opts } of icons) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(iconHtml(size, opts), { waitUntil: 'load' });
    await page.screenshot({ path: path.join(SRC, file), type: 'png', omitBackground: !opts.maskable });
    console.log(`Wrote src/${file}`);
  }
} finally {
  await browser.close();
}
