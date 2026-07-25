import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import type { AppSettings, Branch, ListQuery } from '@shared/types';
import { SALARY_BASIS, type SalaryBasis } from '@shared/constants';
import { getDb } from '../db';
import { filesDir } from '../utils/paths';
import { Errors } from '../utils/errors';
import { optionalString, requireString } from '../utils/validate';
import { auditService } from './audit.service';
import type { Actor } from './common';

/**
 * Settings are stored as flat `key -> value` strings and projected into the
 * typed `AppSettings` object the UI works with. Storing strings keeps upgrades
 * trivial: a new setting is simply a new key with a default in seed.ts.
 */

function readAll(): Record<string, string> {
  const rows = getDb().prepare('SELECT key, value FROM settings').all<{ key: string; value: string | null }>();
  const map: Record<string, string> = {};
  for (const row of rows) map[row.key] = row.value ?? '';
  return map;
}

function num(map: Record<string, string>, key: string, fallback = 0): number {
  const value = Number(map[key]);
  return Number.isFinite(value) ? value : fallback;
}

export const settingsService = {
  getAll(): AppSettings {
    const map = readAll();
    const basis = SALARY_BASIS.includes(map['salary.basis'] as SalaryBasis)
      ? (map['salary.basis'] as SalaryBasis)
      : 'MONTHLY_FIXED';

    return {
      company: {
        company_name: map['company.name'] ?? '',
        company_address: map['company.address'] ?? '',
        company_city: map['company.city'] ?? '',
        company_state: map['company.state'] ?? '',
        company_phone: map['company.phone'] ?? '',
        company_email: map['company.email'] ?? '',
        company_gstin: map['company.gstin'] ?? '',
        company_logo: map['company.logo'] ?? ''
      },
      salary: {
        salary_basis: basis,
        paid_weekly_off: num(map, 'salary.paid_weekly_off', 1),
        weekly_off_day: num(map, 'salary.weekly_off_day', 0),
        treat_unassigned_as_absent: num(map, 'salary.treat_unassigned_as_absent', 0),
        half_day_factor: num(map, 'salary.half_day_factor', 0.5),
        round_net_salary: num(map, 'salary.round_net_salary', 1),
        auto_deduct_advance: num(map, 'salary.auto_deduct_advance', 1),
        auto_deduct_fine: num(map, 'salary.auto_deduct_fine', 1),
        max_advance_percent: num(map, 'salary.max_advance_percent', 50)
      },
      leave: {
        paid_leave_per_month: num(map, 'leave.paid_leave_per_month', 1),
        medical_leave_paid: num(map, 'leave.medical_leave_paid', 1),
        emergency_leave_paid: num(map, 'leave.emergency_leave_paid', 0),
        carry_forward: num(map, 'leave.carry_forward', 0)
      },
      backup_folder: map['backup.folder'] ?? '',
      auto_backup: num(map, 'backup.auto', 1),
      auto_backup_days: num(map, 'backup.auto_days', 1),
      theme: map['ui.theme'] === 'dark' ? 'dark' : 'light',
      last_backup_at: map['backup.last_at'] || null
    };
  },

  getValue(key: string): string {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get<{ value: string }>([key]);
    return row?.value ?? '';
  },

  setValue(key: string, value: string, actor?: Actor): void {
    getDb()
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (:key, :value, datetime('now','localtime'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run({ key, value });
    if (actor) auditService.record(actor, 'SETTING_UPDATE', 'settings', key, { value });
  },

  /** Persists a partial settings object; unknown keys are rejected. */
  save(actor: Actor, patch: Partial<AppSettings>): AppSettings {
    const db = getDb();
    const updates: Record<string, string> = {};

    if (patch.company) {
      const c = patch.company;
      updates['company.name'] = requireString(c.company_name, 'Company name');
      updates['company.address'] = optionalString(c.company_address, 'Address', 500) ?? '';
      updates['company.city'] = optionalString(c.company_city, 'City') ?? '';
      updates['company.state'] = optionalString(c.company_state, 'State') ?? '';
      updates['company.phone'] = optionalString(c.company_phone, 'Phone', 40) ?? '';
      updates['company.email'] = optionalString(c.company_email, 'Email') ?? '';
      updates['company.gstin'] = optionalString(c.company_gstin, 'GSTIN', 20) ?? '';
      if (c.company_logo !== undefined) updates['company.logo'] = c.company_logo ?? '';
    }

    if (patch.salary) {
      const s = patch.salary;
      if (!SALARY_BASIS.includes(s.salary_basis)) throw Errors.validation('Invalid salary basis.');
      updates['salary.basis'] = s.salary_basis;
      updates['salary.paid_weekly_off'] = String(s.paid_weekly_off ? 1 : 0);
      updates['salary.weekly_off_day'] = String(Math.min(6, Math.max(0, Number(s.weekly_off_day) || 0)));
      updates['salary.treat_unassigned_as_absent'] = String(s.treat_unassigned_as_absent ? 1 : 0);
      updates['salary.half_day_factor'] = String(Math.min(1, Math.max(0, Number(s.half_day_factor) || 0.5)));
      updates['salary.round_net_salary'] = String(s.round_net_salary ? 1 : 0);
      updates['salary.auto_deduct_advance'] = String(s.auto_deduct_advance ? 1 : 0);
      updates['salary.auto_deduct_fine'] = String(s.auto_deduct_fine ? 1 : 0);
      updates['salary.max_advance_percent'] = String(Math.min(100, Math.max(0, Number(s.max_advance_percent) || 0)));
    }

    if (patch.leave) {
      const l = patch.leave;
      updates['leave.paid_leave_per_month'] = String(Math.max(0, Number(l.paid_leave_per_month) || 0));
      updates['leave.medical_leave_paid'] = String(l.medical_leave_paid ? 1 : 0);
      updates['leave.emergency_leave_paid'] = String(l.emergency_leave_paid ? 1 : 0);
      updates['leave.carry_forward'] = String(l.carry_forward ? 1 : 0);
    }

    if (patch.backup_folder !== undefined) updates['backup.folder'] = patch.backup_folder ?? '';
    if (patch.auto_backup !== undefined) updates['backup.auto'] = String(patch.auto_backup ? 1 : 0);
    if (patch.auto_backup_days !== undefined) {
      updates['backup.auto_days'] = String(Math.max(1, Number(patch.auto_backup_days) || 1));
    }
    if (patch.theme !== undefined) updates['ui.theme'] = patch.theme === 'dark' ? 'dark' : 'light';

    db.transaction(() => {
      for (const [key, value] of Object.entries(updates)) settingsService.setValue(key, value);
    });
    auditService.record(actor, 'SETTINGS_SAVE', 'settings', null, Object.keys(updates));
    return settingsService.getAll();
  },

  /** Stores the company logo inside the data folder and returns its path. */
  saveLogo(actor: Actor, fileName: string, base64: string): string {
    const ext = (extname(fileName) || '.png').toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.bmp', '.gif'].includes(ext)) {
      throw Errors.validation('Logo must be a PNG, JPG, BMP or GIF image.');
    }
    const target = join(filesDir(), `company-logo${ext}`);
    writeFileSync(target, Buffer.from(base64, 'base64'));
    settingsService.setValue('company.logo', target, actor);
    return target;
  },

  /** Returns the logo as a data URL so the renderer can print it without file access. */
  getLogoDataUrl(): string | null {
    const path = settingsService.getValue('company.logo');
    if (!path || !existsSync(path)) return null;
    const ext = extname(path).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    return `data:image/${mime};base64,${readFileSync(path).toString('base64')}`;
  }
};

/** Branch master lives with settings: it is administrative, not transactional. */
export const branchService = {
  list(query: ListQuery = {}): Branch[] {
    const db = getDb();
    if (query.include_inactive) return db.prepare('SELECT * FROM branches ORDER BY name').all<Branch>();
    return db.prepare('SELECT * FROM branches WHERE is_active = 1 ORDER BY name').all<Branch>();
  },

  get(id: number): Branch {
    const row = getDb().prepare('SELECT * FROM branches WHERE id = ?').get<Branch>([id]);
    if (!row) throw Errors.notFound('Branch');
    return row;
  },

  create(actor: Actor, input: Partial<Branch>): Branch {
    const code = requireString(input.code, 'Branch code', 20).toUpperCase();
    const name = requireString(input.name, 'Branch name', 120);
    const result = getDb()
      .prepare(
        `INSERT INTO branches (code, name, address, city, state, phone, is_active)
         VALUES (:code, :name, :address, :city, :state, :phone, :is_active)`
      )
      .run({
        code,
        name,
        address: optionalString(input.address, 'Address', 500),
        city: optionalString(input.city, 'City'),
        state: optionalString(input.state, 'State'),
        phone: optionalString(input.phone, 'Phone', 40),
        is_active: input.is_active === 0 ? 0 : 1
      });
    auditService.record(actor, 'BRANCH_CREATE', 'branches', result.lastInsertRowid, { code, name });
    return branchService.get(result.lastInsertRowid);
  },

  update(actor: Actor, id: number, input: Partial<Branch>): Branch {
    branchService.get(id);
    const code = requireString(input.code, 'Branch code', 20).toUpperCase();
    const name = requireString(input.name, 'Branch name', 120);
    getDb()
      .prepare(
        `UPDATE branches SET code = :code, name = :name, address = :address, city = :city,
             state = :state, phone = :phone, is_active = :is_active,
             updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({
        id,
        code,
        name,
        address: optionalString(input.address, 'Address', 500),
        city: optionalString(input.city, 'City'),
        state: optionalString(input.state, 'State'),
        phone: optionalString(input.phone, 'Phone', 40),
        is_active: input.is_active === 0 ? 0 : 1
      });
    auditService.record(actor, 'BRANCH_UPDATE', 'branches', id, { code, name });
    return branchService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const db = getDb();
    const drivers = db.prepare('SELECT COUNT(*) AS c FROM drivers WHERE branch_id = ?').get<{ c: number }>([id]);
    const vehicles = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE branch_id = ?').get<{ c: number }>([id]);
    if ((drivers?.c ?? 0) > 0 || (vehicles?.c ?? 0) > 0) {
      throw Errors.conflict(
        `Branch is used by ${drivers?.c ?? 0} driver(s) and ${vehicles?.c ?? 0} vehicle(s). Deactivate it instead.`
      );
    }
    db.prepare('DELETE FROM branches WHERE id = ?').run([id]);
    auditService.record(actor, 'BRANCH_DELETE', 'branches', id);
  }
};
