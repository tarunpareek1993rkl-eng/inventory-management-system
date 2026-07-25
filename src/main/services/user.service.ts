import type { AppUser } from '@shared/types';
import { ROLES, type Role } from '@shared/constants';
import { PERMISSIONS, ROLE_PERMISSIONS, resolvePermissions, type Permission } from '@shared/permissions';
import { getDb } from '../db';
import { hashSecret, normalizeAnswer } from '../utils/crypto';
import { Errors } from '../utils/errors';
import { optionalString, requireEnum, requireId, requireString } from '../utils/validate';
import { auditService } from './audit.service';
import { authService, toPublicUser, validatePasswordStrength } from './auth.service';
import type { Actor } from './common';

/** User administration. Only ADMIN (or an explicitly granted role) reaches these. */
export const userService = {
  list(): AppUser[] {
    return getDb()
      .prepare(
        `SELECT id, username, full_name, role, email, is_active, must_change_password,
                security_question, last_login_at, created_at, updated_at
         FROM users ORDER BY username`
      )
      .all<AppUser>();
  },

  get(id: number): AppUser {
    const row = getDb()
      .prepare(
        `SELECT id, username, full_name, role, email, is_active, must_change_password,
                security_question, last_login_at, created_at, updated_at
         FROM users WHERE id = ?`
      )
      .get<AppUser>([id]);
    if (!row) throw Errors.notFound('User');
    return row;
  },

  create(
    actor: Actor,
    input: {
      username: string;
      full_name: string;
      password: string;
      role: Role;
      email?: string | null;
      security_question?: string | null;
      security_answer?: string | null;
      is_active?: number;
      must_change_password?: number;
    }
  ): AppUser {
    const username = requireString(input.username, 'Username', 60).toLowerCase();
    if (!/^[a-z0-9._-]{3,60}$/.test(username)) {
      throw Errors.validation('Username may contain letters, numbers, dot, dash and underscore only.');
    }
    const fullName = requireString(input.full_name, 'Full name', 120);
    const role = requireEnum<Role>(input.role, 'Role', ROLES);
    validatePasswordStrength(input.password);

    const existing = getDb()
      .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE')
      .get<{ id: number }>([username]);
    if (existing) throw Errors.duplicate('A user with this username');

    const password = hashSecret(input.password);
    const question = optionalString(input.security_question, 'Security question', 200);
    const answerRaw = optionalString(input.security_answer, 'Security answer', 200);
    const answer = answerRaw ? hashSecret(normalizeAnswer(answerRaw)) : null;

    const result = getDb()
      .prepare(
        `INSERT INTO users (username, full_name, password_hash, password_salt, role, email,
                            security_question, security_answer_hash, security_answer_salt,
                            is_active, must_change_password)
         VALUES (:username, :full_name, :hash, :salt, :role, :email,
                 :question, :answer_hash, :answer_salt, :is_active, :must_change)`
      )
      .run({
        username,
        full_name: fullName,
        hash: password.hash,
        salt: password.salt,
        role,
        email: optionalString(input.email, 'Email', 120),
        question,
        answer_hash: answer?.hash ?? null,
        answer_salt: answer?.salt ?? null,
        is_active: input.is_active === 0 ? 0 : 1,
        must_change: input.must_change_password === 0 ? 0 : 1
      });

    auditService.record(actor, 'USER_CREATE', 'users', result.lastInsertRowid, { username, role });
    return userService.get(result.lastInsertRowid);
  },

  update(
    actor: Actor,
    id: number,
    input: { full_name?: string; role?: Role; email?: string | null; is_active?: number }
  ): AppUser {
    const user = userService.get(requireId(id, 'User'));
    const role = input.role ? requireEnum<Role>(input.role, 'Role', ROLES) : user.role;
    const isActive = input.is_active === undefined ? user.is_active : input.is_active ? 1 : 0;

    if (user.role === 'ADMIN' && (role !== 'ADMIN' || !isActive)) {
      const admins = getDb()
        .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'ADMIN' AND is_active = 1 AND id <> ?")
        .get<{ c: number }>([id]);
      if ((admins?.c ?? 0) === 0) {
        throw Errors.conflict('At least one active administrator must remain.');
      }
    }

    getDb()
      .prepare(
        `UPDATE users SET full_name = :full_name, role = :role, email = :email, is_active = :is_active,
           updated_at = datetime('now','localtime') WHERE id = :id`
      )
      .run({
        id,
        full_name: input.full_name ? requireString(input.full_name, 'Full name', 120) : user.full_name,
        role,
        email: input.email === undefined ? user.email : optionalString(input.email, 'Email', 120),
        is_active: isActive
      });

    auditService.record(actor, 'USER_UPDATE', 'users', id, { role, is_active: isActive });
    if (actor.id === id) authService.refreshSession();
    return userService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const user = userService.get(requireId(id, 'User'));
    if (actor.id === id) throw Errors.conflict('You cannot delete the account you are signed in with.');
    if (user.role === 'ADMIN') {
      const admins = getDb()
        .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'ADMIN' AND is_active = 1 AND id <> ?")
        .get<{ c: number }>([id]);
      if ((admins?.c ?? 0) === 0) throw Errors.conflict('At least one active administrator must remain.');
    }
    getDb().prepare('DELETE FROM users WHERE id = ?').run([id]);
    auditService.record(actor, 'USER_DELETE', 'users', id, { username: user.username });
  },

  /** Administrative password reset - forces a change at the next sign-in. */
  resetPassword(actor: Actor, id: number, newPassword: string): void {
    userService.get(requireId(id, 'User'));
    validatePasswordStrength(newPassword);
    const password = hashSecret(newPassword);
    getDb()
      .prepare(
        `UPDATE users SET password_hash = :hash, password_salt = :salt, must_change_password = 1,
           failed_attempts = 0, locked_until = NULL, updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({ hash: password.hash, salt: password.salt, id });
    auditService.record(actor, 'USER_PASSWORD_RESET', 'users', id);
  },

  unlock(actor: Actor, id: number): void {
    getDb().prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run([id]);
    auditService.record(actor, 'USER_UNLOCK', 'users', id);
  },

  /** Effective permissions plus the raw overrides, for the permission matrix UI. */
  getPermissions(id: number): {
    role: Role;
    role_defaults: Permission[];
    overrides: { permission: string; allowed: number }[];
    effective: Permission[];
  } {
    const user = userService.get(id);
    const overrides = getDb()
      .prepare('SELECT permission, allowed FROM user_permissions WHERE user_id = ?')
      .all<{ permission: string; allowed: number }>([id]);
    return {
      role: user.role,
      role_defaults: ROLE_PERMISSIONS[user.role],
      overrides,
      effective: resolvePermissions(user.role, overrides)
    };
  },

  /**
   * Replaces the override set. A permission that matches the role default is
   * stored as no override at all, keeping the table small and self-healing when
   * a role definition changes in a future version.
   */
  setPermissions(actor: Actor, id: number, granted: string[]): Permission[] {
    const user = userService.get(requireId(id, 'User'));
    const db = getDb();
    const grantedSet = new Set(granted.filter((p) => (PERMISSIONS as readonly string[]).includes(p)));
    const defaults = new Set<string>(ROLE_PERMISSIONS[user.role]);

    db.transaction(() => {
      db.prepare('DELETE FROM user_permissions WHERE user_id = ?').run([id]);
      const insert = db.prepare(
        'INSERT INTO user_permissions (user_id, permission, allowed) VALUES (:user_id, :permission, :allowed)'
      );
      for (const permission of PERMISSIONS) {
        const shouldHave = grantedSet.has(permission);
        const byDefault = defaults.has(permission);
        if (shouldHave !== byDefault) {
          insert.run({ user_id: id, permission, allowed: shouldHave ? 1 : 0 });
        }
      }
    });

    auditService.record(actor, 'USER_PERMISSIONS_SET', 'users', id, { count: grantedSet.size });
    if (actor.id === id) authService.refreshSession();
    return userService.getPermissions(id).effective;
  },

  /** Used by the login screen's "signed in as" panel after a profile update. */
  me(actor: Actor): AppUser {
    return toPublicUser(userService.get(actor.id));
  }
};
