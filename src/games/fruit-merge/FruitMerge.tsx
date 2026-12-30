import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { GameProps } from '../../platform/types';
import { Brand } from '../../platform/Brand';
import { Dialog } from '../../platform/Dialog';
import {
  Close,
  HelpCircle,
  Play,
  Restart,
  SoundToggle,
  Sparkle,
  Trophy,
} from '../../platform/icons';
import { formatScore, getBest, getSoundEnabled, setBest, setSoundEnabled } from '../../platform/storage';
import { FruitSound } from './audio';
import {
  FruitMergeEngine,
  JAR_WIDTH,
  OVERFLOW_Y,
  STEP_SECONDS,
  parseSeedFromLocation,
  type FruitSnapshot,
  type MergeEvent,
} from './engine';
import { FRUITS, TIER_COUNT, clampAimX, fruitName, pointsForEvent } from './fruitCatalog';
import { FruitIcon } from './FruitIcon';
import { PhysicsDevPanel } from './PhysicsDevPanel';
import { isPhysicsDevEnabled } from './physicsParams';
import { MergeRenderer } from './renderer';
import './cover.css';
import './fruit-merge.css';

const BEST_KEY = 'cazh:fruit-merge:best';

interface HudState {
  score: number;
  bestTier: number;
  merges: number;
  dropped: number;
  current: number;
  next: number;
  gameOver: boolean;
}

function hudFromSnapshot(snapshot: FruitSnapshot): HudState {
  return {
    score: snapshot.score,
    bestTier: snapshot.bestTier,
    merges: snapshot.merges,
    dropped: snapshot.dropped,
    current: snapshot.current,
    next: snapshot.next,
    gameOver: snapshot.gameOver,
  };
}

function sameHud(a: HudState | null, b: HudState): boolean {
  return (
    a !== null &&
    a.score === b.score &&
    a.bestTier === b.bestTier &&
    a.merges === b.merges &&
    a.dropped === b.dropped &&
    a.current === b.current &&
    a.next === b.next &&
    a.gameOver === b.gameOver
  );
}

