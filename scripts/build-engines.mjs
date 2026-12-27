#!/usr/bin/env bun
/**
 * Compile every Blood engine under engine/<id>/ to public/engines/<id>.wasm.
 * Usage: bun run engine:build
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const engineRoot = join(root, 'engine');
const outRoot = join(root, 'public', 'engines');

function readManifest(dir) {
  const manifestPath = join(dir, 'package.blood');
  const source = readFileSync(manifestPath, 'utf8');
  const name = source.match(/\bname\s*:\s*"([^"]+)"/)?.[1];
  const entry = source.match(/\bentry\s*:\s*"([^"]+)"/)?.[1];
  if (!name || !entry) {
    throw new Error(`${manifestPath} must declare name and entry.`);
  }
  return { name, entry };
}

if (!existsSync(engineRoot)) {
  console.error('No engine/ directory found.');
  process.exit(1);
}

mkdirSync(outRoot, { recursive: true });

const engines = readdirSync(engineRoot)
  .map((id) => ({ id, dir: join(engineRoot, id) }))
  .filter(({ dir }) => statSync(dir).isDirectory() && existsSync(join(dir, 'package.blood')))
  .sort((a, b) => a.id.localeCompare(b.id));

if (!engines.length) {
  console.log('No Blood engines found under engine/.');
  process.exit(0);
}

let failed = false;
for (const { id, dir } of engines) {
  const { name, entry } = readManifest(dir);
  const outFile = join(outRoot, `${id}.wasm`);
  console.log(`\n→ ${name}: blood build ${entry} → public/engines/${id}.wasm`);
  const result = spawnSync(
    'blood',
    ['build', entry, '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', outFile],
    { cwd: dir, stdio: 'inherit' },
  );
  if (result.error) {
    console.error(`Could not run blood: ${result.error.message}`);
    console.error('Install the Blood toolchain and make sure `blood` is on PATH.');
    failed = true;
    break;
  }
  if (result.status !== 0) {
    console.error(`Engine "${id}" failed to build.`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`\n✓ Built ${engines.length} engine${engines.length === 1 ? '' : 's'}.`);
