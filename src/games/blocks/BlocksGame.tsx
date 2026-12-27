import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { GameProps } from '../../platform/types';
import { Brand } from '../../platform/Brand';
import {
  Close,
  Flame,
  HelpCircle,
  Play,
  Restart,
  SoundToggle,
  Sparkle,
  Tiles,
  Trophy,
} from '../../platform/icons';
import { formatScore, getBest, getSoundEnabled, setBest, setSoundEnabled } from '../../platform/storage';
import { BlocksSound } from './audio';
import {
  BlocksEngine,
  BOARD_SIZE,
  canPlaceOnBoard,
  pieceCellIndexes,
  previewMatches,
  seedFromLocation,
  type GameSnapshot,
  type MatchPreview,
  type PlaceOutcome,
  type RackPiece,
} from './engine';
import { blockColor } from './palette';
import { BoardRenderer, type ClearCell } from './renderer';
import './cover.css';
import './blocks.css';

const BEST_KEY = 'cazh:blocks:best';
const GAME_OVER_DELAY = 820;
const KEY_DELTAS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

interface HoverState {
  row: number;
  col: number;
  valid: boolean;
  slot: number;
  matchKey: string;
  matchUnits: number;
}

function placementStatus(valid: boolean, matchUnits: number): string {
  if (!valid) return 'That spot is blocked.';
  if (matchUnits <= 0) return 'Ready to place.';
  return `Ready to place — clears ${matchUnits} ${matchUnits === 1 ? 'match' : 'matches'}.`;
}

interface DragState {
  slot: number;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  wasActive: boolean;
}

