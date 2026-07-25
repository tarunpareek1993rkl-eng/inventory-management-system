/**
 * Date helpers. The whole application stores dates as `YYYY-MM-DD` strings and
 * timestamps as `YYYY-MM-DD HH:MM:SS` in local time, which keeps SQLite date
 * comparisons plain lexical string comparisons (fast, index friendly) and keeps
 * exported reports free of timezone surprises.
 */

export type IsoDate = string;

export function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

export function toIsoDate(date: Date): IsoDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function today(): IsoDate {
  return toIsoDate(new Date());
}

export function nowTimestamp(): string {
  const d = new Date();
  return `${toIsoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function nowTime(): string {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseIso(value: IsoDate): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function isValidIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseIso(value);
  return !Number.isNaN(date.getTime()) && toIsoDate(date) === value;
}

export function addDays(value: IsoDate, days: number): IsoDate {
  const date = parseIso(value);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  const a = parseIso(from).getTime();
  const b = parseIso(to).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** Inclusive day count, e.g. 01-01 .. 01-01 is 1 day. */
export function inclusiveDays(from: IsoDate, to: IsoDate): number {
  return daysBetween(from, to) + 1;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function monthStart(year: number, month: number): IsoDate {
  return `${year}-${pad(month)}-01`;
}

export function monthEnd(year: number, month: number): IsoDate {
  return `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`;
}

export function dayOfWeek(value: IsoDate): number {
  return parseIso(value).getDay();
}

export function formatDisplayDate(value?: string | null): string {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
}

/** Overlap of two inclusive ranges; `null` end dates mean "still open". */
export function overlapDays(
  aFrom: IsoDate,
  aTo: IsoDate | null,
  bFrom: IsoDate,
  bTo: IsoDate | null
): { from: IsoDate; to: IsoDate } | null {
  const from = aFrom > bFrom ? aFrom : bFrom;
  const endA = aTo ?? '9999-12-31';
  const endB = bTo ?? '9999-12-31';
  const to = endA < endB ? endA : endB;
  if (from > to) return null;
  return { from, to };
}

export function clampToMonth(
  from: IsoDate,
  to: IsoDate | null,
  year: number,
  month: number
): { from: IsoDate; to: IsoDate } | null {
  return overlapDays(from, to, monthStart(year, month), monthEnd(year, month));
}

export function eachDay(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard < 20000) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

export function periodLabel(year: number, month: number): string {
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  return `${names[month - 1]} ${year}`;
}
