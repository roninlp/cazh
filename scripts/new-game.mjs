#!/usr/bin/env bun
/**
 * Scaffold a new casual game for the cazh shelf.
 *
 *   bun run new:game word-hop
 *   bun run new:game word-hop --title "Word Hop"
 *
 * Creates:
 *   src/games/<slug>/index.ts   game manifest (auto-discovered by the shelf)
 *   src/games/<slug>/Game.tsx   placeholder screen to replace
 *   src/games/<slug>/Cover.tsx  shelf art to make your own
 *   src/games/<slug>/game.css   styles scoped to the game
 *   engine/<slug>/              tiny Blood -> WASM starter engine
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = new Map();
const positional = [];
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--title' || arg === '-t') {
    flags.set('title', args[i + 1] ?? '');
    i += 1;
  } else if (arg === '--help' || arg === '-h') {
    flags.set('help', 'true');
  } else {
    positional.push(arg);
  }
}

if (flags.has('help') || positional.length === 0) {
  console.log(`Usage: bun run new:game <slug> [--title "Game Title"]

  <slug>   lowercase letters, digits and hyphens (e.g. word-hop)
`);
  process.exit(positional.length === 0 && !flags.has('help') ? 1 : 0);
}

const slug = positional[0].toLowerCase();
if (!/^[a-z][a-z0-9-]*$/.test(slug)) {
  console.error('Slug must start with a letter and contain only lowercase letters, digits and hyphens.');
  process.exit(1);
}

const gameDir = join(root, 'src', 'games', slug);
const engineDir = join(root, 'engine', slug);
if (existsSync(gameDir) || existsSync(engineDir)) {
  console.error(`A game or engine already exists at "${slug}". Pick another slug or edit it directly.`);
  process.exit(1);
}

const title =
  (flags.get('title') || '').trim() ||
  slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
// JSON.stringify gives a safe JS string literal; inside JSX we emit it as an expression
// container so apostrophes, angle brackets and braces can never break generated TSX.
const titleLiteral = JSON.stringify(title);
const jsxTitle = `{${titleLiteral}}`;
const snake = slug.replace(/-/g, '_');
const enginePackage = `${snake}_engine`;
const exportPrefix = `cazh_${snake}`;

mkdirSync(gameDir, { recursive: true });
mkdirSync(engineDir, { recursive: true });

writeFileSync(
  join(engineDir, 'package.blood'),
  `Package {
    name: "${enginePackage}"
    version: "0.1.0"
    entry: "${enginePackage}.main"
    ffi: Ffi { symbols: ["${exportPrefix}_*"] }
}
`,
);

writeFileSync(
  join(engineDir, `${snake}_engine.blood`),
  `namespace ${enginePackage}

// Starter export. Replace this with your game's state and rules.
// The browser loads the compiled engine from public/engines/${slug}.wasm.
@export("${exportPrefix}_score")
pub fn score(base: u32) -> u32 {
    base + 1
}

pub fn main() -> u8 {
    0
}

test "starter engine scores a point" {
    assert score(1) == 2
}
`,
);

writeFileSync(
  join(gameDir, 'game.css'),
  `.game-${slug}-page {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 24px 28px;
  background:
    radial-gradient(60% 45% at 50% 0%, rgba(124, 155, 255, 0.1), transparent 70%),
    var(--ink);
}

.game-${slug}-card {
  width: min(640px, 100%);
  margin: auto;
  padding: clamp(26px, 5vw, 44px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
  border-radius: 28px;
  border: 1px solid var(--line);
  background: linear-gradient(165deg, #231f30, #15121c 76%);
  box-shadow: var(--shadow-lift);
}

.game-${slug}-card .eyebrow {
  color: var(--lime);
}

.game-${slug}-card h1 {
  font-family: var(--font-display);
  font-size: clamp(44px, 7vw, 74px);
  font-weight: 790;
  line-height: 0.95;
  letter-spacing: -0.05em;
}

.game-${slug}-card p:not(.eyebrow) {
  max-width: 46ch;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.7;
}

.game-${slug}-card code {
  color: var(--lime);
  font-family: var(--font-mono);
  font-size: 0.88em;
}

.game-${slug}-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  min-height: 270px;
  padding: 28px;
  overflow: hidden;
  border-radius: 28px;
  border: 1px solid rgba(246, 239, 228, 0.14);
  background:
    radial-gradient(60% 70% at 80% 15%, rgba(124, 155, 255, 0.32), transparent 65%),
    radial-gradient(60% 70% at 10% 100%, rgba(216, 243, 106, 0.2), transparent 65%),
    #1a1724;
}

.game-${slug}-cover--card {
  min-height: 230px;
}

.game-${slug}-cover--mini {
  min-height: 172px;
  padding: 18px;
  border-radius: 22px;
}

.game-${slug}-cover__title {
  font-family: var(--font-display);
  font-size: clamp(34px, 4vw, 50px);
  font-weight: 800;
  line-height: 0.95;
  letter-spacing: -0.05em;
  text-align: center;
  color: var(--cream);
}

.game-${slug}-cover--mini .game-${slug}-cover__title {
  font-size: 27px;
}
`,
);

writeFileSync(
  join(gameDir, 'Cover.tsx'),
  `import type { CoverVariant } from '../../platform/types';
import './game.css';

export function ${toPascal(slug)}Cover({ variant }: { variant: CoverVariant }) {
  return (
    <div className={\`game-${slug}-cover game-${slug}-cover--\${variant}\`} aria-hidden="true">
      <span className="game-${slug}-cover__title">${jsxTitle}</span>
    </div>
  );
}
`,
);

writeFileSync(
  join(gameDir, 'Game.tsx'),
  `import type { GameProps } from '../../platform/types';
import { Brand } from '../../platform/Brand';
import { ArrowLeft } from '../../platform/icons';
import './game.css';

export function ${toPascal(slug)}Screen({ onExit }: GameProps) {
  return (
    <div className="game-${slug}-page">
      <Brand href="#/" />
      <main className="game-${slug}-card">
        <p className="eyebrow">Fresh on the shelf</p>
        <h1>${jsxTitle}</h1>
        <p>
          Your game starts here. Build its screen in <code>src/games/${slug}/Game.tsx</code>, wire its
          Blood engine from <code>public/engines/${slug}.wasm</code>, then give it a real cover.
        </p>
        <button type="button" className="btn btn--lime btn--lg" onClick={onExit}>
          <ArrowLeft size={18} /> Back to the arcade
        </button>
      </main>
    </div>
  );
}
`,
);

writeFileSync(
  join(gameDir, 'index.ts'),
  `import type { GameDefinition } from '../../platform/types';
import { ${toPascal(slug)}Cover } from './Cover';

const game: GameDefinition = {
  id: '${slug}',
  title: ${titleLiteral},
  tagline: 'A brand-new cazh game in the making.',
  description: 'Replace this copy in src/games/${slug}/index.ts.',
  genre: 'Casual',
  duration: '~2 min',
  tags: ['New'],
  accent: '#7c9bff',
  order: 10,
  bestKey: 'cazh:${slug}:best',
  status: 'live',
  loadComponent: () => import('./Game').then((module) => ({ default: module.${toPascal(slug)}Screen })),
  Cover: ${toPascal(slug)}Cover,
};

export default game;
`,
);

console.log(`\n✓ Scaffolded "${title}" (${slug}).\n`);
console.log('Next steps:');
console.log(`  1. Engine rules     engine/${slug}/${snake}_engine.blood`);
console.log(`  2. Game screen      src/games/${slug}/Game.tsx`);
console.log(`  3. Shelf manifest   src/games/${slug}/index.ts (edit tagline, order, accent…)`);
console.log('  4. Build + play:');
console.log('       bun run engine:build');
console.log('       bun run dev\n');
console.log('It is already live on the shelf at #/play/' + slug + '.');

function toPascal(value) {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
