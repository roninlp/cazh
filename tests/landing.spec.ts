import { expect, test } from '@playwright/test';
import { trackPageErrors, waitForBlocksReady } from './helpers/ui';

test.describe('cazh arcade shelf', () => {
  test('presents Blocks and links into a playable game', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /A little game goes a long way/i })).toBeVisible();
    await expect(page.locator('.game-card__title')).toHaveText('Blocks');
    await expect(page.locator('.shelf__aside')).toContainText('Something new, soon.');

    const playCta = page.locator('.hero__actions a', { hasText: 'Play Blocks' });
    await expect(playCta).toHaveAttribute('href', '#/play/blocks');
    await playCta.click();

    await expect(page).toHaveURL(/#\/play\/blocks/);
    await waitForBlocksReady(page);
    await expect(page.locator('.game-header__game')).toHaveText('Blocks');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('remembers and shows your Blocks best score', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('cazh:blocks:best', '1234');
    });
    await page.goto('/');

    await expect(page.locator('.best-pill')).toContainText('Your best');
    await expect(page.locator('.best-pill strong')).toHaveText('1,234');

    await page.locator('.game-card').getByRole('link', { name: /Play now/i }).click();
    await waitForBlocksReady(page);
    await expect(page.locator('.score-card__foot strong')).toHaveText('1,234');
  });

  test('shows a friendly not-found page for an unknown game', async ({ page }) => {
    await page.goto('/#/play/not-a-game');
    await expect(page.getByRole('heading', { name: /isn’t on the shelf/i })).toBeVisible();
    await page.getByRole('button', { name: /Back to the arcade/i }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.game-card__title')).toHaveText('Blocks');
  });

  test('mobile landing has no horizontal overflow and reachable CTAs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await expect(page.locator('.site-header__cta')).toBeVisible();
    await expect(page.getByRole('heading', { name: /A little game goes a long way/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.locator('.game-card__title')).toHaveText('Blocks');
  });
});
