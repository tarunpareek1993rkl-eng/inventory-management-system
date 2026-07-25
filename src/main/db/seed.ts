import type { SqliteDatabase } from './driver';
import { hashSecret, normalizeAnswer } from '../utils/crypto';
import { defaultBackupDir } from '../utils/paths';
import { log } from '../utils/logger';

/**
 * First-run data. Everything here is inserted with `INSERT OR IGNORE`, so the
 * function is safe to call on every start-up: it repairs a missing default
 * sequence or setting without touching data the customer has entered.
 */

export const DEFAULT_ADMIN_USERNAME = 'admin';
export const DEFAULT_ADMIN_PASSWORD = 'Admin@123';

const SEQUENCES: { name: string; prefix: string; width: number }[] = [
  { name: 'DRIVER', prefix: 'DRV', width: 5 },
  { name: 'HANDOVER', prefix: 'HO', width: 6 },
  { name: 'ADVANCE', prefix: 'ADV', width: 6 },
  { name: 'FINE', prefix: 'FIN', width: 6 }
];

export function defaultSettings(): Record<string, string> {
  return {
    'company.name': 'Your Logistics Company Pvt. Ltd.',
    'company.address': 'Head Office Address',
    'company.city': '',
    'company.state': '',
    'company.phone': '',
    'company.email': '',
    'company.gstin': '',
    'company.logo': '',

    'salary.basis': 'MONTHLY_FIXED',
    'salary.paid_weekly_off': '1',
    'salary.weekly_off_day': '0',
    'salary.treat_unassigned_as_absent': '0',
    'salary.half_day_factor': '0.5',
    'salary.round_net_salary': '1',
    'salary.auto_deduct_advance': '1',
    'salary.auto_deduct_fine': '1',
    'salary.max_advance_percent': '50',

    'leave.paid_leave_per_month': '1',
    'leave.medical_leave_paid': '1',
    'leave.emergency_leave_paid': '0',
    'leave.carry_forward': '0',

    'backup.folder': defaultBackupDir(),
    'backup.auto': '1',
    'backup.auto_days': '1',
    'backup.last_at': '',

    'ui.theme': 'light'
  };
}

export function seedDatabase(db: SqliteDatabase, isNewDatabase: boolean): void {
  db.transaction(() => {
    const insertSequence = db.prepare(
      'INSERT OR IGNORE INTO sequences (name, prefix, next_val, width) VALUES (:name, :prefix, 1, :width)'
    );
    for (const sequence of SEQUENCES) insertSequence.run(sequence);

    const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (:key, :value)');
    for (const [key, value] of Object.entries(defaultSettings())) insertSetting.run({ key, value });

    const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get<{ c: number }>();
    if (!userCount || userCount.c === 0) {
      const password = hashSecret(DEFAULT_ADMIN_PASSWORD);
      const answer = hashSecret(normalizeAnswer('admin'));
      db.prepare(
        `INSERT INTO users (username, full_name, password_hash, password_salt, role, email,
                            security_question, security_answer_hash, security_answer_salt,
                            is_active, must_change_password)
         VALUES (:username, :full_name, :hash, :salt, 'ADMIN', NULL,
                 :question, :answer_hash, :answer_salt, 1, 1)`
      ).run({
        username: DEFAULT_ADMIN_USERNAME,
        full_name: 'System Administrator',
        hash: password.hash,
        salt: password.salt,
        question: 'What is the default administrator answer?',
        answer_hash: answer.hash,
        answer_salt: answer.salt
      });
      log.info('Default administrator created (admin / Admin@123) - password change is enforced at first login.');
    }

    const branchCount = db.prepare('SELECT COUNT(*) AS c FROM branches').get<{ c: number }>();
    if (isNewDatabase && branchCount && branchCount.c === 0) {
      db.prepare('INSERT INTO branches (code, name, city, is_active) VALUES (?, ?, ?, 1)').run([
        'HO',
        'Head Office',
        ''
      ]);
    }
  });
}
