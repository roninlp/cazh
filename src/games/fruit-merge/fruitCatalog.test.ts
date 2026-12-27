import { describe, expect, it } from 'vitest';
import {
  FRUITS,
  MAX_POP_POINTS,
  MERGE_POINTS,
  TIER_COUNT,
  clampAimX,
  fruitName,
  pointsForEvent,
} from './fruitCatalog';

describe('Fruit Merge catalog', () => {
  it('has eight tiered fruits from Cherry to Watermelon with unique names', () => {
    expect(TIER_COUNT).toBe(8);
    expect(FRUITS).toHaveLength(8);
    expect(FRUITS.map((fruit) => fruit.name)).toEqual([
      'Cherry',
      'Strawberry',
      'Grape',
      'Orange',
      'Apple',
      'Pear',
      'Peach',
      'Watermelon',
    ]);
    expect(new Set(FRUITS.map((fruit) => fruit.name)).size).toBe(8);
    expect(new Set(FRUITS.map((fruit) => fruit.base)).size).toBe(8);
  });

  it('pays doubling merge points and a 1000 bonus for popping two watermelons', () => {
    expect([...MERGE_POINTS]).toEqual([0, 10, 20, 40, 80, 160, 320, 640]);
    expect(MAX_POP_POINTS).toBe(1000);
    for (let tier = 1; tier < TIER_COUNT; tier += 1) {
      expect(pointsForEvent(tier, 0)).toBe(MERGE_POINTS[tier]);
    }
    expect(pointsForEvent(7, 1)).toBe(1000);
    expect(pointsForEvent(99, 0)).toBe(0);
  });

  it('resolves fruit names safely for every tier and empty slots', () => {
    expect(fruitName(0)).toBe('Cherry');
    expect(fruitName(7)).toBe('Watermelon');
    expect(fruitName(8)).toBe('—');
    expect(fruitName(null)).toBe('—');
    expect(fruitName(undefined)).toBe('—');
  });

  it('clamps aim x so a fruit always fits between the jar walls', () => {
    expect(clampAimX(-50, 20, 400)).toBe(20);
    expect(clampAimX(500, 20, 400)).toBe(380);
    expect(clampAimX(200, 20, 400)).toBe(200);
    expect(clampAimX(31, 33, 400)).toBe(33);
  });
});
