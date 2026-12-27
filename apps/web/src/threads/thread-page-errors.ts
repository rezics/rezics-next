import { notFound } from '@tanstack/react-router';
import { problemCode } from '../kernel/problem-code';

class ThreadCredentialChallenge extends Error {
  readonly name = 'ThreadCredentialChallenge';
  readonly code = 'invalid_credentials';
}

export function isThreadCredentialChallenge(error: unknown): boolean {
  return (
    error instanceof ThreadCredentialChallenge ||
    (!!error &&
      typeof error === 'object' &&
      'name' in error &&
      error.name === 'ThreadCredentialChallenge' &&
      'code' in error &&
      error.code === 'invalid_credentials')
  );
}

/** The title, locator and page must agree on the difference between a miss and rejected credentials. */
export function checkThreadRead<T>(
  result: { error?: unknown; status?: number; data?: T | null },
  resource: string,
  personal: boolean,
): NonNullable<T> {
  if (result.error) {
    if (result.status === 404) throw notFound();
    if (personal && result.status === 401 && problemCode(result.error) === 'invalid_credentials')
      throw new ThreadCredentialChallenge('invalid_credentials');
    throw new Error(`Kernel ${resource} read failed`);
  }
  return result.data as NonNullable<T>;
}

export class ThreadPageCursorError extends Error {
  readonly code = 'invalid_cursor';
  readonly name = 'ThreadPageCursorError';
}

export function isThreadPageCursorError(error: unknown): boolean {
  return (
    error instanceof ThreadPageCursorError ||
    (!!error &&
      typeof error === 'object' &&
      'name' in error &&
      error.name === 'ThreadPageCursorError' &&
      'code' in error &&
      error.code === 'invalid_cursor')
  );
}
