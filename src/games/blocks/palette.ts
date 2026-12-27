export interface BlockColor {
  /** Stable name for accessibility/debug labels. */
  name: string;
  /** Main saturated colour used by the 3D tiles, shards and tray. */
  hex: string;
  /** Lighter tint for CSS highlights. */
  light: string;
  /** Deeper shade for CSS tile edges. */
  dark: string;
}

/**
 * Colour ids 1..8 in the Blood engine map to indexes 0..7 here.
 * Keep these in sync with the cover art and any theme work.
 */
export const BLOCK_COLORS: BlockColor[] = [
  { name: 'coral', hex: '#ff6b4a', light: '#ffb199', dark: '#c83d24' },
  { name: 'saffron', hex: '#ffc857', light: '#ffe3a3', dark: '#c98a17' },
  { name: 'lime', hex: '#c9ee61', light: '#e7ff9e', dark: '#8fb322' },
  { name: 'mint', hex: '#3ddc97', light: '#93f4c9', dark: '#189963' },
  { name: 'sky', hex: '#4cc9f0', light: '#a6e9fc', dark: '#1586b3' },
  { name: 'indigo', hex: '#6f8cff', light: '#b4c2ff', dark: '#3754c9' },
  { name: 'violet', hex: '#b085ff', light: '#d9c2ff', dark: '#7547c9' },
  { name: 'rose', hex: '#ff7eb6', light: '#ffb9d8', dark: '#c94380' },
];

export function blockColor(colorId: number): BlockColor {
  const index = Math.min(BLOCK_COLORS.length - 1, Math.max(0, colorId - 1));
  return BLOCK_COLORS[index];
}
