/**
 * A single error type crosses the IPC boundary. Handlers convert any thrown
 * error into `{ ok: false, code, error }` so the renderer never has to inspect
 * stack traces and users always see an actionable message.
 */
export class AppError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export const Errors = {
  validation: (message: string) => new AppError('VALIDATION', message),
  notFound: (what: string) => new AppError('NOT_FOUND', `${what} was not found.`),
  duplicate: (what: string) => new AppError('DUPLICATE', `${what} already exists.`),
  forbidden: (message = 'You do not have permission to perform this action.') =>
    new AppError('FORBIDDEN', message),
  unauthorized: (message = 'Please sign in to continue.') => new AppError('UNAUTHORIZED', message),
  conflict: (message: string) => new AppError('CONFLICT', message),
  internal: (message: string) => new AppError('INTERNAL', message)
};

export function describeError(error: unknown): { code: string; message: string } {
  if (error instanceof AppError) return { code: error.code, message: error.message };
  if (error instanceof Error) {
    const message = error.message ?? 'Unexpected error';
    if (/UNIQUE constraint failed/i.test(message)) {
      const column = message.split(':').pop()?.trim() ?? '';
      return { code: 'DUPLICATE', message: `A record with the same ${prettyColumn(column)} already exists.` };
    }
    if (/FOREIGN KEY constraint failed/i.test(message)) {
      return {
        code: 'CONFLICT',
        message: 'This record is linked to other records and cannot be changed or removed.'
      };
    }
    if (/CHECK constraint failed/i.test(message)) {
      return { code: 'VALIDATION', message: 'One of the values is not allowed for this field.' };
    }
    return { code: 'INTERNAL', message };
  }
  return { code: 'INTERNAL', message: String(error) };
}

function prettyColumn(raw: string): string {
  const column = raw.split('.').pop() ?? raw;
  return column.replace(/_/g, ' ').replace(/\bno\b/, 'number').trim() || 'value';
}
