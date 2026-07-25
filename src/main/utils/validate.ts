import { Errors } from './errors';
import { isValidIsoDate } from './dates';

/**
 * Small, dependency-free validators used by every service. They throw AppError
 * with a message that is safe (and useful) to show directly in the UI.
 */

export function requireString(value: unknown, field: string, max = 255): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw Errors.validation(`${field} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) throw Errors.validation(`${field} must be at most ${max} characters.`);
  return trimmed;
}

export function optionalString(value: unknown, field: string, max = 255): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw Errors.validation(`${field} must be text.`);
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (trimmed.length > max) throw Errors.validation(`${field} must be at most ${max} characters.`);
  return trimmed;
}

export function requireNumber(value: unknown, field: string, opts: { min?: number; max?: number } = {}): number {
  const num = typeof value === 'string' ? Number(value) : (value as number);
  if (typeof num !== 'number' || Number.isNaN(num) || !Number.isFinite(num)) {
    throw Errors.validation(`${field} must be a number.`);
  }
  if (opts.min !== undefined && num < opts.min) throw Errors.validation(`${field} must be at least ${opts.min}.`);
  if (opts.max !== undefined && num > opts.max) throw Errors.validation(`${field} must be at most ${opts.max}.`);
  return num;
}

export function optionalNumber(value: unknown, field: string, opts: { min?: number; max?: number } = {}): number {
  if (value === undefined || value === null || value === '') return 0;
  return requireNumber(value, field, opts);
}

export function requireId(value: unknown, field: string): number {
  const num = requireNumber(value, field, { min: 1 });
  return Math.trunc(num);
}

export function optionalId(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '' || value === 0) return null;
  return requireId(value, field);
}

export function requireDate(value: unknown, field: string): string {
  const raw = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!isValidIsoDate(raw)) throw Errors.validation(`${field} must be a valid date.`);
  return raw;
}

export function optionalDate(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  return requireDate(value, field);
}

export function requireEnum<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw Errors.validation(`${field} must be one of: ${allowed.join(', ')}.`);
  }
  return value as T;
}

export function optionalEnum<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[]
): T | null {
  if (value === undefined || value === null || value === '') return null;
  return requireEnum(value, field, allowed);
}

export function requireMobile(value: unknown, field = 'Mobile number'): string {
  const raw = requireString(value, field, 20);
  if (!/^[0-9+\-\s()]{6,20}$/.test(raw)) throw Errors.validation(`${field} is not a valid phone number.`);
  return raw;
}

export function optionalMobile(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  return requireMobile(value, field);
}

export function optionalAadhaar(value: unknown): string | null {
  const raw = optionalString(value, 'Aadhaar number', 20);
  if (raw === null) return null;
  const digits = raw.replace(/\s+/g, '');
  if (!/^\d{12}$/.test(digits)) throw Errors.validation('Aadhaar number must contain 12 digits.');
  return digits;
}

export function optionalPan(value: unknown): string | null {
  const raw = optionalString(value, 'PAN number', 15);
  if (raw === null) return null;
  const pan = raw.toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw Errors.validation('PAN must look like ABCDE1234F.');
  return pan;
}

export function assertDateOrder(from: string, to: string | null, fromLabel: string, toLabel: string): void {
  if (to && to < from) throw Errors.validation(`${toLabel} cannot be earlier than ${fromLabel}.`);
}
