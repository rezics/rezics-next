import { readWithin } from '../management/read-deadline';
import type { Request, Response } from './contract';

export async function requestPublishing(
  viewer: string,
  token: string,
  request: Request,
  caller?: AbortSignal,
): Promise<Response> {
  try {
    return await readWithin(
      async (signal) => {
        const { publishingAccess } = await import('./actions');
        signal.throwIfAborted();
        return publishingAccess({ data: { viewer, request }, signal, headers: { 'X-CSRF-Token': token } });
      },
      caller,
      20_000,
    );
  } catch {
    return { state: request.op === 'grant' || request.op === 'revoke' ? 'uncertain' : 'unavailable' };
  }
}
