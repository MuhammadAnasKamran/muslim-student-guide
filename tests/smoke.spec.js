// Smoke tests against the real content.json. Run with `npm test`, which builds first.

import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { directLinkEntry, groupScreenId, hasGroupPages } from '../src/guide.js';

function load() {
  const doc = JSON.parse(readFileSync(new URL('../content.json', import.meta.url), 'utf8'));
  const screen = (id, title, blockLists) => {
    const blocks = blockLists.flat();
    return { id, title, entries: blocks.filter((b) => b.type === 'entry') };
  };
  const sections = doc.sections.filter((s) => s.published);
  const screens = sections.flatMap((section) => {
    if (!hasGroupPages(section)) {
      return [screen(section.id, section.title, [section.blocks, ...section.subsections.map((sub) => sub.blocks)])];
    }
    const direct = section.subsections.filter((sub) => directLinkEntry(sub));
    return [
      { ...screen(section.id, section.title, [section.blocks, ...direct.map((sub) => sub.blocks)]), direct: direct.map((sub) => directLinkEntry(sub)) },
      ...section.subsections
        .filter((sub) => !directLinkEntry(sub))
        .map((sub) => ({ ...screen(groupScreenId(section, sub), sub.title, [sub.blocks]), parent: section.id })),
    ];
  });
  const entries = screens.flatMap((s) => s.entries);
  const links = new Set(entries.flatMap((e) => e.fields.filter((f) => f.key === 'link' || f.key === 'website').map((f) => f.value)));
  return { doc, sections, screens, entries, links };
}

const screenView = (page, id) => page.locator(`[data-screen="${id}"]`);

async function openHome(page) {
  await page.goto('/');
  const startBtn = page.locator('#splash-start');
  if (await startBtn.isVisible()) {
    await startBtn.click();
    await expect(page.locator('#splash')).toBeHidden({ timeout: 3000 });
  }
  await expect(page.locator('.menu-link').first()).toBeVisible();
}

test('splash dismisses into home menu in content.md order with no errors', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (request) => errors.push(`request failed: ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });

  const { doc, sections } = load();
  await openHome(page);
  await expect(page).toHaveTitle(doc.meta.title);
  await expect(page.locator('.menu-link .menu-title')).toHaveText(sections.map((s) => s.title));
  expect(sections[0].title, 'prayer comes before food').toMatch(/prayer/i);
  expect(errors).toEqual([]);
});

test('every screen renders without console errors or horizontal overflow', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });

  const { screens } = load();
  for (const { id } of screens) {
    await page.goto(`/#/${id}`);
    const view = screenView(page, id);
    await expect(view).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${id} should not scroll sideways`).toBeLessThanOrEqual(2);
  }
  expect(errors).toEqual([]);
});

test('Prayer Facilities shows ticket cards, interactive masjid map, and Athan Plus', async ({ page }) => {
  await page.goto('/#/prayer-facilities');
  const view = screenView(page, 'prayer-facilities');
  await expect(view).toBeVisible();
  await expect(view.locator('.prayer-ticket')).toHaveCount(2);
  await expect(view).toContainText('Z302a');
  await expect(view).toContainText('PQ502a');
  await expect(view).toContainText('Hung Hom Halls');
  await expect(view).toContainText('Homantin Halls');

  const pin = view.locator('.masjid-map-pin').first();
  await expect(pin).toBeVisible();
  await pin.click();
  await expect(view.locator('.masjid-map-popup').first()).toBeVisible();
  await expect(view).toContainText('Athan Plus');
});

test('Muslim-Friendly Washrooms renders Core C & Core E switcher and floor callout', async ({ page }) => {
  await page.goto('/#/muslim-friendly-washrooms');
  const view = screenView(page, 'muslim-friendly-washrooms');
  await expect(view).toBeVisible();
  await expect(view.locator('.w3d-shell')).toBeVisible();
  await expect(view.locator('.w3d-seg-btn')).toHaveCount(2);
});

test('Halal Food subpages render photos, menus, supermarket pins, tips modal, and delivery links', async ({ page }) => {
  // Campus
  await page.goto('/#/halal-food-groceries/campus');
  const campus = screenView(page, 'halal-food-groceries/campus');
  await expect(campus).toBeVisible();
  await expect(campus.locator('.legend-inline')).toBeVisible();
  await expect(campus.locator('.row-campus-food')).toHaveCount(5);

  // Halls
  await page.goto('/#/halal-food-groceries/halls');
  const halls = screenView(page, 'halal-food-groceries/halls');
  await expect(halls).toBeVisible();
  await expect(halls.locator('.row-campus-food')).toHaveCount(2);

  // Supermarkets
  await page.goto('/#/halal-food-groceries/supermarkets');
  const markets = screenView(page, 'halal-food-groceries/supermarkets');
  await expect(markets).toBeVisible();
  await expect(markets.locator('.shop-teardrop-pin')).toHaveCount(6);
  await markets.locator('.shop-teardrop-pin').first().click();
  await expect(markets.locator('.shop-map-popup:not([hidden])')).toHaveCount(1);
  await markets.locator('.tips-toggle-btn').click();
  await expect(markets.locator('.tips-modal-backdrop')).toBeVisible();

  // Grocery Delivery
  await page.goto('/#/halal-food-groceries/grocery-delivery');
  const delivery = screenView(page, 'halal-food-groceries/grocery-delivery');
  await expect(delivery).toBeVisible();
  await expect(delivery).toContainText('Waqas Store');
  await expect(delivery.locator('a[href*="waqasprovisionstore.com"]')).toBeVisible();
});

test('every external link comes from content.json and opens safely with rel=noopener', async ({ page }) => {
  const { links } = load();
  await openHome(page);

  const found = await page.locator('a[href^="https://"]').evaluateAll((anchors) =>
    anchors.map((a) => ({ href: a.getAttribute('href'), rel: a.getAttribute('rel') || '' })),
  );
  expect(found.length).toBeGreaterThan(0);
  for (const item of found) {
    expect(links.has(item.href), `link ${item.href} must come from content.json`).toBe(true);
    expect(item.rel).toContain('noopener');
  }
});

test('drilling into Halal Food and tapping Back returns smoothly to Home', async ({ page }) => {
  await openHome(page);
  await page.locator('a.menu-link[href="#/halal-food-groceries"]').click();
  await expect(screenView(page, 'halal-food-groceries')).toBeVisible();

  await page.locator('#back').click();
  await expect(screenView(page, 'home')).toBeVisible();
});
