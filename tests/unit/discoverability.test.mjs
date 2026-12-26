// Link previews, icons, manifest, robots.txt, sitemap.xml, and noscript checks.

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assemble } from '../../scripts/assemble.mjs';
import { REPORT_FORM_URL, SITE_URL } from '../../scripts/site-config.mjs';

test('assembled _site has complete link preview metadata, icons, manifest, robots, sitemap, and noscript summary', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'musa-meta-'));
  try {
    assemble(out);
    const siteUrl = SITE_URL.replace(/\/+$/, '');
    const html = readFileSync(path.join(out, 'index.html'), 'utf8');

    assert.doesNotMatch(html, /\{\{SITE_URL\}\}/, 'SITE_URL placeholder must be substituted');
    assert.match(html, /<meta name="description" content="[^"]{80,200}">/);
    assert.ok(html.includes(`<link rel="canonical" href="${siteUrl}/">`));

    for (const tag of [
      '<meta property="og:type" content="website">',
      '<meta property="og:title" content="',
      '<meta property="og:description" content="',
      `<meta property="og:url" content="${siteUrl}/">`,
      `<meta property="og:image" content="${siteUrl}/og-image.jpg`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="',
      '<meta property="og:site_name" content="Muslim Student Guide">',
      '<meta property="og:locale" content="en_HK">',
      '<meta name="twitter:card" content="summary_large_image">',
      '<link rel="icon" href="favicon.svg" type="image/svg+xml">',
      '<link rel="icon" href="favicon-32.png" type="image/png" sizes="32x32">',
      '<link rel="apple-touch-icon" href="apple-touch-icon.png" sizes="180x180">',
      '<link rel="manifest" href="manifest.webmanifest">',
    ]) {
      assert.ok(html.includes(tag), `index.html is missing: ${tag}`);
    }

    assert.doesNotMatch(html, /href="data:,"/, 'empty data:, favicon must be replaced');

    // Noscript summary covers all 3 main areas
    const noscript = html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? '';
    assert.match(noscript, /Prayer Facilities/);
    assert.match(noscript, /Washrooms/);
    assert.match(noscript, /Halal Food/);

    // Footer build date and report-outdated-info link
    assert.doesNotMatch(html, /\{\{BUILD_DATE\}\}/, 'BUILD_DATE placeholder must be substituted');
    assert.doesNotMatch(html, /\{\{REPORT_FORM_URL\}\}/, 'REPORT_FORM_URL placeholder must be substituted');
    assert.match(html, /Last updated: <time id="build-date">\d{4}-\d{2}-\d{2}<\/time>/);
    assert.ok(html.includes(`href="${REPORT_FORM_URL}"`));
    assert.ok(html.includes('Report outdated info'));
    assert.ok(html.includes('https://static.cloudflareinsights.com/beacon.min.js'), 'Cloudflare Web Analytics beacon must be injected into _site/index.html');

    // Required static files exist and og-image is under 300 KB
    for (const file of [
      'og-image.jpg',
      'favicon.svg',
      'favicon-32.png',
      'apple-touch-icon.png',
      'icon-192.png',
      'icon-512.png',
      'icon-512-maskable.png',
      'manifest.webmanifest',
      'robots.txt',
      'sitemap.xml',
    ]) {
      assert.ok(existsSync(path.join(out, file)), `${file} missing from _site`);
    }
    assert.ok(statSync(path.join(out, 'og-image.jpg')).size < 300 * 1024, 'og-image.jpg must be under 300 KB');

    // Manifest validity
    const manifest = JSON.parse(readFileSync(path.join(out, 'manifest.webmanifest'), 'utf8'));
    assert.equal(manifest.start_url, '.');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));

    // robots.txt and sitemap.xml
    const robots = readFileSync(path.join(out, 'robots.txt'), 'utf8');
    assert.match(robots, /Allow:\s*\//);
    assert.ok(robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`));

    const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes(`<loc>${siteUrl}/</loc>`));
    assert.match(sitemap, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
