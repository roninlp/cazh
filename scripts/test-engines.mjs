#!/usr/bin/env bun
/**
 * Run the Blood test suite for every engine under engine/<id>/.
 * Usage: bun run engine:test
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const engineRoot = join(root, 'engine');

const engines = readdirSync(engineRoot)
  .map((id) => ({ id, dir: join(engineRoot, id) }))
  .filter(({ dir }) => statSync(dir).isDirectory() && existsSync(join(dir, 'package.blood')))
  .sort((a, b) => a.id.localeCompare(b.id));

let failed = false;
for (const { id, dir } of engines) {
  console.log(`\n→ blood test (engine/${id})`);
  const result = spawnSync('blood', ['test', '--all-reaching'], { cwd: dir, stdio: 'inherit' });
  if (result.error) {
    console.error(`Could not run blood: ${result.error.message}`);
    failed = true;
    break;
  }
  if (result.status !== 0) {
    console.error(`Tests failed for engine "${id}".`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`\n✓ All ${engines.length} engine${engines.length === 1 ? '' : 's'} passed.`);
