import { GrantDeniedError } from '../../access/contract/index.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { quotaError } from './objects.ts';

export function driveFailure(error: unknown): never {
  if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
  if (error instanceof ProblemError && error.code === 'private_file_integrity') throw new ProblemError('conflict');
  if (error instanceof Error && 'code' in error)
    switch (error.code) {
      case 'RZ404':
        throw new ProblemError('not_found');
      case 'RZ400':
      case '22007':
      case '22008':
      case '22P02':
      case '22P05':
        throw new ProblemError('invalid_request');
      case 'RZ409':
      case '23505':
        throw new ProblemError('conflict');
      case 'RZ412':
        throw new ProblemError('precondition_failed');
    }
  quotaError(error);
}
