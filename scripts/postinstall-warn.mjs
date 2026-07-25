/**
 * Printed when `electron-builder install-app-deps` could not rebuild the native
 * SQLite module (usually: no C++ build toolchain, or no network access to fetch
 * Electron headers). Installation is allowed to continue so that developers can
 * still run typechecks, tests and the renderer build.
 */
console.warn(
  [
    '',
    '  ------------------------------------------------------------------',
    '  WARNING: native module rebuild skipped',
    '',
    '  better-sqlite3-multiple-ciphers (the encrypted SQLite driver) was not',
    '  compiled for this Electron version. The app will start in fallback',
    '  mode (unencrypted node:sqlite) which is fine for development, but a',
    '  production build MUST have the native module compiled.',
    '',
    '  To fix on Windows:',
    '    1. Install "Desktop development with C++" (Visual Studio Build Tools)',
    '    2. Install Python 3.x',
    '    3. Run:  npm run rebuild',
    '  ------------------------------------------------------------------',
    ''
  ].join('\n')
);
