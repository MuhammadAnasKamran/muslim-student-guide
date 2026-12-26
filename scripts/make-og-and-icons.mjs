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
const prayerArtUri = toDataUri('menu-art/prayer.webp', 'image/webp');
const washroomsArtUri = toDataUri('menu-art/washrooms.webp', 'image/webp');
const foodArtUri = toDataUri('menu-art/food.webp', 'image/webp');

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
    justify-content: space-between;
    padding: 58px 72px;
  }
  /* Soft Horizon Dawn emerald arc inspired by the splash screen */
  .horizon-arc {
    position: absolute;
    top: -175px;
    left: -120px;
    width: 960px;
    height: 768px;
    object-fit: cover;
    opacity: 0.72;
    pointer-events: none;
    filter: saturate(1.05);
    -webkit-mask-image: radial-gradient(ellipse 72% 68% at 45% 42%, #000 35%, transparent 82%);
    mask-image: radial-gradient(ellipse 72% 68% at 45% 42%, #000 35%, transparent 82%);
  }
  .left {
    position: relative;
    z-index: 2;
    max-width: 560px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
    padding-top: 44px;
  }
  .brand-row {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 8px 16px 8px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.86);
    border: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
  }
  .emblem {
    width: 30px;
    height: 30px;
    color: #12695A;
    flex-shrink: 0;
  }
  .eyebrow {
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: #12695A;
  }
  h1 {
    font-size: 64px;
    line-height: 1.05;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #0F172A;
  }
  .sub {
    font-size: 22px;
    line-height: 1.4;
    color: #334155;
    font-weight: 500;
    max-width: 540px;
  }
  .cta-pill {
    margin-top: 8px;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 13px 24px;
    border-radius: 999px;
    background: #0F172A;
    color: #FFFFFF;
    font-size: 18px;
    font-weight: 600;
    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.16);
  }
  .cta-pill svg {
    width: 18px;
    height: 18px;
  }
  /* Right column: real home-menu style cards using the site's 3D illustrations */
  .cards {
    position: relative;
    z-index: 2;
    width: 472px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 156px;
    padding: 20px 26px;
    border-radius: 28px;
    background: #F4F7F6;
    border: 1px solid rgba(15, 23, 42, 0.07);
    box-shadow: 0 14px 34px rgba(15, 23, 42, 0.08), 0 2px 6px rgba(15, 23, 42, 0.04);
    overflow: hidden;
    position: relative;
  }
  .card-blue {
    background: linear-gradient(135deg, #EFF7FB 0%, #E0F2FE 100%);
    border-color: rgba(3, 105, 161, 0.12);
    transform: translateX(-18px);
  }
  .card-food {
    background: linear-gradient(135deg, #F6FAF8 0%, #E6F4F0 100%);
    border-color: rgba(18, 105, 90, 0.12);
  }
  .card-text {
    display: flex;
    flex-direction: column;
    gap: 10px;
    z-index: 2;
  }
  .card-title {
    font-size: 25px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #0F172A;
    line-height: 1.15;
  }
  .card-explore {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
    color: #475569;
  }
  .card-circle {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: #0F172A;
    color: #FFFFFF;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .card-circle svg {
    width: 14px;
    height: 14px;
  }
  .card-art {
    width: 132px;
    height: 132px;
    object-fit: contain;
    flex-shrink: 0;
    filter: drop-shadow(0 10px 18px rgba(15, 23, 42, 0.14));
  }
</style>
</head>
<body>
  <img class="horizon-arc" src="${splashArcUri}" alt="">
  <div class="left">
    <div class="brand-row">
      <svg class="emblem" viewBox="0 0 48 48" fill="none">${EMBLEM_PATHS}</svg>
      <span class="eyebrow">MUSA · PolyU Muslim Association</span>
    </div>
    <h1>Muslim Student Guide</h1>
    <p class="sub">Your campus companion at PolyU, Hong&nbsp;Kong</p>
    <div class="cta-pill">Explore the guide ${ARROW_SVG}</div>
  </div>
  <div class="cards">
    <div class="card">
      <div class="card-text">
        <div class="card-title">Prayer Facilities</div>
        <div class="card-explore">Explore <span class="card-circle">${ARROW_SVG}</span></div>
      </div>
      <img class="card-art" src="${prayerArtUri}" alt="">
    </div>
    <div class="card card-blue">
      <div class="card-text">
        <div class="card-title">Washrooms</div>
        <div class="card-explore">Explore <span class="card-circle">${ARROW_SVG}</span></div>
      </div>
      <img class="card-art" src="${washroomsArtUri}" alt="">
    </div>
    <div class="card card-food">
      <div class="card-text">
        <div class="card-title">Halal Food</div>
        <div class="card-explore">Explore <span class="card-circle">${ARROW_SVG}</span></div>
      </div>
      <img class="card-art" src="${foodArtUri}" alt="">
    </div>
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
