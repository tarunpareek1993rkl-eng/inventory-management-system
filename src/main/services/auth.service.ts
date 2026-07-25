import type { AppUser, Session } from '@shared/types';
import { resolvePermissions } from '@shared/permissions';
import { getDb } from '../db';
import { hashSecret, normalizeAnswer, verifySecret } from '../utils/crypto';
import { Errors } from '../utils/errors';
import { nowTimestamp } from '../utils/dates';
import { requireString } from '../utils/validate';
import { auditService } from './audit.service';
import type { Actor } from './common';

/**
 * Authentication for a single-seat desktop installation: one signed-in user per
 * running application instance, held in main-process memory. The renderer can
 * therefore never elevate itself by tampering with local storage - every IPC
 * call is authorised against this object.
 */

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

interface UserRecord extends AppUser {
  password_hash: string;
  password_salt: string;
  security_answer_hash: string | null;
  security_answer_salt: string | null;
  failed_attempts: number;
  locked_until: string | null;
}

let currentSession: Session | null = null;

function findByUsername(username: string): UserRecord | undefined {
  return getDb()
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .get<UserRecord>([username.trim()]);
}

function findById(id: number): UserRecord | undefined {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get<UserRecord>([id]);
}

export function toPublicUser(user: UserRecord | AppUser): AppUser {
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    email: user.email,
    is_active: user.is_active,
    must_change_password: user.must_change_password,
    security_question: user.security_question,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
    updated_at: user.updated_at
  };
}

export function buildSession(user: UserRecord | AppUser): Session {
  const overrides = getDb()
    .prepare('SELECT permission, allowed FROM user_permissions WHERE user_id = ?')
    .all<{ permission: string; allowed: number }>([user.id]);
  return { user: toPublicUser(user), permissions: resolvePermissions(user.role, overrides) };
}

export function validatePasswordStrength(password: string): void {
  if (typeof password !== 'string' || password.length < 8) {
    throw Errors.validation('Password must be at least 8 characters long.');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw Errors.validation('Password must contain at least one letter and one number.');
  }
}

