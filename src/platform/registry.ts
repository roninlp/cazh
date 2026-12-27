import type { GameDefinition } from './types';

// Every folder in src/games/ with an index.ts default-exporting a GameDefinition
// shows up on the shelf automatically. No central list to edit. Manifests stay eager
// (metadata + lightweight cover art); heavy game screens use `loadComponent` so they
// are fetched on demand only when someone presses Play.
const modules = import.meta.glob<{ default: GameDefinition }>('../games/*/index.ts', {
  eager: true,
});

export const games: GameDefinition[] = Object.values(modules)
  .map((mod) => mod.default)
  .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

export type LiveGame = GameDefinition & {
  Component?: GameDefinition['Component'];
  loadComponent?: GameDefinition['loadComponent'];
};

export const liveGames: LiveGame[] = games.filter(
  (game): game is LiveGame =>
    game.status === 'live' && Boolean(game.Component || game.loadComponent),
);

export function isPlayable(game: GameDefinition): game is LiveGame {
  return game.status === 'live' && Boolean(game.Component || game.loadComponent);
}

export const featuredGame = liveGames[0];

export function getGame(id: string): GameDefinition | undefined {
  return games.find((game) => game.id === id);
}
