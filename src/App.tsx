import { useEffect } from 'react';
import { featuredGame, getGame, isPlayable } from './platform/registry';
import { navigate, useHashRoute } from './platform/useHashRoute';
import { ArcadeHome } from './platform/ArcadeHome';
import { MissingGame } from './platform/MissingGame';
import { GameHost } from './platform/GameHost';

export function App() {
  const route = useHashRoute();

  useEffect(() => {
    if (route.name === 'home') {
      document.title = 'cazh — small games, one more go';
      if (route.anchor) {
        const frame = window.requestAnimationFrame(() => {
          document.getElementById(route.anchor!)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        return () => window.cancelAnimationFrame(frame);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (route.name === 'game') {
      const game = getGame(route.id);
      document.title = game ? `${game.title} · cazh` : 'Game not found · cazh';
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    document.title = 'Game not found · cazh';
  }, [route]);

  if (route.name === 'game') {
    const game = getGame(route.id);
    if (!game || !isPlayable(game)) {
      return <MissingGame onExit={() => navigate('#/')} />;
    }
    return <GameHost key={game.id} game={game} onExit={() => navigate('#/')} />;
  }

  return (
    <ArcadeHome
      featured={featuredGame}
      initialAnchor={route.name === 'home' ? route.anchor : undefined}
    />
  );
}
