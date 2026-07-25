import { MONTH_NAMES } from '@shared/constants';

/** Display helpers shared by grids, forms, reports and printed documents. */

export function formatDate(value?: string | null): string {
  if (!value) return '';
  const raw = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return String(value);
  const [y, m, d] = raw.split('-');
  return `${d}-${m}-${y}`;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '';
  const [date, time] = String(value).split(/[ T]/);
  return `${formatDate(date)}${time ? ` ${time.slice(0, 5)}` : ''}`;
}

export function formatMoney(value?: number | string | null, decimals = 2): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatMoneyShort(value?: number | null): string {
  const num = Number(value ?? 0);
  if (Math.abs(num) >= 10_000_000) return `${(num / 10_000_000).toFixed(2)} Cr`;
  if (Math.abs(num) >= 100_000) return `${(num / 100_000).toFixed(2)} L`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)} K`;
  return formatMoney(num, 0);
}

export function formatNumber(value?: number | null, decimals = 0): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function titleCase(value?: string | null): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .split(/[\s_]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function periodOptions(count = 24): { year: number; month: number; label: string }[] {
  const out: { year: number; month: number; label: string }[] = [];
  const now = new Date();
  for (let i = 0; i < count; i += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      label: monthLabel(date.getFullYear(), date.getMonth() + 1)
    });
  }
  return out;
}

export function statusTone(status?: string | null): 'ok' | 'warn' | 'err' | 'info' | 'muted' {
  switch ((status ?? '').toUpperCase()) {
    case 'ACTIVE':
    case 'RUNNING':
    case 'APPROVED':
    case 'RECOVERED':
    case 'CLOSED':
    case 'PAID':
      return 'ok';
    case 'IDLE':
    case 'PENDING':
    case 'DRAFT':
    case 'SUSPENDED':
    case 'WORKSHOP':
      return 'warn';
    case 'TERMINATED':
    case 'REJECTED':
    case 'CANCELLED':
    case 'OFF_ROAD':
      return 'err';
    case 'OPEN':
    case 'FINALIZED':
      return 'info';
    default:
      return 'muted';
  }
}

export function daysTone(days: number): 'ok' | 'warn' | 'err' {
  if (days < 0) return 'err';
  if (days <= 15) return 'warn';
  return 'ok';
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 12345.67 -> "Twelve Thousand Three Hundred Forty Five and Sixty Seven Paise Only" */
export function amountInWords(amount: number): string {
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string =>
    n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;

  const threeDigits = (n: number): string => {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    return `${hundred ? `${ones[hundred]} Hundred${rest ? ' ' : ''}` : ''}${rest ? twoDigits(rest) : ''}`;
  };

  const value = Math.max(0, Math.round(Number(amount || 0) * 100) / 100);
  const rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);

  if (rupees === 0 && paise === 0) return 'Zero Only';

  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1000);
  const hundred = rupees % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${threeDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${threeDigits(thousand)} Thousand`);
  if (hundred) parts.push(threeDigits(hundred));

  const rupeeWords = parts.join(' ').trim();
  const paiseWords = paise ? ` and ${twoDigits(paise)} Paise` : '';
  return `${rupeeWords || 'Zero'}${paiseWords} Only`;
}
