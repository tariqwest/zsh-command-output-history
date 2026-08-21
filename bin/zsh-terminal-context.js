#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const targetTsFile = join(__dirname, 'zsh-terminal-context.ts');

const isBunRuntime = typeof globalThis.Bun !== 'undefined';

if (isBunRuntime) {
  // Already running under Bun -> import target TS entrypoint directly
  await import('./zsh-terminal-context.ts');
} else {
  // Running under Node.js -> Prefer Bun if available in PATH
  let hasBun = false;
  try {
    const res = spawnSync('bun', ['--version'], { stdio: 'ignore' });
    hasBun = res.status === 0;
  } catch (_) {}

  if (hasBun) {
    // Re-exec with Bun as preferred runtime
    const res = spawnSync('bun', [targetTsFile, ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(res.status ?? 0);
  } else {
    // Bun not present -> Fallback to tsx under Node without needing tsc compilation
    const tsxBin = join(__dirname, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const res = spawnSync(process.execPath, [tsxBin, targetTsFile, ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(res.status ?? 0);
  }
}
