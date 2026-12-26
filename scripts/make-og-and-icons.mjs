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
const toDataUri = (rel, mime) => `data:${mime};base64,${readFileSync(path.join(SRC, rel)).toString('base64')}`;
const splashArcUri = toDataUri('menu-art/splash-arc.webp', 'image/webp');

const EMBLEM_PATHS = `
  <path d="M10 42V22C10 13.5 17 7.5 24 4.5C31 7.5 38 13.5 38 22V42" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M16.5 42V24.5C16.5 18.8 20.3 14.8 24 12.6C27.7 14.8 31.5 18.8 31.5 24.5V42" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>
  <path d="M26.6 21.8A5.2 5.2 0 1 0 29.8 30.2A4.2 4.2 0 1 1 26.6 21.8Z" fill="currentColor"/>
`;

const ARROW_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"/><path d="M9 7h8v8"/></svg>`;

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
    background: #FFFFFF;
    color: #0F172A;
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 64px 80px;
  }
  /* Soft Horizon Dawn emerald arc centered behind the hero */
  .horizon-arc {
    position: absolute;
    top: -150px;
    left: 50%;
    transform: translateX(-50%);
    width: 1180px;
    height: 920px;
    object-fit: cover;
    opacity: 0.78;
    pointer-events: none;
    filter: saturate(1.06);
    -webkit-mask-image: radial-gradient(ellipse 68% 64% at 50% 42%, #000 35%, transparent 82%);
    mask-image: radial-gradient(ellipse 68% 64% at 50% 42%, #000 35%, transparent 82%);
  }
  .center {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 22px;
    padding-top: 24px;
  }
  .brand-row {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 10px 22px 10px 14px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.92);
    border: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.06);
  }
  .emblem {
    width: 32px;
    height: 32px;
    color: #12695A;
    flex-shrink: 0;
  }
  .eyebrow {
    font-size: 18px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: #12695A;
  }
  h1 {
    font-size: 84px;
    line-height: 1.04;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #0F172A;
  }
  .sub {
    font-size: 28px;
    line-height: 1.4;
    color: #334155;
    font-weight: 500;
  }
  .cta-pill {
    margin-top: 10px;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 16px 32px;
    border-radius: 999px;
    background: #0F172A;
    color: #FFFFFF;
    font-size: 20px;
    font-weight: 600;
    box-shadow: 0 14px 32px rgba(15, 23, 42, 0.18);
  }
  .cta-pill svg {
    width: 20px;
    height: 20px;
  }
</style>
</head>
<body>
  <img class="horizon-arc" src="${splashArcUri}" alt="">
  <div class="center">
    <div class="brand-row">
      <svg class="emblem" viewBox="0 0 48 48" fill="none">${EMBLEM_PATHS}</svg>
      <span class="eyebrow">MUSA · PolyU Muslim Association</span>
    </div>
    <h1>Muslim Student Guide</h1>
    <p class="sub">Your campus companion at PolyU</p>
    <div class="cta-pill">Explore the guide ${ARROW_SVG}</div>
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
  await page.screenshot({ path: path.join(SRC, 'og-image.jpg'), type: 'jpeg', quality: 88 });
  console.log('Wrote src/og-image.jpg');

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
