import { expect, test } from '@playwright/test';
import { BlocksOracle, type OracleMove, type OracleOutcome } from './helpers/blocks-oracle';
import {
  anchorPointFor,
  expectHud,
  formatNumber,
  playMoveWithDrag,
  trackPageErrors,
  waitForBlocksReady,
} from './helpers/ui';

async function openSeed(page: import('@playwright/test').Page, seed: number): Promise<BlocksOracle> {
  const oracle = await BlocksOracle.load();
  oracle.reset(seed);
  await page.goto(`/#/play/blocks?seed=${seed}`);
  await waitForBlocksReady(page);
  return oracle;
}

function expectedPreview(
  oracle: BlocksOracle,
  move: OracleMove,
): { units: number; rowsMask: number; colsMask: number; boxesMask: number } {
  const empty = { units: 0, rowsMask: 0, colsMask: 0, boxesMask: 0 };
  const piece = oracle.rack()[move.slot];
  if (!piece) return empty;
  const board = oracle.board();
  for (const [dx, dy] of piece.cells) {
    const row = move.row + dy;
    const col = move.col + dx;
    if (row < 0 || row >= 9 || col < 0 || col >= 9 || board[row * 9 + col] !== 0) return empty;
    board[row * 9 + col] = 1;
  }
  let units = 0;
  let rowsMask = 0;
  let colsMask = 0;
  let boxesMask = 0;
  for (let r = 0; r < 9; r += 1) {
    if (board.slice(r * 9, r * 9 + 9).every(Boolean)) {
      rowsMask |= 1 << r;
      units += 1;
    }
  }
  for (let c = 0; c < 9; c += 1) {
    let full = true;
    for (let r = 0; r < 9; r += 1) {
      if (!board[r * 9 + c]) {
        full = false;
        break;
      }
    }
    if (full) {
      colsMask |= 1 << c;
      units += 1;
    }
  }
  for (let br = 0; br < 3; br += 1) {
    for (let bc = 0; bc < 3; bc += 1) {
      let full = true;
      for (let dr = 0; dr < 3 && full; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
          if (!board[(br * 3 + dr) * 9 + bc * 3 + dc]) {
            full = false;
            break;
          }
        }
      }
      if (full) {
        boxesMask |= 1 << (br * 3 + bc);
        units += 1;
      }
    }
  }
  return { units, rowsMask, colsMask, boxesMask };
}

async function playMove(page: import('@playwright/test').Page, oracle: BlocksOracle, move: OracleMove): Promise<OracleOutcome> {
  const expected = expectedPreview(oracle, move);
  await page.locator('.tray-slot').nth(move.slot).click();
  const point = await anchorPointFor(page, move);
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(80);

  const stage = page.locator('.board-stage');
  if (expected.units > 0) {
    await expect(stage).toHaveAttribute('data-match-preview', String(expected.units));
    await expect(stage).toHaveAttribute('data-match-rows', String(expected.rowsMask));
    await expect(stage).toHaveAttribute('data-match-cols', String(expected.colsMask));
    await expect(stage).toHaveAttribute('data-match-boxes', String(expected.boxesMask));
  } else {
    expect(await stage.getAttribute('data-match-preview')).toBeNull();
  }

  await page.mouse.click(point.x, point.y);
  const outcome = oracle.play(move);
  expect(outcome.ok, `oracle expected (${move.slot}, ${move.row}, ${move.col}) to be legal`).toBe(true);
  return outcome;
}

