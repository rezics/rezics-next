import { Type as t } from 'typebox';
import { AgentError, id, type AgentContext } from './runtime.ts';

export const confirmed = { key: id, confirmed: t.Literal(true) };
export const revision = t.Integer({ minimum: 1, maximum: 2_147_483_646 });
export const vocabulary = t.String({ pattern: '^[a-z][a-z0-9_.-]{0,63}$' });
export const page = {
  cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 20, default: 6 })),
};

// On a partially granted tool, check the chosen branch before starting a multi-step command.
export function requireOperations(context: AgentContext, ...operations: string[]) {
  if (operations.some((operation) => !context.allows(operation)))
    throw new AgentError('Check the host grant for this Library selection before continuing.', {
      code: 'access_required',
      next: 'check_access',
    });
}

export function invalid(message: string): never {
  throw new AgentError(message, { code: 'invalid_arguments', next: 'inspect_schema' });
}

export function unexpected(): never {
  throw new AgentError('The Library response does not match the selection. Read the original selection again.', {
    code: 'invalid_response',
    next: 'review_state',
  });
}

export function checkPage(
  rows: readonly unknown[],
  next: string | null,
  selection: { limit?: number; cursor?: string },
  maxLength = 4096,
) {
  if (
    !Array.isArray(rows) ||
    rows.length > (selection.limit ?? 6) ||
    (next !== null &&
      (typeof next !== 'string' || !next.length || next.length > maxLength || next === selection.cursor))
  )
    unexpected();
}

export function uncertain(): never {
  throw new AgentError('Unconfirmed Library receipt. Check state and retry only with the original key and payload.', {
    code: 'invalid_receipt',
    next: 'reconcile',
    effect_status: 'unknown',
  });
}

// A replay can return a valid older receipt. A failed verification cannot undo that write.
export async function readBack<R, T>(receipt: R, read: () => Promise<T>, matches: (value: T) => boolean) {
  try {
    const current = await read();
    return { receipt, verification: matches(current) ? 'current' : 'changed', current };
  } catch (error) {
    const failure = error instanceof AgentError ? error.toJSON() : undefined;
    return {
      receipt,
      verification: 'unavailable',
      recovery: {
        code: failure?.code ?? 'readback_failed',
        next: 'read_state',
        effect_status: 'applied',
        message: 'The command was applied. Read the addressed record again without resubmitting.',
        ...(failure?.status && { status: failure.status }),
        ...(failure?.retryAfterSeconds && { retryAfterSeconds: failure.retryAfterSeconds }),
      },
    };
  }
}
