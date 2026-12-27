import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'new-game.mjs');
const tempDirs: string[] = [];

function makeScratchRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'cazh-new-game-'));
  tempDirs.push(root);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  copyFileSync(scriptPath, join(root, 'scripts', 'new-game.mjs'));
  return root;
}

function runGenerator(root: string, args: string[]): string {
  return execFileSync(process.execPath, [join(root, 'scripts', 'new-game.mjs'), ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('scripts/new-game.mjs', () => {
  it('scaffolds a lazy game module, cover, CSS and Blood engine package', () => {
    const root = makeScratchRepo();
    const output = runGenerator(root, ['word-hop', '--title', 'Word Hop']);
    expect(output).toContain('Scaffolded "Word Hop" (word-hop)');

    const gameDir = join(root, 'src', 'games', 'word-hop');
    const engineDir = join(root, 'engine', 'word-hop');
    for (const file of ['index.ts', 'Game.tsx', 'Cover.tsx', 'game.css']) {
      expect(existsSync(join(gameDir, file)), file).toBe(true);
    }
    expect(existsSync(join(engineDir, 'package.blood'))).toBe(true);
    expect(existsSync(join(engineDir, 'word_hop_engine.blood'))).toBe(true);

    const manifest = readFileSync(join(gameDir, 'index.ts'), 'utf8');
    expect(manifest).toContain("id: 'word-hop'");
    expect(manifest).toContain('title: "Word Hop"');
    expect(manifest).toContain("bestKey: 'cazh:word-hop:best'");
    expect(manifest).toContain("loadComponent: () => import('./Game')");
    expect(manifest).toContain('module.WordHopScreen');
    expect(manifest).toContain('WordHopCover');

    const screen = readFileSync(join(gameDir, 'Game.tsx'), 'utf8');
    expect(screen).toContain('export function WordHopScreen({ onExit }: GameProps)');
    expect(screen).toContain('<h1>{"Word Hop"}</h1>');
    expect(screen).toContain('onClick={onExit}');

    const cover = readFileSync(join(gameDir, 'Cover.tsx'), 'utf8');
    expect(cover).toContain('export function WordHopCover');
    expect(cover).toContain('game-word-hop-cover--${variant}');
    expect(cover).toContain('{"Word Hop"}</span>');

    const pkg = readFileSync(join(engineDir, 'package.blood'), 'utf8');
    expect(pkg).toContain('name: "word_hop_engine"');
    expect(pkg).toContain('entry: "word_hop_engine.main"');
    expect(pkg).toContain('ffi: Ffi { symbols: ["cazh_word_hop_*"] }');

    const engine = readFileSync(join(engineDir, 'word_hop_engine.blood'), 'utf8');
    expect(engine).toContain('namespace word_hop_engine');
    expect(engine).toContain('@export("cazh_word_hop_score")');
    expect(engine).toContain('pub fn main() -> u8');
  });

  it('uses readable component names when the slug itself ends in "game"', () => {
    const root = makeScratchRepo();
    runGenerator(root, ['demo-game']);
    const manifest = readFileSync(join(root, 'src', 'games', 'demo-game', 'index.ts'), 'utf8');
    const screen = readFileSync(join(root, 'src', 'games', 'demo-game', 'Game.tsx'), 'utf8');
    expect(manifest).toContain('title: "Demo Game"');
    expect(manifest).toContain('module.DemoGameScreen');
    expect(screen).toContain('export function DemoGameScreen');
    expect(manifest).not.toContain('DemoGameGame');
  });

  it('escapes apostrophes, angle brackets and braces safely in a custom title', () => {
    const root = makeScratchRepo();
    const title = `Cat's Cradle <3 {Toe}`;
    runGenerator(root, ['cats-cradle', '--title', title]);

    const gameDir = join(root, 'src', 'games', 'cats-cradle');
    const manifest = readFileSync(join(gameDir, 'index.ts'), 'utf8');
    expect(manifest).toContain(`title: ${JSON.stringify(title)},`);

    const screen = readFileSync(join(gameDir, 'Game.tsx'), 'utf8');
    expect(screen).toContain(`<h1>{${JSON.stringify(title)}}</h1>`);
    expect(screen).not.toContain("Cat\\'s Cradle");

    const cover = readFileSync(join(gameDir, 'Cover.tsx'), 'utf8');
    expect(cover).toContain(`{${JSON.stringify(title)}}</span>`);
    expect(cover).not.toContain("Cat\\'s Cradle");
  });

  it('refuses duplicate slugs and invalid input without writing files', () => {
    const root = makeScratchRepo();
    runGenerator(root, ['word-hop']);
    expect(() => runGenerator(root, ['word-hop'])).toThrow();
    expect(() => runGenerator(root, ['Not A Slug'])).toThrow();
    expect(() => runGenerator(root, ['../escape'])).toThrow();
    expect(existsSync(join(root, 'src', 'games', 'not-a-slug'))).toBe(false);
  });
});