test.describe('Blocks — Blood/WASM gameplay', () => {
  test('places pieces, cycles the rack, clears a line and pays 194 for it', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 1);

    await expect(page.locator('.score-card__value')).toHaveText('0');
    await expect(page.locator('.tray-slot.has-piece')).toHaveCount(3);

    // Seed 1's greedy line: three setup placements fill row 1, then a wide piece clears it.
    let last: OracleOutcome | null = null;
    for (let i = 0; i < 4; i += 1) {
      const move = oracle.chooseBestMove();
      expect(move).not.toBeNull();
      if (i === 3) await expect(page.locator('.tray-slot.has-piece')).toHaveCount(3);
      last = await playMove(page, oracle, move!);
      await expectHud(page, oracle);
      if (i < 3) await expect(page.locator('.tray-slot.has-piece')).toHaveCount(i === 2 ? 3 : 2 - i);
    }

    expect(last).not.toBeNull();
    expect(last!.units).toBe(1);
    expect(last!.cleared).toBe(9);
    expect(last!.gain).toBe(194);
    expect(last!.score).toBe(205);
    expect(last!.streak).toBe(1);
    expect(oracle.moves()).toBe(4);
    expect(oracle.totalUnits()).toBe(1);

    // HUD after the shatter
    await expect(page.locator('.score-card__value')).toHaveText('205');
    await expect(page.locator('.score-pop__gain')).toHaveText('+194');
    await expect(page.locator('.streak-card__value')).toHaveText('×1');
    await expect(page.locator('.streak-card.is-hot')).toHaveCount(0);
    await expect(page.locator('.tray-slot.has-piece')).toHaveCount(2);
    await expect(page.locator('.tray-slot.is-empty')).toHaveCount(1);

    // A single line clear is not a combo.
    await expect(page.locator('.pop-tag--combo')).toHaveCount(0);
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('back-to-back clears build a streak and pay the streak bonus', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 40);

    let streakMove: OracleOutcome | null = null;
    for (let i = 0; i < 5; i += 1) {
      const move = oracle.chooseBestMove();
      expect(move, `greedy move ${i + 1}`).not.toBeNull();
      const outcome = await playMove(page, oracle, move!);
      await expectHud(page, oracle);
      if (i === 3) {
        // First clear of the run.
        expect(outcome.units).toBe(1);
        expect(outcome.streak).toBe(1);
        await expect(page.locator('.streak-card__value')).toHaveText('×1');
      }
      if (i === 4) streakMove = outcome;
    }

    expect(streakMove).not.toBeNull();
    expect(streakMove!.units).toBe(1);
    expect(streakMove!.streak).toBe(2);
    expect(streakMove!.bestStreak).toBe(2);
    // 293 = 3 placement + 90 cells + 100 line + 100 streak (2nd consecutive clear)
    expect(streakMove!.gain).toBe(293);

    await expect(page.locator('.streak-card')).toHaveClass(/is-hot/);
    await expect(page.locator('.streak-card__value')).toHaveText('×2');
    await expect(page.locator('.pop-tag--streak')).toHaveText('Streak ×2');
    await expect(page.locator('.score-pop__gain')).toHaveText('+293');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('clearing two units at once triggers a combo and combo bonus', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 172);

    let combo: OracleOutcome | null = null;
    let comboMove: OracleMove | null = null;
    for (let i = 0; i < 9 && !combo; i += 1) {
      const move = oracle.chooseBestMove();
      expect(move, `greedy move ${i + 1}`).not.toBeNull();
      const outcome = await playMove(page, oracle, move!);
      await expectHud(page, oracle);
      if (outcome.units >= 2) {
        combo = outcome;
        comboMove = move;
      }
    }

    expect(combo, 'seed 172 should produce a combo within 9 greedy moves').not.toBeNull();
    expect(combo!.units).toBe(2);
    expect(combo!.gain).toBe(459);
    expect(oracle.bestCombo()).toBe(2);
    expect(comboMove).not.toBeNull();

    await expect(page.locator('.pop-tag--combo')).toHaveText('Combo ×2');
    await expect(page.locator('.score-pop__gain')).toHaveText('+459');
    await expect(page.locator('.mini-stats dd').nth(1)).toHaveText('×2');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('supports drag-and-drop, rejects blocked drops, and Escape puts a piece back', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 1);

    const firstMove = oracle.chooseBestMove()!;
    await playMoveWithDrag(page, firstMove);
    const outcome = oracle.play(firstMove);
    expect(outcome.ok).toBe(true);
    await expectHud(page, oracle);
    await expect(page.locator('.score-card__value')).toHaveText('5');
    await expect(page.locator('.mini-stats dd').first()).toHaveText('1');

    // Pick the next piece and try to drop it onto the occupied top-left cells.
    const nextPiece = oracle.rack().find((piece) => piece);
    expect(nextPiece).toBeTruthy();
    const nextSlot = nextPiece!.slot;
    await page.locator('.tray-slot').nth(nextSlot).click();
    await expect(page.locator('.tray-slot').nth(nextSlot)).toHaveClass(/is-active/);

    const blockedPoint = await anchorPointFor(page, {
      row: 0,
      col: 0,
      w: nextPiece!.width,
      h: nextPiece!.height,
    });
    await page.mouse.move(blockedPoint.x, blockedPoint.y);
    await page.waitForTimeout(100);
    await page.mouse.click(blockedPoint.x, blockedPoint.y);
    await page.waitForTimeout(250);

    // Nothing changed, and the piece is still selected for another attempt.
    await expect(page.locator('.score-card__value')).toHaveText('5');
    await expect(page.locator('.mini-stats dd').first()).toHaveText('1');
    await expect(page.locator('.tray-slot').nth(nextSlot)).toHaveClass(/is-active/);

    await page.keyboard.press('Escape');
    await expect(page.locator('.tray-slot.is-active')).toHaveCount(0);
    await expect(page.locator('.rack__hint')).toContainText('Drag onto the board');

    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('confirms before restarting and starts a clean game', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 1);
    await playMove(page, oracle, oracle.chooseBestMove()!);
    await expectHud(page, oracle);

    const headerNewGame = page.locator('.game-header__right button[aria-label="New game"]');
    await headerNewGame.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Start over?' })).toBeVisible();

    await dialog.getByRole('button', { name: 'Keep playing' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.score-card__value')).toHaveText('5');

    await headerNewGame.click();
    await page.getByRole('dialog').getByRole('button', { name: 'New game' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.score-card__value')).toHaveText('0');
    await expect(page.locator('.mini-stats dd').first()).toHaveText('0');
    await expect(page.locator('.mini-stats dd').nth(2)).toHaveText('0');
    await expect(page.locator('.tray-slot.has-piece')).toHaveCount(3);
    await expect(page.locator('.streak-card__value')).toHaveText('—');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('help dialog explains the rules, traps focus, and restores it on Escape', async ({ page }) => {
    await openSeed(page, 1);
    const trigger = page.locator('.header-link');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: /Clear a line\. Chase the chain\./i })).toBeVisible();
    await expect(dialog).toContainText('Each line or 3×3 box');
    await expect(dialog).toContainText('Combo (n clears at once)');
    await expect(dialog.getByRole('button', { name: 'Got it' })).toBeFocused();

    // Tab wraps inside the dialog rather than escaping to the page behind it.
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(
      true,
    );
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(
      true,
    );

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('keyboard-only play: 1 picks a piece, arrows move the preview, Enter places, Escape cancels', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 1);
    const move = oracle.chooseBestMove()!;
    // Seed 1 opens with pieces whose greedy first move is the top-left corner (0, 0).
    expect({ slot: move.slot, row: move.row, col: move.col }).toEqual({ slot: 0, row: 0, col: 0 });

    await page.keyboard.press('1');
    await expect(page.locator('.tray-slot').nth(0)).toHaveClass(/is-active/);
    await expect(page.locator('.board-stage')).toBeFocused();

    // A 3x3-bbox piece starts centred at row 3, col 3 (0-based); walk it to the top-left corner.
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowUp');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');

    const outcome = oracle.play(move);
    expect(outcome.ok).toBe(true);
    await expectHud(page, oracle);
    await expect(page.locator('.score-card__value')).toHaveText('5');
    await expect(page.locator('.tray-slot.is-active')).toHaveCount(0);
    expect(await page.locator('.board-stage').evaluate((el) => el === document.activeElement)).toBe(true);

    // Choose the next piece by number, then cancel it again with Escape.
    await page.keyboard.press('2');
    await expect(page.locator('.tray-slot').nth(1)).toHaveClass(/is-active/);
    await expect(page.locator('.board-stage')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tray-slot.is-active')).toHaveCount(0);
    await expect(page.locator('.score-card__value')).toHaveText('5');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('pools 4/5-long bars and shows/places a 5-bar at the nearest edge anchor', async ({ page }) => {
    const tracker = trackPageErrors(page);
    const oracle = await openSeed(page, 38);
    // Seed 38 opens with a vertical 5-bar (slot 1) and a horizontal 5-bar (slot 2).
    await expect(page.locator('.tray-slot .tray-piece.is-span5')).toHaveCount(2);

    // Hover well past the left edge while aiming a horizontal 5-bar at the bottom-left corner.
    await page.locator('.tray-slot').nth(2).click();
    const validCenter = await anchorPointFor(page, { row: 8, col: 0, w: 5, h: 1 });
    const stage = await page.locator('.board-stage').boundingBox();
    expect(stage).not.toBeNull();
    const shiftedX = Math.max(stage!.x + 12, validCenter.x - 120);
    await page.mouse.move(shiftedX, validCenter.y);
    await page.waitForTimeout(140);
    await page.mouse.click(shiftedX, validCenter.y);

    const first = oracle.play({ slot: 2, row: 8, col: 0, w: 5, h: 1 });
    expect(first.ok).toBe(true);
    await expectHud(page, oracle);
    await expect(page.locator('.score-card__value')).toHaveText('5');

    // The vertical 5-bar still fits down the right-hand edge, rows 4..8.
    await playMove(page, oracle, { slot: 1, row: 4, col: 8, w: 1, h: 5 });
    await expectHud(page, oracle);
    await expect(page.locator('.score-card__value')).toHaveText('10');
    await expect(page.locator('.tray-piece.is-span5')).toHaveCount(0);
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('shows a usable error card if the Blood engine cannot load', async ({ page }) => {
    await page.route('**/engines/blocks.wasm', (route) =>
      route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing engine' }),
    );
    await page.goto('/#/play/blocks');
    const card = page.locator('.stage-overlay--error');
    await expect(card).toBeVisible({ timeout: 25_000 });
    await expect(card.getByRole('heading', { name: /table didn’t set/i })).toBeVisible();
    const retry = card.getByRole('button', { name: /Try again/i });
    const box = await retry.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(110);
  });

  test('game over shows final stats, banks a new best, and Play again resets', async ({ page }) => {
    const tracker = trackPageErrors(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('cazh:blocks:best', '5');
    });
    const oracle = await openSeed(page, 53);
    await expect(page.locator('.score-card__foot strong')).toHaveText('5');

    let played = 0;
    for (let i = 0; i < 40; i += 1) {
      const move = oracle.firstPlayableMove();
      if (!move) break;
      const outcome = await playMove(page, oracle, move);
      played += 1;
      await expectHud(page, oracle);
      if (outcome.gameOver) break;
    }

    expect(played).toBe(14);
    expect(oracle.gameOver()).toBe(true);
    expect(oracle.score()).toBe(236);

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 5_000 });
    await expect(dialog.getByRole('heading', { name: /Good run\./i })).toBeVisible();
    await expect(dialog.locator('.new-best')).toContainText('New personal best');
    await expect(dialog.locator('.gameover__score strong')).toHaveText('236');
    await expect(dialog.locator('.gameover__stats dd').nth(0)).toHaveText(String(oracle.moves()));
    await expect(dialog.locator('.gameover__stats dd').nth(1)).toHaveText(
      oracle.bestCombo() >= 2 ? `×${oracle.bestCombo()}` : '—',
    );
    await expect(dialog.locator('.gameover__stats dd').nth(2)).toHaveText(`×${oracle.bestStreak()}`);
    await expect(dialog.locator('.gameover__stats dd').nth(3)).toHaveText(String(oracle.totalUnits()));
    expect(await page.evaluate(() => window.localStorage.getItem('cazh:blocks:best'))).toBe('236');

    // On a short landscape phone the modal itself must scroll so both actions stay reachable.
    await page.setViewportSize({ width: 844, height: 390 });
    const landscape = await dialog.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        overflowY: style.overflowY,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      };
    });
    expect(['auto', 'scroll']).toContain(landscape.overflowY);
    expect(landscape.scrollHeight).toBeGreaterThan(landscape.clientHeight);
    const playAgain = dialog.getByRole('button', { name: 'Play again' });
    await playAgain.scrollIntoViewIfNeeded();
    const playAgainBox = await playAgain.boundingBox();
    expect(playAgainBox).not.toBeNull();
    expect(playAgainBox!.y).toBeGreaterThanOrEqual(0);
    expect(playAgainBox!.y + playAgainBox!.height).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1440, height: 900 });

    await dialog.getByRole('button', { name: 'Play again' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.score-card__value')).toHaveText('0');
    await expect(page.locator('.score-card__foot strong')).toHaveText('236');
    await expect(page.locator('.mini-stats dd').first()).toHaveText('0');
    await expect(page.locator('.tray-slot.has-piece')).toHaveCount(3);

    // Returning to the shelf reflects the saved best.
    await page.locator('.brand').click();
    await expect(page.locator('.game-card__title')).toHaveText('Blocks');
    await expect(page.locator('.best-pill strong')).toHaveText('236');
    expect(tracker.errors).toEqual([]);
    tracker.stop();
  });

  test('mute toggle persists across games in this browser', async ({ page }) => {
    await openSeed(page, 1);
    const soundButton = page.locator('.game-header__right .icon-btn').first();
    await expect(soundButton).toHaveAttribute('aria-label', 'Mute sound');
    await soundButton.click();
    await expect(soundButton).toHaveAttribute('aria-label', 'Turn sound on');
    expect(await page.evaluate(() => window.localStorage.getItem('cazh:sound'))).toBe('off');
    await page.reload();
    await waitForBlocksReady(page);
    await expect(page.locator('.game-header__right .icon-btn').first()).toHaveAttribute(
      'aria-label',
      'Turn sound on',
    );
  });
});
