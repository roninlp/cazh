export interface FruitLook {
  name: string;
  /** Main body colour. */
  base: string;
  /** Light accent used for merge sparkles and effects. */
  light: string;
  /** Deep shade for the rim / underside. */
  dark: string;
  /** Small surface detail colour (seeds, dimples…). */
  accent: string;
  /** Leaf / stem colour. */
  leaf: string;
  /** Visual detail drawn inside the flat 2D circle. */
  pattern: 'stem' | 'seeds' | 'citrus' | 'leaf' | 'crease' | 'stripes' | 'simple';
}

/** Tier 0..7 from smallest (cherry) to biggest (watermelon). Radii live in the engine. */
export const FRUITS: FruitLook[] = [
  {
    name: 'Cherry',
    base: '#ff4d6d',
    light: '#ffb3c0',
    dark: '#a80f35',
    accent: '#ffe0e6',
    leaf: '#5fd068',
    pattern: 'stem',
  },
  {
    name: 'Strawberry',
    base: '#ff3b52',
    light: '#ff9d96',
    dark: '#a30f2c',
    accent: '#ffe08a',
    leaf: '#57c96a',
    pattern: 'seeds',
  },
  {
    name: 'Grape',
    base: '#9b6bff',
    light: '#dcc9ff',
    dark: '#4f239e',
    accent: '#f2e9ff',
    leaf: '#62cf77',
    pattern: 'stem',
  },
  {
    name: 'Orange',
    base: '#ff9f1c',
    light: '#ffd592',
    dark: '#b95c00',
    accent: '#ffbe55',
    leaf: '#4fc36a',
    pattern: 'citrus',
  },
  {
    name: 'Apple',
    base: '#ff5a3c',
    light: '#ffb8a3',
    dark: '#a82312',
    accent: '#ffd9c9',
    leaf: '#55c968',
    pattern: 'leaf',
  },
  {
    name: 'Pear',
    base: '#b8df4a',
    light: '#e8f7a8',
    dark: '#648b12',
    accent: '#f5ffd0',
    leaf: '#3eae5a',
    pattern: 'leaf',
  },
  {
    name: 'Peach',
    base: '#ff9b86',
    light: '#ffd6c8',
    dark: '#c84a5e',
    accent: '#ff7b7b',
    leaf: '#57c56c',
    pattern: 'crease',
  },
  {
    name: 'Watermelon',
    base: '#2fc576',
    light: '#a9f1c6',
    dark: '#0c6b3c',
    accent: '#0e5a35',
    leaf: '#43d26a',
    pattern: 'stripes',
  },
];

export const TIER_COUNT = FRUITS.length;

/** Points the engine awards for merging into `tier` (1..7); tier 7 = max-pair pop. */
export const MERGE_POINTS = [0, 10, 20, 40, 80, 160, 320, 640] as const;
export const MAX_POP_POINTS = 1000;

export function pointsForEvent(tier: number, kind: number): number {
  return kind === 1 ? MAX_POP_POINTS : (MERGE_POINTS[tier] ?? 0);
}

export function fruitName(tier: number | null | undefined): string {
  if (tier === null || tier === undefined) return '—';
  return FRUITS[tier]?.name ?? '—';
}

/** Smallest/largest legal x for a fruit centre against the jar walls. */
export function clampAimX(x: number, radius: number, width: number): number {
  return Math.min(width - radius, Math.max(radius, x));
}
