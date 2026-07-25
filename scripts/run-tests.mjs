/**
 * Compiles the main-process sources and runs the Node test-runner suite against
 * the compiled output. Keeping the tests on the real compiled code (rather than
 * a transpiler shim) means the suite exercises exactly what ships.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.tmp-test');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });

console.log('> compiling main process for tests');
const build = spawnSync(npx, ['tsc', '-p', 'tsconfig.test.json'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (build.status !== 0) process.exit(build.status ?? 1);

const testFiles = readdirSync(join(root, 'tests'))
  .filter((file) => file.endsWith('.test.js'))
  .map((file) => join('tests', file))
  .sort();

console.log(`> running ${testFiles.length} test file(s)`);
const run = spawnSync(
  process.execPath,
  ['--require', join(root, 'scripts', 'alias-hook.cjs'), '--test', ...testFiles],
  { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_NO_WARNINGS: '1' } }
);

process.exit(run.status ?? 1);
