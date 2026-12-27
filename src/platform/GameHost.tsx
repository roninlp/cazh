import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import type { GameProps } from './types';
import type { LiveGame } from './registry';
import { Brand } from './Brand';

const lazyComponents = new Map<string, LazyExoticComponent<ComponentType<GameProps>>>();

function resolveComponent(game: LiveGame): ComponentType<GameProps> {
  if (game.loadComponent) {
    let cached = lazyComponents.get(game.id);
    if (!cached) {
      cached = lazy(game.loadComponent);
      lazyComponents.set(game.id, cached);
    }
    return cached;
  }
  return game.Component!;
}

function GameLoading({ title }: { title: string }) {
  return (
    <div className="game-loading" role="status" aria-live="polite">
      <Brand href="#/" small />
      <div className="game-loading__center">
        <div className="game-loading__tiles" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <p>Setting up {title}…</p>
      </div>
    </div>
  );
}

/**
 * Hosts either an eagerly bundled game component or a code-split one (via loadComponent),
 * showing a branded loading screen while a heavy game chunk is fetched.
 */
export function GameHost({ game, onExit }: { game: LiveGame; onExit: () => void }) {
  const Game = resolveComponent(game);
  return (
    <Suspense fallback={<GameLoading title={game.title} />}>
      <Game onExit={onExit} />
    </Suspense>
  );
}
