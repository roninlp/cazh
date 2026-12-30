import { expect, test, type Page } from '@playwright/test';
import { PHYSICS_PARAMS } from '../src/games/fruit-merge/physicsParams';
import { trackPageErrors } from './helpers/ui';

async function waitForFruitReady(page: Page): Promise<void> {
  await expect(page.locator('.merge-canvas')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.merge-overlay')).toHaveCount(0, { timeout: 25_000 });
  await expect(page.locator('.merge-next__copy strong')).not.toHaveText('');
}

async function canvasPoint(page: Page, fractionX = 0.5, fractionY = 0.55): Promise<{ x: number; y: number }> {
  const box = await page.locator('.merge-canvas').boundingBox();
  if (!box) throw new Error('Fruit Merge canvas is not visible.');
  return { x: box.x + box.width * fractionX, y: box.y + box.height * fractionY };
}

test.describe('Fruit Merge — cazh shelf + Blood physics', () => {
  test('appears on the shelf and opens into a ready jar', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/');

    const card = page.locator('.more-card', { hasText: 'Fruit Merge' });
    await expect(card).toBeVisible();
    await expect(card.locator('.more-card__link')).toHaveText(/Play Fruit Merge/i);
    await expect(card.locator('.fm-art')).toBeVisible();

    await card.locator('.more-card__link').click();
    await expect(page).toHaveURL(/#\/play\/fruit-merge/);
    await waitForFruitReady(page);
    await expect(page.locator('.game-header__game')).toHaveText('Fruit Merge');
    await expect(page.locator('.merge-score-card__value')).toHaveText('0');
    await expect(page.locator('.merge-ladder__item')).toHaveCount(8);
    await expect(page.locator('.merge-canvas')).toHaveAttribute('tabindex', '0');

    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('drops two cherries, merges them into a strawberry, scores +10 and remembers the best', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/#/play/fruit-merge?seed=2');
    await waitForFruitReady(page);

    // Seed 2 opens with three cherries in a row: current = next = Cherry.
    await expect(page.locator('.merge-next__copy strong')).toHaveText('Cherry');
    await expect(page.locator('.best-fruit-card__copy strong')).toHaveText('Not yet');
    await expect(page.locator('.merge-mini-stats dd').nth(2)).toHaveText('—');

    const point = await canvasPoint(page);
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('1');
    await expect(page.locator('.merge-next__copy strong')).toHaveText('Cherry');

    // Wait out the 0.4 s drop cooldown, then drop the second cherry at the same x.
    await page.waitForTimeout(520);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('2');

    await expect(page.locator('.merge-score-card__value')).toHaveText('10', { timeout: 5_000 });
    await expect(page.locator('.merge-mini-stats dd').nth(1)).toHaveText('1');
    await expect(page.locator('.best-fruit-card__copy strong')).toHaveText('Strawberry');
    await expect(page.locator('.merge-mini-stats dd').nth(2)).toHaveText('2/8');
    await expect(page.locator('.merge-score-card__foot strong')).toHaveText('10');
    // After the first two drops, slot 3 is still a Cherry (current) and the next fruit is a Grape.
    await expect(page.locator('.merge-next__copy strong')).toHaveText('Grape');
    await expect(page.locator('.merge-ladder__item').nth(1)).toHaveClass(/is-best/);
    expect(await page.evaluate(() => window.localStorage.getItem('cazh:fruit-merge:best'))).toBe('10');

    // The shelf card reflects the saved best when returning to the arcade.
    await page.locator('.brand').click();
    const card = page.locator('.more-card', { hasText: 'Fruit Merge' });
    await expect(card.locator('.more-card__best')).toContainText('Best 10');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('keyboard aiming and dropping works, and the help dialog traps/restores focus', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/#/play/fruit-merge?seed=2');
    await waitForFruitReady(page);

    const trigger = page.locator('.header-link');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: /Drop\. Match\. Merge\./i })).toBeVisible();
    await expect(dialog).toContainText('Aim & drop');
    await expect(dialog).toContainText('two Watermelons pop for a 1,000 point bonus');
    await expect(dialog.getByRole('button', { name: 'Got it' })).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    // Keyboard play once the canvas has focus: arrows move the aim, Space drops.
    await page.locator('.merge-canvas').focus();
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('1');
    await page.waitForTimeout(540);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('2');
    // Same x is not guaranteed after moving, so assert only that a second fruit dropped cleanly.
    await expect(page.locator('.merge-canvas')).toBeVisible();
    await expect(page.locator('.merge-score-card__value')).not.toHaveText('');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('physics dev panel (?dev=1) tunes gravity live and restores defaults', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/#/play/fruit-merge?seed=2&dev=1');
    await waitForFruitReady(page);

    const panel = page.getByRole('complementary', { name: 'Physics dev tool' });
    await expect(panel).toBeVisible();
    const gravityDefault =
      PHYSICS_PARAMS.find((param) => param.key === 'gravity')?.defaultValue ?? 990;
    const gravity = panel.getByRole('slider', { name: 'Gravity' });
    await expect(gravity).toHaveValue(String(gravityDefault));
    await expect(panel).toContainText('All defaults');

    // Arrow/Home keys drive the focused slider instead of the jar aim.
    await gravity.focus();
    await page.keyboard.press('Home');
    await expect(gravity).toHaveValue('0');
    await expect(panel).toContainText('0 u/s²');
    await expect(panel).toContainText('1 changed from default');

    // Auto-drop fills the jar while the panel is open.
    await panel.getByRole('button', { name: 'Auto-drop' }).click();
    await expect(panel.getByRole('button', { name: 'Stop auto-drop' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.merge-mini-stats dd').nth(0)).not.toHaveText('0');
    await panel.getByRole('button', { name: 'Stop auto-drop' }).click();

    await panel.getByRole('button', { name: 'Defaults' }).click();
    await expect(gravity).toHaveValue(String(gravityDefault));
    await expect(panel).toContainText('All defaults');

    await panel.getByRole('button', { name: 'Close physics panel' }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole('button', { name: 'Physics' }).click();
    await expect(panel).toBeVisible();

    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('new game asks first, then empties the jar while keeping the best score', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/#/play/fruit-merge?seed=2');
    await waitForFruitReady(page);

    const point = await canvasPoint(page);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('1');
    await page.waitForTimeout(540);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator('.merge-score-card__value')).toHaveText('10', { timeout: 5_000 });

    const newGame = page.locator('.game-header__right button[aria-label="New game"]');
    await newGame.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Start over?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep playing' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.merge-score-card__value')).toHaveText('10');

    await newGame.click();
    await page.getByRole('dialog').getByRole('button', { name: 'New game' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.merge-score-card__value')).toHaveText('0');
    await expect(page.locator('.merge-score-card__foot strong')).toHaveText('10');
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('0');
    await expect(page.locator('.merge-mini-stats dd').nth(1)).toHaveText('0');
    await expect(page.locator('.best-fruit-card__copy strong')).toHaveText('Not yet');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });
});

test.describe('Fruit Merge on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('tap to drop and merge, with no sideways overflow', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/#/play/fruit-merge?seed=2');
    await waitForFruitReady(page);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.locator('.merge-topbar__label')).toBeVisible();
    await expect(page.locator('.merge-hint')).toBeHidden();

    const point = await canvasPoint(page);
    await page.touchscreen.tap(point.x, point.y);
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('1');
    await page.waitForTimeout(540);
    await page.touchscreen.tap(point.x, point.y);
    await expect(page.locator('.merge-mini-stats dd').nth(0)).toHaveText('2');
    await expect(page.locator('.merge-score-card__value')).toHaveText('10', { timeout: 5_000 });
    await expect(page.locator('.best-fruit-card__copy strong')).toHaveText('Strawberry');
    const bestFruitText = await page.locator('.best-fruit-card__copy strong').boundingBox();
    expect(bestFruitText).not.toBeNull();
    expect(bestFruitText!.x + bestFruitText!.width).toBeLessThanOrEqual(390);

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
