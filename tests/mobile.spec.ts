import { expect, test } from '@playwright/test';
import { BlocksOracle } from './helpers/blocks-oracle';
import { anchorPointFor, expectHud, trackPageErrors, waitForBlocksReady } from './helpers/ui';

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

test.describe('Blocks on a phone', () => {
  test('tap a piece, then tap a square to place it', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await BlocksOracle.load();
    oracle.reset(12345);
    await page.goto('/#/play/blocks?seed=12345');
    await waitForBlocksReady(page);

    // Compact HUD and tray fit the viewport without sideways scrolling.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.locator('.score-card__value')).toBeVisible();
    await expect(page.locator('.rack__tray')).toBeVisible();

    const move = oracle.chooseBestMove()!;
    await page.locator('.tray-slot').nth(move.slot).tap();
    await expect(page.locator('.tray-slot').nth(move.slot)).toHaveClass(/is-active/);

    const point = await anchorPointFor(page, move);
    await page.touchscreen.tap(point.x, point.y);

    const outcome = oracle.play(move);
    expect(outcome.ok).toBe(true);
    await expectHud(page, oracle);
    await expect(page.locator('.score-card__value')).toHaveText(String(outcome.score));
    await expect(page.locator('.mini-stats dd').first()).toHaveText('1');
    await expect(page.locator('.tray-slot.is-active')).toHaveCount(0);

    // The help dialog fits and scrolls inside the small screen.
    await page.locator('.header-link').tap();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);
    await dialog.getByRole('button', { name: 'Got it' }).tap();
    await expect(dialog).toHaveCount(0);

    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });
});
