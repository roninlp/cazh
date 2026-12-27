import { useEffect, useRef, useState } from 'react';
import type { GameDefinition } from './types';
import { Brand } from './Brand';
import { ArrowRight, ArrowUpRight, Play, Trophy } from './icons';
import { formatScore, getBest } from './storage';
import { liveGames } from './registry';

const TICKER_ITEMS = [
  'No downloads',
  'No sign-ups',
  'Just one more go',
  '3D you can feel',
  'A new game whenever',
];

const PRINCIPLES = [
  {
    number: '01',
    title: 'Pick up. Play.',
    copy: 'No downloads, no accounts, no twenty-minute tutorial. Open a game and you’re already in the middle of a round.',
  },
  {
    number: '02',
    title: 'Feel every move.',
    copy: 'Glossy 3D pieces, satisfying shatters, and scoring that rewards combos, streaks and close calls.',
  },
  {
    number: '03',
    title: 'Always growing.',
    copy: 'cazh is a shelf, not a single game. New casual ideas land here one at a time, each with its own little twist.',
  },
];

function Ticker() {
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker__track">
        {[0, 1].map((group) => (
          <div className="ticker__group" key={group}>
            {TICKER_ITEMS.map((item) => (
              <span className="ticker__item" key={item}>
                {item}
                <svg className="ticker__tile" viewBox="0 0 16 16" width="15" height="15">
                  <rect x="1" y="1" width="6" height="6" rx="2" />
                  <rect x="9" y="1" width="6" height="6" rx="2" />
                  <rect x="1" y="9" width="6" height="6" rx="2" />
                  <rect x="9" y="9" width="6" height="6" rx="2" />
                </svg>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function lowerFirst(text: string): string {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

export function ArcadeHome({
  featured,
  initialAnchor,
}: {
  featured?: GameDefinition;
  initialAnchor?: string;
}) {
  const [bestScores, setBestScores] = useState<Record<string, number>>({});
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const next: Record<string, number> = {};
    for (const game of liveGames) next[game.id] = getBest(game.bestKey);
    setBestScores(next);
    if (initialAnchor) {
      const frame = window.requestAnimationFrame(() => {
        document.getElementById(initialAnchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [featured, initialAnchor]);

  const playHref = featured ? `#/play/${featured.id}` : '#shelf';
  const Cover = featured?.Cover;
  const best = featured ? (bestScores[featured.id] ?? 0) : 0;
  const extras = liveGames.filter((game) => game.id !== featured?.id);
  const liveCount = String(liveGames.length).padStart(2, '0');
  const shelfLede =
    liveGames.length <= 1
      ? 'One carefully made game today, more on the way. No feed to scroll, no installs to wait for — just pick a tile and play.'
      : `${liveGames.length} games on the shelf and counting. No feed to scroll, no installs to wait for — just pick a tile and play.`;
  const heroLede = featured ? (featured.heroLede ?? lowerFirst(featured.description)) : '';
  const featuredTitle = featured?.title ?? 'now';
  const asideTitle = featured?.title ?? 'something';

  return (
    <div className="home" id="top" ref={topRef}>
      <div className="home__glow home__glow--one" aria-hidden="true" />
      <div className="home__glow home__glow--two" aria-hidden="true" />
      <div className="home__grain" aria-hidden="true" />

      <header className="site-header container">
        <Brand />
        <nav className="site-nav" aria-label="Primary">
          <a href="#shelf">Arcade</a>
          <a href="#how">How it works</a>
        </nav>
        <a className="btn btn--lime btn--sm site-header__cta" href={playHref}>
          Play {featured?.title ?? 'now'} <ArrowUpRight size={17} />
        </a>
      </header>

      <main>
        <section className="hero container">
          <div className="hero__copy">
            <p className="eyebrow">
              <span className="status-dot" /> A tiny arcade that keeps growing
            </p>
            <h1 className="hero__title">
              A little game goes a <span className="hero__accent">long way.</span>
            </h1>
            <p className="hero__lede">
              Meet <strong>cazh</strong> — a growing shelf of pick-up-and-play games.
              {featured ? (
                <>
                  {' '}
                  Start with <strong>{featured.title}</strong>: {heroLede}
                </>
              ) : (
                ' Something new is always on the way.'
              )}
            </p>
            <div className="hero__actions">
              <a className="btn btn--lime btn--lg" href={playHref}>
                <Play size={19} /> Play {featuredTitle}
              </a>
              <a className="btn btn--ghost btn--lg" href="#shelf">
                Browse the shelf <ArrowRight size={18} />
              </a>
            </div>
            <ul className="hero__meta" aria-label="At a glance">
              <li>
                <strong>{liveCount}</strong>
                <span>{liveGames.length === 1 ? 'game live now' : 'games live now'}</span>
              </li>
              <li>
                <strong>~3 min</strong>
                <span>per round</span>
              </li>
              <li>
                <strong>Free</strong>
                <span>in your browser</span>
              </li>
            </ul>
          </div>

          <div className="hero__art">
            {Cover ? (
              <Cover variant="hero" />
            ) : (
              <div className="hero__art-placeholder" aria-hidden="true" />
            )}
          </div>
        </section>

        <Ticker />

        <section className="shelf container" id="shelf">
          <div className="section-head">
            <div>
              <p className="eyebrow">The shelf</p>
              <h2 className="section-title">What are we playing?</h2>
            </div>
            <p className="section-lede">{shelfLede}</p>
          </div>

          <div className="shelf__grid">
            {featured && (
              <article className="game-card">
                <div className="game-card__copy">
                  <div className="game-card__tags">
                    <span className="tag tag--ink">{featured.genre}</span>
                    {featured.tags.map((tag) => (
                      <span className="tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <h3 className="game-card__title">{featured.title}</h3>
                  <p className="game-card__tagline">{featured.tagline}</p>
                  <p className="game-card__desc">{featured.description}</p>
                  <div className="game-card__foot">
                    <a className="btn btn--ink btn--lg" href={playHref}>
                      <Play size={18} /> Play now <span className="btn__meta">{featured.duration}</span>
                    </a>
                    {best > 0 ? (
                      <span className="best-pill">
                        <Trophy size={16} /> Your best <strong>{formatScore(best)}</strong>
                      </span>
                    ) : (
                      <span className="game-card__note">Free · runs right here</span>
                    )}
                  </div>
                </div>
                <div className="game-card__art">{Cover ? <Cover variant="card" /> : null}</div>
              </article>
            )}

            <div className="shelf__aside">
              <article className="aside-card aside-card--soon">
                <div className="ghost-stack" aria-hidden="true">
                  <span className="ghost-tile ghost-tile--a" />
                  <span className="ghost-tile ghost-tile--b" />
                  <span className="ghost-tile ghost-tile--c" />
                </div>
                <p className="eyebrow">Next on the shelf</p>
                <h3>Something new, soon.</h3>
                <p>
                  New casual games get added right here as the shelf grows. Finish a round of{' '}
                  {asideTitle}, then check back.
                </p>
                <span className="tag tag--dark">
                  <span className="status-dot status-dot--coral" /> In the workshop
                </span>
              </article>

              <article className="aside-card aside-card--builder">
                <p className="eyebrow">For the tinkerer</p>
                <h3>Built to grow.</h3>
                <p>
                  Every game is a drop-in module with its own Blood → WebAssembly engine. Add the
                  next one straight from the terminal.
                </p>
                <code className="code-pill">
                  <span className="code-pill__prompt">$</span> bun run new:game my-idea
                </code>
              </article>
            </div>
          </div>

          {extras.length > 0 && (
            <div className="shelf__more">
              <div className="shelf__more-head">
                <h3>More on the shelf</h3>
                <span>
                  {extras.length} more {extras.length === 1 ? 'game' : 'games'} to play
                </span>
              </div>
              <div className="shelf__more-grid">
                {extras.map((game) => {
                  const ExtraCover = game.Cover;
                  const extraBest = bestScores[game.id] ?? 0;
                  return (
                    <article className="more-card" key={game.id}>
                      <div className="more-card__copy">
                        <div className="more-card__meta">
                          <span className="tag tag--dark">{game.genre}</span>
                          <span>{game.duration}</span>
                        </div>
                        <h3>{game.title}</h3>
                        <p>{game.tagline}</p>
                        {extraBest > 0 && (
                          <span className="more-card__best">
                            <Trophy size={13} /> Best {formatScore(extraBest)}
                          </span>
                        )}
                        <a className="more-card__link" href={`#/play/${game.id}`}>
                          Play {game.title} <ArrowUpRight size={16} />
                        </a>
                      </div>
                      <div className="more-card__art">
                        {ExtraCover ? <ExtraCover variant="mini" /> : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="principles container" id="how">
          <div className="section-head">
            <div>
              <p className="eyebrow">Why cazh</p>
              <h2 className="section-title">Tiny on purpose.</h2>
            </div>
            <p className="section-lede">
              Everything here is designed for a spare minute: quick to learn, satisfying to master,
              and easy to come back to.
            </p>
          </div>
          <div className="principles__grid">
            {PRINCIPLES.map((principle) => (
              <article className="principle" key={principle.number}>
                <span className="principle__num">{principle.number}</span>
                <h3>{principle.title}</h3>
                <p>{principle.copy}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-footer container">
        <div className="site-footer__brand">
          <Brand />
          <p>Small games, made carefully.</p>
        </div>
        <div className="site-footer__links">
          <a href="#shelf">Arcade</a>
          <a href={playHref}>Play {featuredTitle}</a>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              window.location.hash = '#/';
              topRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            Back to top ↑
          </button>
        </div>
        <p className="site-footer__tech">
          Rules in <strong>Blood</strong> → <strong>WebAssembly</strong> · 3D assets in{' '}
          <strong>Baku</strong> · Rendered with Three.js
        </p>
      </footer>
    </div>
  );
}
