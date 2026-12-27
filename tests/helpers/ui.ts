import { expect, type Page } from '@playwright/test';
import * as THREE from 'three';
import type { BlocksOracle, OracleMove } from './blocks-oracle';

/** Must stay in sync with BoardRenderer.resize() and CELL_PITCH in renderer.ts. */
const CAMERA = {
  fov: 30,
  target: new THREE.Vector3(0, 0, 0.22),
  direction: new THREE.Vector3(0, 0.86, 0.5).normalize(),
  minVisibleHeight: 8.15,
  fitWidth: 7.72,
  cellPitch: 0.66,
  pickHeight: 0.16,
};

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(value)));
}

/**
 * Project the pointer position that would anchor a piece at (row, col) to client pixels.
 * Mirrors the pointer → board raycast in BoardRenderer.pickAnchor().
 */
export async function anchorPointFor(page: Page, move: Pick<OracleMove, 'row' | 'col' | 'w' | 'h'>): Promise<{ x: number; y: number }> {
  const rect = await page.locator('.board-stage').boundingBox();
  if (!rect) throw new Error('Board stage is not visible.');

  const aspect = rect.width / rect.height;
  const halfTan = Math.tan((CAMERA.fov * Math.PI) / 360);
  const visibleHeight = Math.max(CAMERA.minVisibleHeight, CAMERA.fitWidth / aspect);
  const distance = visibleHeight / (2 * halfTan);

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, aspect, 0.1, 120);
  camera.position.copy(CAMERA.target).addScaledVector(CAMERA.direction, distance);
  camera.lookAt(CAMERA.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const centerRow = move.row + (move.h - 1) / 2;
  const centerCol = move.col + (move.w - 1) / 2;
  const x = (centerCol - 4) * CAMERA.cellPitch;
  const z = (centerRow - 4) * CAMERA.cellPitch;
  const projected = new THREE.Vector3(x, CAMERA.pickHeight, z).project(camera);
  return {
    x: rect.x + ((projected.x + 1) / 2) * rect.width,
    y: rect.y + ((1 - projected.y) / 2) * rect.height,
  };
}

export async function waitForBlocksReady(page: Page): Promise<void> {
  await expect(page.locator('.tray-slot.has-piece')).toHaveCount(3, { timeout: 25_000 });
  await expect(page.locator('.stage-overlay')).toHaveCount(0, { timeout: 25_000 });
}

export async function playMoveWithClick(page: Page, move: OracleMove): Promise<void> {
  const slots = page.locator('.tray-slot');
  await slots.nth(move.slot).click();
  const point = await anchorPointFor(page, move);
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(80);
  await page.mouse.click(point.x, point.y);
}

export async function playMoveWithDrag(page: Page, move: OracleMove): Promise<void> {
  const slot = page.locator('.tray-slot').nth(move.slot);
  const box = await slot.boundingBox();
  if (!box) throw new Error('Tray slot is not visible.');
  const target = await anchorPointFor(page, move);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await page.waitForTimeout(120);
  await page.mouse.up();
}

/** Wait until the visible HUD matches the oracle's current state. */
export async function expectHud(page: Page, oracle: BlocksOracle): Promise<void> {
  await expect(page.locator('.score-card__value')).toHaveText(formatNumber(oracle.score()), {
    timeout: 5_000,
  });
  await expect(page.locator('.mini-stats dd').nth(0)).toHaveText(String(oracle.moves()));
  await expect(page.locator('.mini-stats dd').nth(1)).toHaveText(
    oracle.bestCombo() >= 2 ? `×${oracle.bestCombo()}` : '—',
  );
  await expect(page.locator('.mini-stats dd').nth(2)).toHaveText(String(oracle.totalUnits()));
  await expect(page.locator('.streak-card__value')).toHaveText(
    oracle.streak() > 0 ? `×${oracle.streak()}` : '—',
  );
}

/** Turn on page-error + console-error collection; returns the collected list and a disposer. */
export function trackPageErrors(page: Page): { errors: string[]; stop: () => void } {
  const errors: string[] = [];
  const onPageError = (error: Error) => errors.push(`pageerror: ${error.message}`);
  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  };
  page.on('pageerror', onPageError);
  page.on('console', onConsole);
  return {
    errors,
    stop: () => {
      page.off('pageerror', onPageError);
      page.off('console', onConsole);
    },
  };
}