function useCountUp(target: number, duration = 420): number {
  const [value, setValue] = useState(target);
  const valueRef = useRef(target);

  useEffect(() => {
    const from = valueRef.current;
    if (from === target) return;
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      valueRef.current = target;
      setValue(target);
      return;
    }
    let raf = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (target - from) * eased);
      valueRef.current = next;
      setValue(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}

function eventMessage(event: MergeEvent, points: number): string {
  if (event.kind === 1) return `Two watermelons popped! Plus ${points} points.`;
  return `Merged into ${fruitName(event.tier)}. Plus ${points} points.`;
}

export function FruitMerge({ onExit }: GameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<FruitMergeEngine | null>(null);
  const rendererRef = useRef<MergeRenderer | null>(null);
  const soundRef = useRef<FruitSound | null>(null);
  const aimXRef = useRef(JAR_WIDTH / 2);
  const draggingRef = useRef<number | null>(null);
  const hudRef = useRef<HudState | null>(null);
  const bestRef = useRef(0);
  const initialBestRef = useRef(0);
  const gameOverHandledRef = useRef(false);
  const pendingDropRef = useRef(false);
  const modalTimerRef = useRef<number | undefined>(undefined);
  const seedRef = useRef<number | undefined>(parseSeedFromLocation());
  const autoDropRef = useRef(false);
  const [devMode] = useState(() => isPhysicsDevEnabled());
  const [physicsOpen, setPhysicsOpen] = useState(() => devMode);
  const [autoDrop, setAutoDrop] = useState(false);

  if (!soundRef.current) soundRef.current = new FruitSound(getSoundEnabled());

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [hud, setHud] = useState<HudState | null>(null);
  const [best, setBestState] = useState(0);
  const [bestMergedTier, setBestMergedTier] = useState<number | null>(null);
  const bestMergedTierRef = useRef(-1);
  const [showGameOver, setShowGameOver] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const [soundOn, setSoundOn] = useState(() => getSoundEnabled());
  const [announcement, setAnnouncement] = useState('');

  const displayScore = useCountUp(hud?.score ?? 0);

  const applyBest = useCallback((score: number) => {
    if (score <= bestRef.current) return;
    bestRef.current = score;
    setBestState(score);
    setBest(BEST_KEY, score);
  }, []);

  // Boot: load the Blood physics engine, create the 2D renderer and start the fixed-step loop.
  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let last = performance.now();
    let accumulator = 0;

    const boot = async () => {
      try {
        const canvas = canvasRef.current;
        if (!canvas) throw new Error('The Fruit Merge stage is not mounted.');
        const engine = await FruitMergeEngine.load();
        if (cancelled) {
          engine.dispose();
          return;
        }
        const renderer = new MergeRenderer(canvas);
        engineRef.current = engine;
        rendererRef.current = renderer;

        const storedBest = getBest(BEST_KEY);
        bestRef.current = storedBest;
        initialBestRef.current = storedBest;
        setBestState(storedBest);

        engine.reset(seedRef.current);
        aimXRef.current = JAR_WIDTH / 2;
        const initialHud = hudFromSnapshot(engine.snapshot());
        hudRef.current = initialHud;
        setHud(initialHud);
        setStatus('ready');

        const loop = (now: number) => {
          raf = requestAnimationFrame(loop);
          const eng = engineRef.current;
          const ren = rendererRef.current;
          if (!eng || !ren) return;

          const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
          last = now;

          accumulator += dt;
          let steps = 0;
          while (accumulator >= STEP_SECONDS && steps < 8) {
            eng.step();
            accumulator -= STEP_SECONDS;
            steps += 1;
          }
          if (steps === 8) accumulator = 0;

          // Dev tool stress-test: keep dropping fruit at random x while auto-drop is on.
          if (autoDropRef.current && eng.canDrop()) {
            const margin = 30;
            const x = margin + Math.random() * (JAR_WIDTH - margin * 2);
            eng.drop(x);
          }

          // Clicks/taps during the short drop cooldown are buffered as a single queued drop, so a
          // quick double tap still drops the next fruit as soon as the jar is ready.
          if (pendingDropRef.current) {
            if (eng.canDrop()) {
              pendingDropRef.current = false;
              if (eng.drop(aimXRef.current)) soundRef.current?.drop();
            } else if (eng.snapshot().gameOver) {
              pendingDropRef.current = false;
            }
          }

          const events = eng.pollEvents();
          if (events.length > 0) {
            const messages: string[] = [];
            let bestEventTier = bestMergedTierRef.current;
            for (const event of events) {
              const points = pointsForEvent(event.tier, event.kind);
              ren.addMergeEvent(event, points);
              messages.push(eventMessage(event, points));
              if (event.tier > bestEventTier) bestEventTier = event.tier;
            }
            if (bestEventTier !== bestMergedTierRef.current) {
              bestMergedTierRef.current = bestEventTier;
              setBestMergedTier(bestEventTier);
            }
            const sound = soundRef.current;
            if (sound) {
              sound.unlock();
              const biggest = events.reduce((bestEvent, event) =>
                event.kind === 1 || event.tier > bestEvent.tier ? event : bestEvent,
              );
              if (biggest.kind === 1) sound.pop();
              else sound.merge(biggest.tier);
            }
            setAnnouncement(messages.slice(-2).join(' '));
          }

          const snapshot = eng.snapshot();
          applyBest(snapshot.score);
          const nextHud = hudFromSnapshot(snapshot);
          if (!sameHud(hudRef.current, nextHud)) {
            hudRef.current = nextHud;
            setHud(nextHud);
          }

          if (snapshot.gameOver && !gameOverHandledRef.current) {
            gameOverHandledRef.current = true;
            const isNewBest =
              snapshot.score > 0 &&
              (initialBestRef.current === 0 || snapshot.score > initialBestRef.current);
            window.clearTimeout(modalTimerRef.current);
            modalTimerRef.current = window.setTimeout(() => {
              setShowGameOver(true);
              if (isNewBest) soundRef.current?.newBest();
              else soundRef.current?.gameOver();
            }, 720);
          }

          ren.draw(
            {
              fruits: snapshot.fruits,
              aimX: aimXRef.current,
              currentTier: snapshot.current,
              canDrop: snapshot.canDrop,
              danger: snapshot.danger,
              gameOver: snapshot.gameOver,
              tierRadii: eng.tierRadii,
            },
            dt,
          );
        };

        last = performance.now();
        raf = requestAnimationFrame(loop);
      } catch (error) {
        if (cancelled) return;
        console.error('[cazh] Fruit Merge failed to start', error);
        setErrorMessage(
          error instanceof Error ? error.message : 'Fruit Merge could not start in this browser.',
        );
        setStatus('error');
      }
    };

    void boot();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(modalTimerRef.current);
      rendererRef.current?.dispose();
      rendererRef.current = null;
      engineRef.current?.dispose();
      engineRef.current = null;
      soundRef.current?.dispose();
    };
  }, [applyBest]);

  // Lock page scroll behind dialogs.
  useEffect(() => {
    if (!showHelp && !showRestartConfirm && !showGameOver) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [showHelp, showRestartConfirm, showGameOver]);

  // Escape closes dialogs, or gently puts the aim back in the centre.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (showRestartConfirm) {
        setShowRestartConfirm(false);
        return;
      }
      if (showHelp) {
        setShowHelp(false);
        return;
      }
      if (devMode && physicsOpen) {
        setPhysicsOpen(false);
        return;
      }
      if (!showGameOver) aimXRef.current = JAR_WIDTH / 2;
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHelp, showRestartConfirm, showGameOver, devMode, physicsOpen]);

  const aimFromPointer = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = ((clientX - rect.left) / rect.width) * JAR_WIDTH;
    const radius = engine.tierRadii[engine.currentTier()] ?? 20;
    aimXRef.current = clampAimX(x, radius, JAR_WIDTH);
  }, []);

  const attemptDrop = useCallback(() => {
    const engine = engineRef.current;
    const current = hudRef.current;
    if (status !== 'ready' || !engine || !current || current.gameOver) return;
    soundRef.current?.unlock();
    if (!engine.canDrop()) {
      pendingDropRef.current = true;
      return;
    }
    pendingDropRef.current = false;
    if (engine.drop(aimXRef.current)) soundRef.current?.drop();
  }, [status]);

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (status !== 'ready' || hudRef.current?.gameOver) return;
    if (event.pointerType === 'mouse' || draggingRef.current === event.pointerId) {
      aimFromPointer(event.clientX);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (status !== 'ready' || hudRef.current?.gameOver) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    soundRef.current?.unlock();
    aimFromPointer(event.clientX);
    draggingRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; the drag still works while the pointer stays over the canvas.
    }
  };

  const finishPointer = (event: ReactPointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    if (draggingRef.current !== event.pointerId) return;
    draggingRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
    if (cancelled) return;
    aimFromPointer(event.clientX);
    attemptDrop();
  };

  // Keyboard play: arrows aim, Space/Enter/ArrowDown drops. Ignore keys aimed at header controls.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (showHelp || showRestartConfirm || showGameOver) return;
      const engine = engineRef.current;
      const current = hudRef.current;
      if (status !== 'ready' || !engine || !current || current.gameOver) return;

      const target = event.target as HTMLElement | null;
      const onControl = Boolean(target?.closest('button, a, input, select, textarea'));
      const onField = Boolean(target?.closest('input, select, textarea'));

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (onField) return;
        event.preventDefault();
        const radius = engine.tierRadii[engine.currentTier()] ?? 20;
        const step = event.key === 'ArrowLeft' ? -16 : 16;
        aimXRef.current = clampAimX(aimXRef.current + step, radius, JAR_WIDTH);
        return;
      }
      if (event.key === ' ' || event.key === 'Enter' || event.key === 'ArrowDown') {
        if (onControl && event.key !== 'ArrowDown') return;
        event.preventDefault();
        attemptDrop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attemptDrop, showHelp, showRestartConfirm, showGameOver, status]);

  const resetGame = useCallback(() => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;

    window.clearTimeout(modalTimerRef.current);
    soundRef.current?.unlock();
    gameOverHandledRef.current = false;
    pendingDropRef.current = false;
    initialBestRef.current = bestRef.current;
    bestMergedTierRef.current = -1;
    setBestMergedTier(null);

    engine.reset();
    renderer.clearEffects();
    aimXRef.current = JAR_WIDTH / 2;
    draggingRef.current = null;

    const snapshot = engine.snapshot();
    const nextHud = hudFromSnapshot(snapshot);
    hudRef.current = nextHud;
    setHud(nextHud);
    setShowGameOver(false);
    setShowRestartConfirm(false);
    setAnnouncement('New game. Aim with the mouse or arrow keys, then drop a fruit.');
  }, []);

  const requestRestart = useCallback(() => {
    const current = hudRef.current;
    if (!current || status !== 'ready') return;
    if (current.dropped > 0 && !current.gameOver) setShowRestartConfirm(true);
    else resetGame();
  }, [resetGame, status]);

  const toggleSound = useCallback(() => {
    setSoundOn((previous) => {
      const next = !previous;
      setSoundEnabled(next);
      soundRef.current?.setEnabled(next);
      if (next) soundRef.current?.drop();
      return next;
    });
  }, []);

  const toggleAutoDrop = useCallback(() => {
    setAutoDrop((previous) => {
      const next = !previous;
      autoDropRef.current = next;
      return next;
    });
  }, []);

  const ready = status === 'ready' && hud !== null;
  const currentHud = hud;
  const displayBest = Math.max(best, currentHud?.score ?? 0);
  const isNewBestNow = Boolean(
    currentHud &&
      currentHud.dropped > 0 &&
      initialBestRef.current > 0 &&
      currentHud.score > initialBestRef.current,
  );
  const isGameOverBest = Boolean(
    currentHud &&
      currentHud.score > 0 &&
      (initialBestRef.current === 0 || currentHud.score > initialBestRef.current),
  );
  const matchedBest = Boolean(
    currentHud &&
      currentHud.score > 0 &&
      initialBestRef.current > 0 &&
      currentHud.score === initialBestRef.current,
  );
  // Track the biggest fruit *created by merging* in the UI; the engine's best_tier also counts
  // spawned fruit, so it isn't the right thing to show as the player's best merge.
  const bestFruitTier = bestMergedTier;

  return (
    <div className="merge-page">
      <header className="game-header">
        <div className="game-header__inner">
          <div className="game-header__left">
            <Brand href="#/" small />
            <span className="game-header__divider" aria-hidden="true" />
            <h1 className="game-header__game">Fruit Merge</h1>
            <span className="game-header__tag">Puzzle · 2D</span>
          </div>
          <div className="game-header__right">
            <button type="button" className="header-link" onClick={() => setShowHelp(true)}>
              <HelpCircle size={18} />
              <span className="header-link__label">How to play</span>
            </button>
            <SoundToggle enabled={soundOn} onToggle={toggleSound} />
            <button
              type="button"
              className="icon-btn"
              onClick={requestRestart}
              disabled={!ready}
              aria-label="New game"
              title="New game"
            >
              <Restart />
            </button>
          </div>
        </div>
      </header>

      <main className="merge-layout">
        {/* ---------------- Left: stats ---------------- */}
        <aside className="merge-stat-column" aria-label="Game stats">
          <section className="merge-score-card" aria-label="Score">
            <div className="merge-score-card__top">
              <span className="label">Score</span>
              {isNewBestNow && (
                <span className="merge-score-card__badge">
                  <Sparkle size={13} /> New best
                </span>
              )}
            </div>
            <div
              className={`merge-score-card__value ${formatScore(displayScore).length > 7 ? 'is-long' : ''}`}
            >
              {formatScore(displayScore)}
            </div>
            <div className="merge-score-card__foot">
              <Trophy size={15} />
              <span>Best</span>
              <strong>{formatScore(displayBest)}</strong>
            </div>
          </section>

          <section className="best-fruit-card" aria-label="Best fruit">
            <div className="best-fruit-card__art">
              {bestFruitTier !== null ? (
                <FruitIcon tier={bestFruitTier} size={62} title={`Best fruit: ${fruitName(bestFruitTier)}`} />
              ) : (
                <span className="best-fruit-card__empty" aria-hidden="true">
                  ?
                </span>
              )}
            </div>
            <div className="best-fruit-card__copy">
              <span className="label">Best fruit</span>
              <strong>{bestFruitTier !== null ? fruitName(bestFruitTier) : 'Not yet'}</strong>
              <p>
                {bestFruitTier !== null
                  ? `${currentHud?.merges ?? 0} merge${currentHud?.merges === 1 ? '' : 's'} so far`
                  : 'Merge two of a kind to grow one.'}
              </p>
            </div>
          </section>

          <dl className="merge-mini-stats">
            <div>
              <dt>Dropped</dt>
              <dd>{currentHud?.dropped ?? 0}</dd>
            </div>
            <div>
              <dt>Merges</dt>
              <dd>{currentHud?.merges ?? 0}</dd>
            </div>
            <div>
              <dt>Top tier</dt>
              <dd>{bestFruitTier !== null ? `${bestFruitTier + 1}/${TIER_COUNT}` : '—'}</dd>
            </div>
          </dl>

          <button
            type="button"
            className="btn btn--ghost new-game-btn"
            onClick={requestRestart}
            disabled={!ready}
          >
            <Restart size={17} /> New game
          </button>
        </aside>

        {/* ---------------- Center: jar ---------------- */}
        <section className="merge-play-column" aria-label="Fruit Merge jar">
          <div className="merge-topbar">
            <div className="merge-next">
              <span className="merge-topbar__label">Up next</span>
              <FruitIcon
                tier={currentHud?.next ?? 0}
                size={44}
                title={`Next fruit: ${fruitName(currentHud?.next)}`}
              />
              <div className="merge-next__copy">
                <strong>{fruitName(currentHud?.next)}</strong>
                <span>Match it to grow</span>
              </div>
            </div>
            <p className="merge-hint">
              Aim, then click, tap or <kbd>Space</kbd>
            </p>
          </div>

          <div className="merge-stage">
            <canvas
              ref={canvasRef}
              className="merge-canvas"
              tabIndex={0}
              aria-label={`Fruit Merge jar. Keep the fruit below the limit line at height ${OVERFLOW_Y}. Use left and right arrow keys to aim and Space or Enter to drop.`}
              onPointerMove={handlePointerMove}
              onPointerDown={handlePointerDown}
              onPointerUp={(event) => finishPointer(event, false)}
              onPointerCancel={(event) => finishPointer(event, true)}
            />
            {status === 'loading' && (
              <div className="merge-overlay" role="status">
                <div className="stage-loader" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <p>Stocking the jar…</p>
              </div>
            )}
            {status === 'error' && (
              <div className="merge-overlay merge-overlay--error" role="alert">
                <div className="merge-error-card">
                  <p className="eyebrow">Couldn’t start Fruit Merge</p>
                  <h2>The jar didn’t fill.</h2>
                  <p>{errorMessage}</p>
                  <button
                    type="button"
                    className="btn btn--lime btn--lg"
                    onClick={() => window.location.reload()}
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
          </div>
          <p className="merge-footnote">
            Same fruit + same fruit = the next fruit up. Two watermelons pop for a big bonus.
          </p>
        </section>

        {/* ---------------- Right: rules + ladder ---------------- */}
        <aside className="merge-rules-column" aria-label="How to play and fruit ladder">
          <section className="merge-rules-card">
            <p className="eyebrow">How to play</p>
            <h2>
              Drop. Match.
              <br />
              Merge.
            </h2>
            <ol className="merge-rules-list">
              <li>
                <span className="rule-num">1</span>
                <div>
                  <strong>Aim &amp; drop</strong>
                  <p>Move over the jar and click, tap, or press Space to release the fruit.</p>
                </div>
              </li>
              <li>
                <span className="rule-num">2</span>
                <div>
                  <strong>Pair identical fruit</strong>
                  <p>When two of the same fruit touch, they merge into the next size up.</p>
                </div>
              </li>
              <li>
                <span className="rule-num">3</span>
                <div>
                  <strong>Mind the limit line</strong>
                  <p>If fruit rests above the line for too long, the jar overflows.</p>
                </div>
              </li>
            </ol>
          </section>

          <section className="merge-ladder-card">
            <div className="merge-ladder-card__head">
              <h3>The fruit ladder</h3>
              <span>2 → next</span>
            </div>
            <ol className="merge-ladder">
              {FRUITS.map((fruit, tier) => (
                <li
                  key={fruit.name}
                  className={`merge-ladder__item ${
                    bestFruitTier !== null && tier === bestFruitTier ? 'is-best' : ''
                  } ${bestFruitTier !== null && tier < bestFruitTier ? 'is-reached' : ''}`}
                >
                  <FruitIcon tier={tier} size={30} />
                  <span>{fruit.name}</span>
                </li>
              ))}
            </ol>
            <p className="merge-ladder-card__note">
              Merging pays more as fruit grows. The two largest watermelons vanish for +1,000.
            </p>
          </section>
        </aside>
      </main>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {/* ---------------- Dialogs ---------------- */}
      {showHelp && (
        <Dialog labelledBy="merge-help-title" onClose={() => setShowHelp(false)} className="modal--help">
          <div className="modal__head">
            <div>
              <p className="eyebrow">How to play</p>
              <h2 id="merge-help-title">Drop. Match. Merge.</h2>
            </div>
            <button
              type="button"
              className="icon-btn modal__close"
              onClick={() => setShowHelp(false)}
              aria-label="Close how to play"
            >
              <Close />
            </button>
          </div>

          <div className="help-steps">
            <article className="help-step">
              <span className="help-step__icon help-step__icon--lime">
                <Play size={21} />
              </span>
              <h3>1 · Aim &amp; drop</h3>
              <p>
                Slide the pointer across the jar, or use the left/right arrow keys, then click, tap
                or press Space/Enter. The little fruit on top is always the next one from your
                basket below the jar.
              </p>
            </article>
            <article className="help-step">
              <span className="help-step__icon help-step__icon--coral">
                <Sparkle size={21} />
              </span>
              <h3>2 · Match pairs</h3>
              <p>
                Only the three smallest fruits are dropped (Cherry, Strawberry, Grape). When two
                identical fruits touch they become the next fruit up the ladder — keep chaining
                matches to reach the Watermelon.
              </p>
            </article>
            <article className="help-step">
              <span className="help-step__icon help-step__icon--blue">
                <Trophy size={21} />
              </span>
              <h3>3 · Stay below the line</h3>
              <p>
                Bigger merges pay more points, and two Watermelons pop for a 1,000 point bonus. If
                fruit sits above the limit line for about 2.5 seconds, the round ends.
              </p>
            </article>
          </div>

          <div className="merge-help-ladder" aria-label="Fruit merge order">
            {FRUITS.map((fruit, tier) => (
              <span className="merge-help-ladder__step" key={fruit.name}>
                <FruitIcon tier={tier} size={34} />
                <small>{fruit.name}</small>
              </span>
            ))}
          </div>

          <div className="modal__actions">
            <button
              type="button"
              className="btn btn--lime btn--lg"
              onClick={() => setShowHelp(false)}
              data-autofocus
            >
              <Play size={17} /> Got it
            </button>
            <span className="modal__hint">
              Keyboard: ← → aim, Space/Enter drop, Esc re-centres the fruit.
            </span>
          </div>
        </Dialog>
      )}

      {showRestartConfirm && (
        <Dialog
          labelledBy="merge-restart-title"
          onClose={() => setShowRestartConfirm(false)}
          className="modal--confirm"
        >
          <div className="modal__head">
            <div>
              <p className="eyebrow">Fresh jar</p>
              <h2 id="merge-restart-title">Start over?</h2>
            </div>
            <button
              type="button"
              className="icon-btn modal__close"
              onClick={() => setShowRestartConfirm(false)}
              aria-label="Close"
            >
              <Close />
            </button>
          </div>
          <p className="modal__copy">
            The jar will be emptied and your score of{' '}
            <strong>{formatScore(currentHud?.score ?? 0)}</strong> cleared. Your best score stays
            safe.
          </p>
          <div className="modal__actions">
            <button type="button" className="btn btn--lime btn--lg" onClick={resetGame} data-autofocus>
              <Restart size={17} /> New game
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--lg"
              onClick={() => setShowRestartConfirm(false)}
            >
              Keep playing
            </button>
          </div>
        </Dialog>
      )}

      {showGameOver && currentHud && (
        <Dialog labelledBy="merge-gameover-title" className="modal--gameover">
          <div className="gameover__burst" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <p className="eyebrow">Jar full</p>
          <h2 id="merge-gameover-title">
            So close.
            <br />
            <span>One more jar?</span>
          </h2>

          {isGameOverBest ? (
            <div className="new-best">
              <Sparkle size={17} /> New personal best!
            </div>
          ) : matchedBest ? (
            <div className="matched-best">
              <Trophy size={16} /> You matched your best!
            </div>
          ) : (
            <p className="gameover__sub">
              Your best is <strong>{formatScore(displayBest)}</strong>. Think you can catch it?
            </p>
          )}

          <div className="gameover__score">
            <span>Final score</span>
            <strong>{formatScore(currentHud.score)}</strong>
          </div>

          <dl className="gameover__stats">
            <div>
              <dt>Dropped</dt>
              <dd>{currentHud.dropped}</dd>
            </div>
            <div>
              <dt>Merges</dt>
              <dd>{currentHud.merges}</dd>
            </div>
            <div>
              <dt>Best fruit</dt>
              <dd>{bestFruitTier !== null ? fruitName(bestFruitTier) : '—'}</dd>
            </div>
            <div>
              <dt>Tier</dt>
              <dd>{bestFruitTier !== null ? `${bestFruitTier + 1}/${TIER_COUNT}` : '—'}</dd>
            </div>
          </dl>

          <div className="modal__actions modal__actions--center">
            <button type="button" className="btn btn--lime btn--lg" onClick={resetGame} data-autofocus>
              <Restart size={17} /> Play again
            </button>
            <button type="button" className="btn btn--ghost btn--lg" onClick={onExit}>
              Back to arcade
            </button>
          </div>
        </Dialog>
      )}

      {devMode && status === 'ready' && physicsOpen && engineRef.current && (
        <PhysicsDevPanel
          engine={engineRef.current}
          autoDrop={autoDrop}
          onToggleAutoDrop={toggleAutoDrop}
          onResetJar={resetGame}
          onClose={() => setPhysicsOpen(false)}
        />
      )}
      {devMode && status === 'ready' && !physicsOpen && (
        <button
          type="button"
          className="physics-reopen"
          onClick={() => setPhysicsOpen(true)}
        >
          Physics
        </button>
      )}
    </div>
  );
}
