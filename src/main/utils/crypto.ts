import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

/**
 * Password hashing. scrypt with a per-record random salt; the parameters below
 * take ~100ms on a typical office desktop, which is the right trade-off for a
 * local login screen.
 */
const KEY_LENGTH = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export interface HashedSecret {
  hash: string;
  salt: string;
}

export function hashSecret(plain: string): HashedSecret {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(plain.normalize('NFKC'), salt, KEY_LENGTH, SCRYPT_PARAMS).toString('hex');
  return { hash, salt };
}

export function verifySecret(plain: string, hash: string, salt: string): boolean {
  if (!hash || !salt) return false;
  const candidate = scryptSync(plain.normalize('NFKC'), salt, KEY_LENGTH, SCRYPT_PARAMS);
  const expected = Buffer.from(hash, 'hex');
  if (expected.length !== candidate.length) return false;
  return timingSafeEqual(candidate, expected);
}

/** Security answers are compared case-insensitively and whitespace-insensitively. */
export function normalizeAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function randomKey(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function sha256(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}
