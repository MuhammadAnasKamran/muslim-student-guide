// Accessibility test suite: axe-core on splash, home, and every screen,
// splash modal keyboard/focus trap, 320px & 200% zoom overflow checks.

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { directLinkEntry, groupScreenId, hasGroupPages } from '../src/guide.js';

function loadScreens() {
  const doc = JSON.parse(readFileSync(new URL('../content.json', import.meta.url), 'utf8'));
  const sections = doc.sections.filter((s) => s.published);
  const screens = [];
  for (const section of sections) {
    screens.push(section.id);
    if (hasGroupPages(section)) {
      for (const sub of section.subsections) {
        if (!directLinkEntry(sub)) screens.push(groupScreenId(section, sub));
      }
    }
  }
  return screens;
}

async function assertNoSeriousViolations(page, label) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  if (severe.length) {
    const summary = severe
      .map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
      .join('\n');
    expect(severe, `axe violations on ${label}:\n${summary}`).toEqual([]);
  }
}

test('axe-core: splash, home, and every screen have zero serious or critical violations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // 1. Splash dialog
  await page.goto('/');
  await expect(page.locator('#splash')).toBeVisible();
  await assertNoSeriousViolations(page, 'splash');

  // 2. Home menu
  await page.locator('#splash-start').click();
  await expect(page.locator('#splash')).toBeHidden({ timeout: 3000 });
  await expect(page.locator('.menu-link').first()).toBeVisible();
  await assertNoSeriousViolations(page, 'home');

  // 3. Every section and subpage screen
  for (const id of loadScreens()) {
    await page.goto(`/#/${id}`);
    const view = page.locator(`[data-screen="${id}"]`);
    await expect(view).toBeVisible();
    if (id === 'muslim-friendly-washrooms') {
      await expect(view.locator('.w3d-shell')).toBeVisible();
    }
    await assertNoSeriousViolations(page, id);
  }
});

test('splash dialog manages focus, traps Tab, closes on Escape, and focuses main heading', async ({ page }) => {
  await page.goto('/');
  const splash = page.locator('#splash');
  const startBtn = page.locator('#splash-start');
  await expect(splash).toBeVisible();

  // Focus starts inside splash container (no focus ring on button for touch users)
  await expect(splash).toBeFocused();

  // Tab moves to and stays trapped on the CTA button inside splash
  await page.keyboard.press('Tab');
  await expect(startBtn).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(startBtn).toBeFocused();

  // Escape closes splash and moves focus to main heading
  await page.keyboard.press('Escape');
  await expect(splash).toBeHidden({ timeout: 3000 });
  await expect(page.locator('#screen-title')).toBeFocused();
});

test('layout has no horizontal overflow at 320px width and 200% text zoom', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const route of ['/', ...loadScreens().map((id) => `/#/${id}`)]) {
    await page.goto(route);
    if (route === '/') {
      const startBtn = page.locator('#splash-start');
      if (await startBtn.isVisible()) {
        await startBtn.click();
        await expect(page.locator('#splash')).toBeHidden({ timeout: 3000 });
      }
    }
    const overflow320 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow320, `${route} at 320px should not overflow horizontally`).toBeLessThanOrEqual(2);

    // 200% text zoom via root font-size doubling (standard rem scaling check)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const overflowZoom = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflowZoom, `${route} at 320px + 200% text zoom should not overflow horizontally`).toBeLessThanOrEqual(2);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  }
});
