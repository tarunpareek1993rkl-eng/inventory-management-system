/**
 * Shared bootstrap for the test suite: every file gets an isolated data root so
 * the tests never touch a developer's real database, and a helper to reset the
 * schema between scenarios.
 */
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

function freshEnvironment(label) {
  const home = mkdtempSync(join(tmpdir(), `driver-erp-${label}-`));
  process.env.DRIVER_ERP_HOME = home;
  delete process.env.DRIVER_ERP_DB;

  // Modules memoise the data root, so they must be loaded after the env is set.
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${require('node:path').sep}.tmp-test${require('node:path').sep}`)) delete require.cache[key];
  }

  const db = require('../.tmp-test/main/db');
  const status = db.initDatabase();
  return {
    home,
    status,
    db,
    cleanup() {
      try {
        db.closeDatabase();
      } catch {
        /* already closed */
      }
      rmSync(home, { recursive: true, force: true });
    }
  };
}

const ADMIN = { id: 1, username: 'admin', role: 'ADMIN' };

module.exports = { freshEnvironment, ADMIN };
