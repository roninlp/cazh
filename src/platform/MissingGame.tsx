import { Brand } from './Brand';
import { ArrowLeft, Tiles } from './icons';

export function MissingGame({ onExit }: { onExit: () => void }) {
  return (
    <div className="missing-page">
      <header className="game-header">
        <Brand href="#/" small />
      </header>
      <main className="missing-card">
        <span className="missing-card__art" aria-hidden="true">
          <Tiles size={34} />
        </span>
        <p className="eyebrow">404 · empty slot</p>
        <h1>That game isn’t on the shelf.</h1>
        <p>The link may be old, or the game is still in the workshop. Head back and pick something to play.</p>
        <button type="button" className="btn btn--lime btn--lg" onClick={onExit}>
          <ArrowLeft size={18} /> Back to the arcade
        </button>
      </main>
    </div>
  );
}
