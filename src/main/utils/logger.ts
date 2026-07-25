import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsDir } from './paths';
import { nowTimestamp, toIsoDate } from './dates';

/**
 * Minimal file logger. Offline installations have no telemetry, so the log file
 * is the only forensic trail available to whoever supports the installation.
 */

type Level = 'INFO' | 'WARN' | 'ERROR';

function write(level: Level, message: string): void {
  const line = `[${nowTimestamp()}] ${level} ${message}`;
  if (level === 'ERROR') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.log(line);
  try {
    appendFileSync(join(logsDir(), `app-${toIsoDate(new Date())}.log`), `${line}\n`, 'utf8');
  } catch {
    /* logging must never break the application */
  }
}

export const log = {
  info: (message: string) => write('INFO', message),
  warn: (message: string) => write('WARN', message),
  error: (message: string, error?: unknown) => {
    const detail = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : error ? String(error) : '';
    write('ERROR', detail ? `${message} :: ${detail}` : message);
  }
};
