import {
  ACCOUNT_OPERATION_MAX_ERROR_BYTES,
  parseAccountOperationRefusal,
  type AccountOperationRefusal,
} from '@rezics/auth-contract';
import { AUTH_POST_TIMEOUT_MS } from './api';
import { readJsonBounded } from './private-auth-json';

type Reply<T> =
  | { kind: 'received'; value: T }
  | { kind: 'refused'; status: number; value: AccountOperationRefusal; deferRead?: true };
type Unavailable = { kind: 'unavailable'; deferRead?: true };

/** Each deliberate POST owns one existing lifetime through headers AND body.
 * The send boundary runs synchronously immediately before fetch. Cancellation
 * releases the caller even when fetch or a body stream ignores abort.
 */
export async function sendAccountOperation<T>(
  phase: 'approve' | 'execute',
  body: unknown,
  maxBytes: number,
  parse: (value: unknown) => T | null,
  dispatch: () => boolean,
  caller?: AbortSignal,
): Promise<Reply<T> | Unavailable> {
  const controller = new AbortController();
  const unavailable: Unavailable = { kind: 'unavailable' };
  const cancel = () => controller.abort();
  caller?.addEventListener('abort', cancel, { once: true });
  if (caller?.aborted) cancel();
  const timer = setTimeout(cancel, AUTH_POST_TIMEOUT_MS);
  let onAbort: () => void = () => {};
  try {
    const cancelled = new Promise<Unavailable>((resolve) => {
      onAbort = () => resolve(unavailable);
      controller.signal.addEventListener('abort', onAbort, { once: true });
      if (controller.signal.aborted) onAbort();
    });
    const post = async (): Promise<Reply<T> | Unavailable> => {
      const serialized = JSON.stringify(body);
      controller.signal.throwIfAborted();
      if (!dispatch()) return { kind: 'unavailable' };
      const response = await fetch(`/account-operations/${phase}`, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
        signal: controller.signal,
      });
      // A malformed refusal still carries the endpoint's access and wait restrictions.
      if (response.headers.has('retry-after') || [401, 403, 429].includes(response.status))
        unavailable.deferRead = true;
      const value = await readJsonBounded(
        response,
        response.status === 200 ? maxBytes : ACCOUNT_OPERATION_MAX_ERROR_BYTES,
        controller.signal,
      );
      if (response.status === 200) {
        const admitted = parse(value);
        return admitted ? { kind: 'received', value: admitted } : unavailable;
      }
      const refusal = parseAccountOperationRefusal(value, response.status);
      return refusal
        ? {
            kind: 'refused',
            status: response.status,
            value: refusal,
            ...(response.headers.has('retry-after') ? { deferRead: true as const } : {}),
          }
        : unavailable;
    };
    return await Promise.race([cancelled, post()]);
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', cancel);
    controller.signal.removeEventListener('abort', onAbort);
  }
}