interface Flash {
  id: number;
  gain: number;
  units: number;
  streak: number;
  comboBonus: number;
  streakBonus: number;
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

function Dialog({
  children,
  onClose,
  labelledBy,
  className = '',
}: {
  children: ReactNode;
  onClose?: () => void;
  labelledBy: string;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  // Keep keyboard focus inside the open dialog and restore it when the dialog closes.
  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);

    const preferred = node.querySelector<HTMLElement>('[data-autofocus]');
    (preferred ?? focusable()[0] ?? node).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        node.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !node.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    node.addEventListener('keydown', onKeyDown);
    return () => {
      node.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (onClose && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}

function TrayPiece({ piece }: { piece: RackPiece }) {
  const color = blockColor(piece.color);
  const style = {
    gridTemplateColumns: `repeat(${piece.width}, var(--unit))`,
    '--tile-color': color.hex,
    '--tile-light': color.light,
    '--tile-dark': color.dark,
  } as CSSProperties;
  const filled = new Set(piece.cells.map((cell) => cell.dy * piece.width + cell.dx));
  const span = Math.max(piece.width, piece.height);
  const spanClass = span >= 5 ? 'is-span5' : span === 4 ? 'is-span4' : '';

  return (
    <span className={`tray-piece ${spanClass}`} style={style} aria-hidden="true">
      {Array.from({ length: piece.width * piece.height }, (_, index) => (
        <span
          key={index}
          className={`tray-tile ${filled.has(index) ? '' : 'is-blank'}`}
        />
      ))}
    </span>
  );
}

function ScoringList() {
  return (
    <ul className="scoring-list">
      <li>
        <span>Each tile placed</span>
        <b>+1</b>
      </li>
      <li>
        <span>Each tile cleared</span>
        <b>+10</b>
      </li>
      <li>
        <span>Each line or 3×3 box</span>
        <b>+100</b>
      </li>
      <li>
        <span>Combo (n clears at once)</span>
        <b>+50 × n × (n − 1)</b>
      </li>
      <li>
        <span>Streak (back-to-back)</span>
        <b>+100 × (n − 1)</b>
      </li>
    </ul>
  );
}

export function BlocksGame({ onExit }: GameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const engineRef = useRef<BlocksEngine | null>(null);
  const rendererRef = useRef<BoardRenderer | null>(null);
  const soundRef = useRef<BlocksSound | null>(null);
  const snapRef = useRef<GameSnapshot | null>(null);
  const boardRef = useRef<number[]>(Array(81).fill(0));
  const rackRef = useRef<Array<RackPiece | null>>([null, null, null]);
  const activeSlotRef = useRef<number | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const hoverRef = useRef<HoverState | null>(null);
  const kbdAnchorRef = useRef<{ row: number; col: number } | null>(null);
  const bestRef = useRef(0);
  const initialBestRef = useRef(0);
  const seedRef = useRef<number | undefined>(seedFromLocation());
  const flashIdRef = useRef(0);
  const gameOverTimerRef = useRef<number | undefined>(undefined);
  const rackChimeTimerRef = useRef<number | undefined>(undefined);

  if (!soundRef.current) soundRef.current = new BlocksSound(getSoundEnabled());

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [best, setBestState] = useState(0);
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [rackKey, setRackKey] = useState(0);
  const [showGameOver, setShowGameOver] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const [soundOn, setSoundOn] = useState(() => getSoundEnabled());
  const [announcement, setAnnouncement] = useState('');

  const displayScore = useCountUp(snap?.score ?? 0);

  const syncActive = useCallback((slot: number | null) => {
    activeSlotRef.current = slot;
    if (slot === null) kbdAnchorRef.current = null;
    setActiveSlot(slot);
  }, []);

  const publishMatchPreview = useCallback((preview: MatchPreview | null, colorId = 1) => {
    const active = preview && preview.units > 0 ? preview : null;
    rendererRef.current?.setMatchPreview(active, colorId);
    const stage = stageRef.current;
    if (!stage) return;
    if (active) {
      stage.dataset.matchPreview = String(active.units);
      stage.dataset.matchRows = String(active.rowsMask);
      stage.dataset.matchCols = String(active.colsMask);
      stage.dataset.matchBoxes = String(active.boxesMask);
    } else {
      delete stage.dataset.matchPreview;
      delete stage.dataset.matchRows;
      delete stage.dataset.matchCols;
      delete stage.dataset.matchBoxes;
    }
  }, []);

  const clearHover = useCallback(() => {
    hoverRef.current = null;
    rendererRef.current?.setGhost(null);
    publishMatchPreview(null);
  }, [publishMatchPreview]);

  // Boot the Blood engine and the Three/Baku scene together, once.
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        const canvas = canvasRef.current;
        const stage = stageRef.current;
        if (!canvas || !stage) throw new Error('The game stage is not mounted.');
        const [engine, renderer] = await Promise.all([
          BlocksEngine.load(),
          BoardRenderer.create(canvas, stage),
        ]);
        if (cancelled) {
          renderer.dispose();
          engine.dispose();
          return;
        }
        engineRef.current = engine;
        rendererRef.current = renderer;

        const storedBest = getBest(BEST_KEY);
        bestRef.current = storedBest;
        initialBestRef.current = storedBest;
        setBestState(storedBest);

        engine.reset(seedRef.current);
        const initial = engine.snapshot();
        snapRef.current = initial;
        boardRef.current = initial.board;
        rackRef.current = initial.rack;
        renderer.setBoard(initial.board, { immediate: true });
        setSnap(initial);
        setStatus('ready');
      } catch (error) {
        if (cancelled) return;
        console.error('[cazh] Blocks failed to start', error);
        setErrorMessage(
          error instanceof Error ? error.message : 'Blocks could not start in this browser.',
        );
        setStatus('error');
      }
    };

    void boot();

    return () => {
      cancelled = true;
      window.clearTimeout(gameOverTimerRef.current);
      window.clearTimeout(rackChimeTimerRef.current);
      rendererRef.current?.dispose();
      rendererRef.current = null;
      engineRef.current?.dispose();
      engineRef.current = null;
      soundRef.current?.dispose();
    };
  }, []);

  // Lock page scroll behind dialogs.
  useEffect(() => {
    if (!showHelp && !showRestartConfirm && !showGameOver) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [showHelp, showRestartConfirm, showGameOver]);

  const deselect = useCallback(() => {
    if (activeSlotRef.current === null) return;
    syncActive(null);
    dragRef.current = null;
    clearHover();
    soundRef.current?.deselect();
  }, [clearHover, syncActive]);

  // Escape closes dialogs, or puts the selected piece back.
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
      if (!showGameOver && activeSlotRef.current !== null) deselect();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHelp, showRestartConfirm, showGameOver, deselect]);

  const updateHover = useCallback((slot: number | null, clientX: number, clientY: number) => {
    const renderer = rendererRef.current;
    const stage = stageRef.current;
    const piece = slot === null ? null : rackRef.current[slot];
    const current = snapRef.current;
    if (!renderer || !stage || slot === null || !piece || !current || current.gameOver) {
      hoverRef.current = null;
      renderer?.setGhost(null);
      publishMatchPreview(null);
      return;
    }

    const rect = stage.getBoundingClientRect();
    const inside =
      clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    if (!inside) {
      hoverRef.current = null;
      renderer.setGhost(null);
      publishMatchPreview(null);
      return;
    }

    const anchor = renderer.pickAnchor(clientX, clientY, piece.width, piece.height);
    if (!anchor) {
      hoverRef.current = null;
      renderer.setGhost(null);
      publishMatchPreview(null);
      return;
    }

    // Hovering near an edge should still show the piece at the nearest legal anchor
    // instead of dropping the ghost. Clamp the top-left anchor so the whole bounding box
    // stays on the board; overlap is still checked below and shown as a blocked ghost.
    const row = Math.min(BOARD_SIZE - piece.height, Math.max(0, anchor.row));
    const col = Math.min(BOARD_SIZE - piece.width, Math.max(0, anchor.col));

    const valid = canPlaceOnBoard(piece, row, col, boardRef.current);
    const preview = valid ? previewMatches(piece, row, col, boardRef.current) : null;
    const matchUnits = preview?.units ?? 0;
    const matchKey =
      preview && preview.units > 0
        ? `${preview.rowsMask}:${preview.colsMask}:${preview.boxesMask}`
        : '';
    const previous = hoverRef.current;
    if (
      !previous ||
      previous.row !== row ||
      previous.col !== col ||
      previous.valid !== valid ||
      previous.slot !== slot ||
      previous.matchKey !== matchKey
    ) {
      renderer.setGhost({
        cells: piece.cells,
        anchorRow: row,
        anchorCol: col,
        color: piece.color,
        valid,
      });
      publishMatchPreview(preview, piece.color);
    }
    hoverRef.current = { row, col, valid, slot, matchKey, matchUnits };
    kbdAnchorRef.current = { row, col };
  }, [publishMatchPreview]);

  /** Render the keyboard/ghost preview at an anchor and return whether it fits. */
  const showGhostAt = useCallback((slot: number, row: number, col: number): boolean => {
    const renderer = rendererRef.current;
    const piece = rackRef.current[slot];
    if (!renderer || !piece) return false;
    const valid = canPlaceOnBoard(piece, row, col, boardRef.current);
    const preview = valid ? previewMatches(piece, row, col, boardRef.current) : null;
    const matchUnits = preview?.units ?? 0;
    const matchKey =
      preview && preview.units > 0
        ? `${preview.rowsMask}:${preview.colsMask}:${preview.boxesMask}`
        : '';
    const previous = hoverRef.current;
    if (
      !previous ||
      previous.row !== row ||
      previous.col !== col ||
      previous.valid !== valid ||
      previous.slot !== slot ||
      previous.matchKey !== matchKey
    ) {
      renderer.setGhost({
        cells: piece.cells,
        anchorRow: row,
        anchorCol: col,
        color: piece.color,
        valid,
      });
      publishMatchPreview(preview, piece.color);
    }
    hoverRef.current = { row, col, valid, slot, matchKey, matchUnits };
    return valid;
  }, [publishMatchPreview]);

  /**
   * Keyboard placement cursor: starts centred on the board and remembers the last position
   * for subsequent pieces. Anchors are clamped so the piece always stays in bounds.
   */
  const ensureKbdAnchor = useCallback(
    (slot: number): { row: number; col: number; valid: boolean; piece: RackPiece } | null => {
      const piece = rackRef.current[slot];
      if (!piece) return null;
      const maxRow = BOARD_SIZE - piece.height;
      const maxCol = BOARD_SIZE - piece.width;
      const prev = kbdAnchorRef.current;
      const row = prev ? Math.min(maxRow, Math.max(0, prev.row)) : Math.floor(maxRow / 2);
      const col = prev ? Math.min(maxCol, Math.max(0, prev.col)) : Math.floor(maxCol / 2);
      kbdAnchorRef.current = { row, col };
      const valid = showGhostAt(slot, row, col);
      return { row, col, valid, piece };
    },
    [showGhostAt],
  );

  const focusBoard = useCallback(() => {
    stageRef.current?.focus({ preventScroll: true });
  }, []);

  const applyBest = useCallback((score: number) => {
    if (score <= bestRef.current) return;
    bestRef.current = score;
    setBestState(score);
    setBest(BEST_KEY, score);
  }, []);

  const attemptPlace = useCallback(
    (slot: number, row: number, col: number) => {
      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const current = snapRef.current;
      const piece = rackRef.current[slot];
      if (!engine || !renderer || !current || !piece || current.gameOver) return;
      if (!canPlaceOnBoard(piece, row, col, boardRef.current)) {
        soundRef.current?.invalid();
        return;
      }

      const beforeBoard = boardRef.current.slice();
      const outcome: PlaceOutcome = engine.place(slot, row, col);
      if (!outcome.ok) {
        soundRef.current?.invalid();
        return;
      }

      // The piece has left the rack: drop every trace of the selection before updating the view.
      syncActive(null);
      dragRef.current = null;
      clearHover();

      const afterBoard = engine.board();
      const placedCells = pieceCellIndexes(piece, row, col);
      const cleared: ClearCell[] = outcome.clearedCells.map((index) => ({
        index,
        color: beforeBoard[index] || piece.color,
      }));

      renderer.setBoard(afterBoard, { spawnCells: placedCells });
      if (outcome.units > 0) {
        renderer.spawnClear(
          cleared,
          outcome.units,
          outcome.streak,
          outcome.rowsMask,
          outcome.colsMask,
          outcome.boxesMask,
        );
      }

      const next = engine.snapshot();
      snapRef.current = next;
      boardRef.current = next.board;
      rackRef.current = next.rack;
      setSnap(next);
      applyBest(next.score);

      if (outcome.units > 0) {
        flashIdRef.current += 1;
        setFlash({
          id: flashIdRef.current,
          gain: outcome.gain,
          units: outcome.units,
          streak: outcome.streak,
          comboBonus: outcome.comboBonus,
          streakBonus: outcome.streakBonus,
        });
        const bits = [`Scored ${outcome.gain} points.`];
        if (outcome.units >= 2) bits.push(`Combo, ${outcome.units} clears at once.`);
        if (outcome.streak >= 2) bits.push(`Streak ${outcome.streak}.`);
        setAnnouncement(bits.join(' '));
      } else {
        setFlash(null);
        setAnnouncement(`Placed. Score ${next.score}.`);
      }

      if (outcome.refilled) {
        setRackKey((key) => key + 1);
        window.clearTimeout(rackChimeTimerRef.current);
        rackChimeTimerRef.current = window.setTimeout(() => soundRef.current?.rack(), 230);
      }

      const sound = soundRef.current;
      if (outcome.units > 0) {
        sound?.clear(outcome.units, outcome.streak, outcome.comboBonus, outcome.streakBonus);
      } else {
        sound?.place();
      }

      if (outcome.gameOverNow) {
        window.clearTimeout(gameOverTimerRef.current);
        gameOverTimerRef.current = window.setTimeout(() => {
          setShowGameOver(true);
          if (next.score > 0 && next.score > initialBestRef.current) soundRef.current?.newBest();
          else soundRef.current?.gameOver();
        }, GAME_OVER_DELAY);
      }
    },
    [applyBest, clearHover, syncActive],
  );

  const resetGame = useCallback(() => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;

    window.clearTimeout(gameOverTimerRef.current);
    window.clearTimeout(rackChimeTimerRef.current);
    soundRef.current?.unlock();

    initialBestRef.current = bestRef.current;
    engine.reset();
    const fresh = engine.snapshot();
    snapRef.current = fresh;
    boardRef.current = fresh.board;
    rackRef.current = fresh.rack;

    syncActive(null);
    dragRef.current = null;
    hoverRef.current = null;
    renderer.clearEffects();
    renderer.setGhost(null);
    publishMatchPreview(null);
    renderer.setBoard(fresh.board, { immediate: true });

    setSnap(fresh);
    setShowGameOver(false);
    setShowRestartConfirm(false);
    setFlash(null);
    setRackKey((key) => key + 1);
    setAnnouncement('New game. Drag or tap a piece to place it.');
  }, [publishMatchPreview, syncActive]);

  const requestRestart = useCallback(() => {
    const current = snapRef.current;
    if (!current || status !== 'ready') return;
    if (current.moves > 0 && !current.gameOver) setShowRestartConfirm(true);
    else resetGame();
  }, [resetGame, status]);

  const toggleSound = useCallback(() => {
    setSoundOn((previous) => {
      const next = !previous;
      setSoundEnabled(next);
      soundRef.current?.setEnabled(next);
      if (next) soundRef.current?.clear(1, 1, 0, 0);
      return next;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Pointer + keyboard handlers
  // ---------------------------------------------------------------------------

  const handleTrayPointerDown = (slot: number, event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = snapRef.current;
    if (
      status !== 'ready' ||
      !current ||
      current.gameOver ||
      !rackRef.current[slot] ||
      (event.pointerType === 'mouse' && event.button !== 0)
    ) {
      return;
    }
    event.preventDefault();
    soundRef.current?.unlock();

    const wasActive = activeSlotRef.current === slot;
    kbdAnchorRef.current = null;
    syncActive(slot);
    dragRef.current = {
      slot,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      wasActive,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a nice-to-have; window-independent handlers still fire without it.
    }
    if (!wasActive) soundRef.current?.select();
  };

  const handleTrayPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved) {
      const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (distance > 6) drag.moved = true;
    }
    if (drag.moved) updateHover(activeSlotRef.current, event.clientX, event.clientY);
  };

  const endTrayDrag = (event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released by the browser.
    }
    dragRef.current = null;

    if (cancelled) {
      if (drag.moved) clearHover();
      return;
    }

    if (!drag.moved) {
      if (drag.wasActive) deselect();
      return;
    }

    // Dropped after dragging: place if the ghost is valid, otherwise keep/cancel sensibly.
    updateHover(activeSlotRef.current, event.clientX, event.clientY);
    const hover = hoverRef.current;
    if (hover && hover.valid && activeSlotRef.current !== null) {
      attemptPlace(activeSlotRef.current, hover.row, hover.col);
    } else if (!hover) {
      // Released outside the board: put the piece back.
      syncActive(null);
      clearHover();
      soundRef.current?.deselect();
    } else {
      // Over the board but blocked: leave it selected so the next spot is one small move away.
      soundRef.current?.invalid();
    }
  };

  const handleStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeSlotRef.current === null || dragRef.current) return;
    updateHover(activeSlotRef.current, event.clientX, event.clientY);
  };

  const handleStagePointerLeave = () => {
    if (dragRef.current) return;
    if (activeSlotRef.current !== null) clearHover();
  };

  const handleStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const slot = activeSlotRef.current;
    if (slot === null || dragRef.current) return;
    const current = snapRef.current;
    if (!current || current.gameOver) return;
    soundRef.current?.unlock();
    updateHover(slot, event.clientX, event.clientY);
    const hover = hoverRef.current;
    if (hover && hover.valid) {
      attemptPlace(slot, hover.row, hover.col);
    } else if (hover) {
      soundRef.current?.invalid();
    }
  };

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const slot = activeSlotRef.current;
    if (slot === null) return;
    const current = snapRef.current;
    const piece = rackRef.current[slot];
    if (!current || !piece || current.gameOver) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      deselect();
      return;
    }

    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      soundRef.current?.unlock();
      const cursor = ensureKbdAnchor(slot);
      if (cursor && cursor.valid) {
        attemptPlace(slot, cursor.row, cursor.col);
      } else {
        soundRef.current?.invalid();
      }
      return;
    }

    const delta = KEY_DELTAS[event.key];
    if (!delta) return;
    event.preventDefault();
    const cursor = ensureKbdAnchor(slot);
    if (!cursor) return;
    const row = Math.min(BOARD_SIZE - piece.height, Math.max(0, cursor.row + delta[0]));
    const col = Math.min(BOARD_SIZE - piece.width, Math.max(0, cursor.col + delta[1]));
    kbdAnchorRef.current = { row, col };
    const valid = showGhostAt(slot, row, col);
    setAnnouncement(
      `Row ${row + 1}, column ${col + 1}. ${placementStatus(valid, hoverRef.current?.matchUnits ?? 0)}`,
    );
  };

  const handleTrayKeyDown = (slot: number, event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    event.preventDefault();
    const current = snapRef.current;
    if (!current || current.gameOver || !rackRef.current[slot]) return;
    soundRef.current?.unlock();
    if (activeSlotRef.current === slot) {
      deselect();
    } else {
      kbdAnchorRef.current = null;
      syncActive(slot);
      soundRef.current?.select();
      focusBoard();
      const cursor = ensureKbdAnchor(slot);
      if (cursor) {
        setAnnouncement(
          `Piece ${slot + 1} selected at row ${cursor.row + 1}, column ${cursor.col + 1}. ` +
            `${placementStatus(cursor.valid, hoverRef.current?.matchUnits ?? 0)} Use the arrow keys to move, Enter to place, Escape to cancel.`,
        );
      }
    }
  };

  // Keyboard-only flow: 1, 2 or 3 picks a piece and hands the arrow keys to the board.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (showHelp || showRestartConfirm || showGameOver) return;
      if (event.key !== '1' && event.key !== '2' && event.key !== '3') return;
      const current = snapRef.current;
      if (!current || current.gameOver) return;
      const slot = Number(event.key) - 1;
      if (!rackRef.current[slot]) return;
      event.preventDefault();
      soundRef.current?.unlock();
      kbdAnchorRef.current = null;
      syncActive(slot);
      soundRef.current?.select();
      focusBoard();
      const cursor = ensureKbdAnchor(slot);
      if (cursor) {
        setAnnouncement(
          `Piece ${slot + 1} selected at row ${cursor.row + 1}, column ${cursor.col + 1}. ` +
            `${placementStatus(cursor.valid, hoverRef.current?.matchUnits ?? 0)} Use the arrow keys to move, Enter to place, Escape to cancel.`,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHelp, showRestartConfirm, showGameOver, ensureKbdAnchor, focusBoard, syncActive]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const ready = status === 'ready' && snap !== null;
  const currentSnap = snap;
  const isNewBestNow = Boolean(
    currentSnap &&
      currentSnap.moves > 0 &&
      initialBestRef.current > 0 &&
      currentSnap.score > initialBestRef.current,
  );
  const displayBest = Math.max(best, currentSnap?.score ?? 0);
  const isGameOverBest = Boolean(
    currentSnap &&
      currentSnap.score > 0 &&
      (initialBestRef.current === 0 || currentSnap.score > initialBestRef.current),
  );
  const matchedBest = Boolean(
    currentSnap &&
      currentSnap.score > 0 &&
      initialBestRef.current > 0 &&
      currentSnap.score === initialBestRef.current,
  );
  const streakHot = (currentSnap?.streak ?? 0) >= 2;
  const rackHint = activeSlot !== null
    ? 'Now pick a spot on the board.'
    : 'Drag onto the board — or tap a piece, then a square.';

  return (
    <div className={`blocks-page ${activeSlot !== null ? 'has-active' : ''}`}>
      <div className="blocks-page__glow blocks-page__glow--one" aria-hidden="true" />
      <div className="blocks-page__glow blocks-page__glow--two" aria-hidden="true" />

      <header className="game-header">
        <div className="game-header__inner">
          <div className="game-header__left">
            <Brand href="#/" small />
            <span className="game-header__divider" aria-hidden="true" />
            <h1 className="game-header__game">Blocks</h1>
            <span className="game-header__tag">Puzzle · 9×9</span>
          </div>
          <div className="game-header__right">
            <button
              type="button"
              className="header-link"
              onClick={() => setShowHelp(true)}
            >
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

      <main className="blocks-layout">
        {/* ---------------- Left: stats ---------------- */}
        <aside className="stat-column" aria-label="Game stats">
          <section className="score-card" aria-label="Score">
            <div className="score-card__top">
              <span className="label">Score</span>
              {isNewBestNow && (
                <span className="score-card__badge">
                  <Sparkle size={13} /> New best
                </span>
              )}
            </div>
            <div
              className={`score-card__value ${formatScore(displayScore).length > 7 ? 'is-long' : ''}`}
            >
              {formatScore(displayScore)}
            </div>
            <div className="score-card__foot">
              <Trophy size={15} />
              <span>Best</span>
              <strong>{formatScore(displayBest)}</strong>
            </div>
          </section>

          <section className={`streak-card ${streakHot ? 'is-hot' : ''}`} aria-label="Streak">
            <div className="streak-card__head">
              <span className="streak-card__icon">
                <Flame size={20} />
              </span>
              <span className="label">Streak</span>
            </div>
            <div className="streak-card__value">
              {(currentSnap?.streak ?? 0) > 0 ? `×${currentSnap?.streak}` : '—'}
            </div>
            <p>
              {streakHot
                ? `${currentSnap?.streak} clears back to back. Keep it going.`
                : currentSnap?.streak === 1
                  ? 'Clear again next move to start a streak.'
                  : 'Clear on back-to-back moves to earn bonus points.'}
            </p>
          </section>

          <dl className="mini-stats">
            <div>
              <dt>Moves</dt>
              <dd>{currentSnap?.moves ?? 0}</dd>
            </div>
            <div>
              <dt>Best combo</dt>
              <dd>{(currentSnap?.bestCombo ?? 0) >= 2 ? `×${currentSnap?.bestCombo}` : '—'}</dd>
            </div>
            <div>
              <dt>Clears</dt>
              <dd>{currentSnap?.totalUnits ?? 0}</dd>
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

        {/* ---------------- Center: board + rack ---------------- */}
        <section className="play-column" aria-label="Blocks board">
          <div
            ref={stageRef}
            className="board-stage"
            tabIndex={0}
            role="group"
            aria-label="Blocks board. Press 1, 2 or 3 to pick a piece, use the arrow keys to move the preview, press Enter or Space to place it, and Escape to cancel."
            onKeyDown={handleStageKeyDown}
            onPointerMove={handleStagePointerMove}
            onPointerLeave={handleStagePointerLeave}
            onPointerUp={handleStagePointerUp}
          >
            <div className="board-stage__ring" aria-hidden="true" />
            <canvas
              ref={canvasRef}
              className="board-canvas"
              role="img"
              aria-label="A 9 by 9 block board arranged as nine 3 by 3 boxes."
            />

            {flash && (
              <div className="score-pop" key={flash.id} aria-hidden="true">
                <span className="score-pop__gain">+{formatScore(flash.gain)}</span>
                {(flash.units >= 2 || flash.streak >= 2) && (
                  <span className="score-pop__tags">
                    {flash.units >= 2 && (
                      <span className="pop-tag pop-tag--combo">Combo ×{flash.units}</span>
                    )}
                    {flash.streak >= 2 && (
                      <span className="pop-tag pop-tag--streak">Streak ×{flash.streak}</span>
                    )}
                  </span>
                )}
              </div>
            )}

            {status === 'loading' && (
              <div className="stage-overlay" role="status">
                <div className="stage-loader" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <p>Setting the table…</p>
              </div>
            )}

            {status === 'error' && (
              <div className="stage-overlay stage-overlay--error" role="alert">
                <div className="stage-error-card">
                  <p className="eyebrow">Couldn’t start Blocks</p>
                  <h2>The table didn’t set.</h2>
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

          <div className="rack" aria-label="Your pieces">
            <div className="rack__head">
              <span className="rack__label">Your pieces</span>
              <span className="rack__hint">{ready ? rackHint : 'Three pieces, every turn.'}</span>
            </div>
            <div className="rack__tray">
              {[0, 1, 2].map((slot) => {
                const piece = currentSnap?.rack[slot] ?? null;
                const disabled = !ready || !piece || Boolean(currentSnap?.gameOver);
                const dragging = activeSlot === slot && dragRef.current?.moved === true;
                return (
                  <button
                    key={`${slot}-${rackKey}`}
                    type="button"
                    className={[
                      'tray-slot',
                      piece ? 'has-piece' : 'is-empty',
                      activeSlot === slot ? 'is-active' : '',
                      dragging ? 'is-dragging' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    disabled={disabled}
                    aria-label={
                      piece
                        ? `Piece ${slot + 1}: ${blockColor(piece.color).name}, ${piece.cells.length} blocks. Select to place.`
                        : `Piece ${slot + 1}: used`
                    }
                    aria-pressed={piece ? activeSlot === slot : undefined}
                    onPointerDown={(event) => handleTrayPointerDown(slot, event)}
                    onPointerMove={handleTrayPointerMove}
                    onPointerUp={(event) => endTrayDrag(event, false)}
                    onPointerCancel={(event) => endTrayDrag(event, true)}
                    onKeyDown={(event) => handleTrayKeyDown(slot, event)}
                  >
                    {piece ? (
                      <TrayPiece piece={piece} />
                    ) : (
                      <span className="tray-empty" aria-hidden="true">
                        <span />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------------- Right: rules ---------------- */}
        <aside className="rules-column" aria-label="How to play and scoring">
          <section className="rules-card">
            <p className="eyebrow">How to play</p>
            <h2>
              Clear a line.
              <br />
              Chase the chain.
            </h2>
            <ol className="rules-list">
              <li>
                <span className="rule-num">1</span>
                <div>
                  <strong>Place a piece</strong>
                  <p>Fit any of your three pieces onto empty tiles.</p>
                </div>
              </li>
              <li>
                <span className="rule-num">2</span>
                <div>
                  <strong>Fill a unit</strong>
                  <p>Complete a whole row, column or 3×3 box to shatter it.</p>
                </div>
              </li>
              <li>
                <span className="rule-num">3</span>
                <div>
                  <strong>Chain it</strong>
                  <p>Clear several at once for a combo. Clear again next move to build a streak.</p>
                </div>
              </li>
            </ol>
          </section>

          <section className="scoring-card">
            <div className="scoring-card__head">
              <Tiles size={17} />
              <h3>Scoring</h3>
            </div>
            <ScoringList />
          </section>
        </aside>
      </main>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {/* ---------------- Dialogs ---------------- */}
      {showHelp && (
        <Dialog labelledBy="help-title" onClose={() => setShowHelp(false)} className="modal--help">
          <div className="modal__head">
            <div>
              <p className="eyebrow">How to play</p>
              <h2 id="help-title">Clear a line. Chase the chain.</h2>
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
                <Tiles size={22} />
              </span>
              <h3>1 · Pick &amp; place</h3>
              <p>
                You always have three shapes. Drag one onto the 9×9 board, or tap a piece and then
                tap a square. Pieces can’t overlap or hang off the edge.
              </p>
            </article>
            <article className="help-step">
              <span className="help-step__icon help-step__icon--coral">
                <Sparkle size={22} />
              </span>
              <h3>2 · Fill to shatter</h3>
              <p>
                Complete any full row, full column, or 3×3 box. Every tile in it shatters and
                drops away. A shape can finish several units at once.
              </p>
            </article>
            <article className="help-step">
              <span className="help-step__icon help-step__icon--blue">
                <Flame size={22} />
              </span>
              <h3>3 · Chain the good stuff</h3>
              <p>
                <strong>Combo:</strong> clear two or more units with one placement. <strong>Streak:</strong>{' '}
                clear on consecutive placements. Both pay extra. A placement without a clear resets
                your streak.
              </p>
            </article>
          </div>

          <div className="help-scoring">
            <h3>How points add up</h3>
            <ScoringList />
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
              Keyboard: press 1–3 to pick a piece, arrows to move, Enter to place, Esc to cancel.
            </span>
          </div>
        </Dialog>
      )}

      {showRestartConfirm && (
        <Dialog
          labelledBy="restart-title"
          onClose={() => setShowRestartConfirm(false)}
          className="modal--confirm"
        >
          <div className="modal__head">
            <div>
              <p className="eyebrow">Fresh table</p>
              <h2 id="restart-title">Start over?</h2>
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
            Your current score of <strong>{formatScore(currentSnap?.score ?? 0)}</strong> and this
            board will be cleared. Your best score stays safe.
          </p>
          <div className="modal__actions">
            <button
              type="button"
              className="btn btn--lime btn--lg"
              onClick={resetGame}
              data-autofocus
            >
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

      {showGameOver && currentSnap && (
        <Dialog labelledBy="gameover-title" className="modal--gameover">
          <div className="gameover__burst" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <p className="eyebrow">Out of moves</p>
          <h2 id="gameover-title">
            Good run.
            <br />
            <span>One more?</span>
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
            <strong>{formatScore(currentSnap.score)}</strong>
          </div>

          <dl className="gameover__stats">
            <div>
              <dt>Moves</dt>
              <dd>{currentSnap.moves}</dd>
            </div>
            <div>
              <dt>Best combo</dt>
              <dd>{currentSnap.bestCombo >= 2 ? `×${currentSnap.bestCombo}` : '—'}</dd>
            </div>
            <div>
              <dt>Best streak</dt>
              <dd>{currentSnap.bestStreak > 0 ? `×${currentSnap.bestStreak}` : '—'}</dd>
            </div>
            <div>
              <dt>Clears</dt>
              <dd>{currentSnap.totalUnits}</dd>
            </div>
          </dl>

          <div className="modal__actions modal__actions--center">
            <button
              type="button"
              className="btn btn--lime btn--lg"
              onClick={resetGame}
              data-autofocus
            >
              <Restart size={17} /> Play again
            </button>
            <button type="button" className="btn btn--ghost btn--lg" onClick={onExit}>
              Back to arcade
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
