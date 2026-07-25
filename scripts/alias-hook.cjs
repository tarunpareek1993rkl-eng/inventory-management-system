/**
 * Resolves the `@shared/*` path alias for the compiled test build.
 *
 * electron-vite rewrites the alias when it bundles the application; plain `tsc`
 * output keeps the literal specifier, so the test runner installs this small
 * resolver hook instead of forcing relative imports through the source tree.
 */
const path = require('node:path');
const Module = require('node:module');

const SHARED_ROOT = path.join(__dirname, '..', '.tmp-test', 'shared');
const originalResolve = Module._resolveFilename;

Module._resolveFilename = function resolveWithAlias(request, ...rest) {
  if (request === '@shared' || request.startsWith('@shared/')) {
    const target = request === '@shared' ? SHARED_ROOT : path.join(SHARED_ROOT, request.slice('@shared/'.length));
    return originalResolve.call(this, target, ...rest);
  }
  return originalResolve.call(this, request, ...rest);
};
