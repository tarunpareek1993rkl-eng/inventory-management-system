import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomKey } from '../utils/crypto';
import { keyFile } from '../utils/paths';

/**
 * Database encryption key management.
 *
 * The 256-bit key is generated once, on first run, and stored next to the
 * database. On Windows it is sealed with Electron's `safeStorage`, which uses
 * DPAPI - the ciphertext can only be read back by the same Windows user account
 * on the same machine. If `safeStorage` is unavailable (development shell, or a
 * Linux box without a keyring) the key is stored in plain form and the caller is
 * told, so the situation is never silently insecure.
 */

export interface KeyResult {
  key: string;
  protectedByOs: boolean;
  created: boolean;
}

function safeStorage(): any | null {
  if (!process.versions.electron) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const electron = require('electron');
    if (electron?.safeStorage?.isEncryptionAvailable?.()) return electron.safeStorage;
  } catch {
    /* not running inside Electron */
  }
  return null;
}

const PLAIN_PREFIX = 'plain:';

export function getOrCreateDatabaseKey(): KeyResult {
  const file = keyFile();
  const storage = safeStorage();

  if (existsSync(file)) {
    const raw = readFileSync(file);
    const text = raw.toString('utf8');
    if (text.startsWith(PLAIN_PREFIX)) {
      return { key: text.slice(PLAIN_PREFIX.length).trim(), protectedByOs: false, created: false };
    }
    if (storage) {
      try {
        return { key: storage.decryptString(raw), protectedByOs: true, created: false };
      } catch {
        throw new Error(
          'The database key file could not be decrypted on this Windows account. ' +
            'Restore the backup of both driver-erp.db and driver-erp.key, or sign in as the original user.'
        );
      }
    }
    throw new Error('The database key is OS-protected but secure storage is not available in this session.');
  }

  const key = randomKey(32);
  if (storage) {
    writeFileSync(file, storage.encryptString(key), { mode: 0o600 });
    return { key, protectedByOs: true, created: true };
  }
  writeFileSync(file, `${PLAIN_PREFIX}${key}`, { mode: 0o600, encoding: 'utf8' });
  return { key, protectedByOs: false, created: true };
}
