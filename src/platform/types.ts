import type { ComponentType } from 'react';

/** Props every cazh game receives from the arcade shell. */
export interface GameProps {
  /** Leave the game and return to the arcade shelf. */
  onExit: () => void;
}

export type CoverVariant = 'hero' | 'card' | 'mini';

/** The contract a game module exports as its default export. */
export interface GameDefinition {
  /** URL-safe id, also the folder name under src/games/. */
  id: string;
  title: string;
  /** One short line for cards. */
  tagline: string;
  /** A sentence or two for the shelf card. */
  description: string;
  /**
   * Optional hero sentence used after "Start with <title>: " when this game is the
   * featured hero. Lowercase opening reads best; falls back to `description`.
   */
  heroLede?: string;
  genre: string;
  duration: string;
  tags: string[];
  /** CSS colour used for subtle accents on the shelf. */
  accent: string;
  /** Lower numbers appear first on the shelf. */
  order: number;
  /** localStorage key for this game's best score. */
  bestKey: string;
  status: 'live' | 'upcoming';
  /** The playable game screen. Provide this or loadComponent for a live game. */
  Component?: ComponentType<GameProps>;
  /**
   * Lazy loader for the game screen. Use this when the game pulls in heavy libraries
   * (Three.js, a physics engine…) so the shelf stays fast. Example:
   *   loadComponent: () => import('./MyGame').then((m) => ({ default: m.MyGame }))
   */
  loadComponent?: () => Promise<{ default: ComponentType<GameProps> }>;
  /** Key art shown on the shelf (and in the hero for the featured game). */
  Cover?: ComponentType<{ variant: CoverVariant }>;
}