export const authService = {
  login(username: string, password: string): Session {
    const db = getDb();
    const name = requireString(username, 'Username', 60);
    if (typeof password !== 'string' || password === '') throw Errors.validation('Password is required.');

    const user = findByUsername(name);
    if (!user) {
      auditService.record(null, 'LOGIN_FAILED', 'users', null, { username: name, reason: 'unknown user' });
      throw Errors.unauthorized('Invalid username or password.');
    }
    if (!user.is_active) {
      auditService.record(null, 'LOGIN_BLOCKED', 'users', user.id, { reason: 'inactive' });
      throw Errors.forbidden('This user account is disabled. Contact your administrator.');
    }
    if (user.locked_until && user.locked_until > nowTimestamp()) {
      throw Errors.forbidden(`Account locked until ${user.locked_until} after too many failed attempts.`);
    }

    if (!verifySecret(password, user.password_hash, user.password_salt)) {
      const attempts = (user.failed_attempts ?? 0) + 1;
      const lock =
        attempts >= MAX_FAILED_ATTEMPTS
          ? `datetime('now','localtime','+${LOCK_MINUTES} minutes')`
          : 'locked_until';
      db.prepare(`UPDATE users SET failed_attempts = :attempts, locked_until = ${lock} WHERE id = :id`).run({
        attempts,
        id: user.id
      });
      auditService.record(null, 'LOGIN_FAILED', 'users', user.id, { username: name, attempts });
      throw Errors.unauthorized(
        attempts >= MAX_FAILED_ATTEMPTS
          ? `Invalid password. The account is now locked for ${LOCK_MINUTES} minutes.`
          : `Invalid username or password. ${MAX_FAILED_ATTEMPTS - attempts} attempt(s) left.`
      );
    }

    db.prepare(
      `UPDATE users SET failed_attempts = 0, locked_until = NULL,
         last_login_at = datetime('now','localtime') WHERE id = ?`
    ).run([user.id]);

    const refreshed = findById(user.id) as UserRecord;
    currentSession = buildSession(refreshed);
    auditService.record(
      { id: refreshed.id, username: refreshed.username, role: refreshed.role },
      'LOGIN',
      'users',
      refreshed.id
    );
    return currentSession;
  },

  logout(): void {
    if (currentSession) {
      auditService.record(authService.actor(), 'LOGOUT', 'users', currentSession.user.id);
    }
    currentSession = null;
  },

  getSession(): Session | null {
    return currentSession;
  },

  /** Refreshes the cached session after the user or their permissions change. */
  refreshSession(): Session | null {
    if (!currentSession) return null;
    const user = findById(currentSession.user.id);
    if (!user || !user.is_active) {
      currentSession = null;
      return null;
    }
    currentSession = buildSession(user);
    return currentSession;
  },

  actor(): Actor {
    if (!currentSession) throw Errors.unauthorized();
    return {
      id: currentSession.user.id,
      username: currentSession.user.username,
      role: currentSession.user.role
    };
  },

  changePassword(actor: Actor, currentPassword: string, newPassword: string): void {
    const user = findById(actor.id);
    if (!user) throw Errors.notFound('User');
    if (!verifySecret(currentPassword ?? '', user.password_hash, user.password_salt)) {
      throw Errors.validation('The current password is incorrect.');
    }
    validatePasswordStrength(newPassword);
    if (verifySecret(newPassword, user.password_hash, user.password_salt)) {
      throw Errors.validation('The new password must be different from the current password.');
    }
    const hashed = hashSecret(newPassword);
    getDb()
      .prepare(
        `UPDATE users SET password_hash = :hash, password_salt = :salt, must_change_password = 0,
           updated_at = datetime('now','localtime') WHERE id = :id`
      )
      .run({ hash: hashed.hash, salt: hashed.salt, id: actor.id });
    auditService.record(actor, 'PASSWORD_CHANGE', 'users', actor.id);
    authService.refreshSession();
  },

  /** Step 1 of "forgot password": look up the user's security question. */
  getSecurityQuestion(username: string): { username: string; question: string } {
    const user = findByUsername(requireString(username, 'Username', 60));
    if (!user || !user.security_question || !user.security_answer_hash) {
      throw Errors.notFound('A security question for this user');
    }
    return { username: user.username, question: user.security_question };
  },

  /** Step 2: verify the answer and set a new password. */
  resetPasswordWithAnswer(username: string, answer: string, newPassword: string): void {
    const user = findByUsername(requireString(username, 'Username', 60));
    if (!user || !user.security_answer_hash || !user.security_answer_salt) {
      throw Errors.notFound('A security question for this user');
    }
    const ok = verifySecret(normalizeAnswer(answer ?? ''), user.security_answer_hash, user.security_answer_salt);
    if (!ok) {
      auditService.record(null, 'PASSWORD_RESET_FAILED', 'users', user.id);
      throw Errors.validation('The answer to the security question is incorrect.');
    }
    validatePasswordStrength(newPassword);
    const hashed = hashSecret(newPassword);
    getDb()
      .prepare(
        `UPDATE users SET password_hash = :hash, password_salt = :salt, failed_attempts = 0,
           locked_until = NULL, must_change_password = 0, updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({ hash: hashed.hash, salt: hashed.salt, id: user.id });
    auditService.record(null, 'PASSWORD_RESET', 'users', user.id, { username: user.username });
  },

  setSecurityQuestion(actor: Actor, question: string, answer: string): void {
    const q = requireString(question, 'Security question', 200);
    const a = requireString(answer, 'Answer', 200);
    const hashed = hashSecret(normalizeAnswer(a));
    getDb()
      .prepare(
        `UPDATE users SET security_question = :question, security_answer_hash = :hash,
           security_answer_salt = :salt, updated_at = datetime('now','localtime') WHERE id = :id`
      )
      .run({ question: q, hash: hashed.hash, salt: hashed.salt, id: actor.id });
    auditService.record(actor, 'SECURITY_QUESTION_SET', 'users', actor.id);
    authService.refreshSession();
  },

  /** Test-support hook; never exposed over IPC. */
  __setSession(session: Session | null): void {
    currentSession = session;
  }
};
