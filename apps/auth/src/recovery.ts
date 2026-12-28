import {
  isRecoveryAcknowledgement,
  isRecoveryNativeError,
  recoveryResponseByteBounds,
  type RecoveryAcknowledgement,
} from '@rezics/auth-contract';
import { failureMessage, type AuthPostResult } from './api';
import { privateAuthRead } from './private-auth-read';
import { readJsonBounded } from './private-auth-json';
import type { RecoveryContinuation } from './recovery-navigation';

// Only the mounted attempt owns this submission. Never store it or use it as
// native success/cancellation evidence. The token and password bind one effect.
export type RecoverySubmission = Readonly<{ account_id: string; token: string; new_password: string }>;
export type RecoveryStartSubmission = Readonly<{ email: string; continuation?: RecoveryContinuation }>;
export type RecoveryCommandResult = AuthPostResult<RecoveryAcknowledgement>;

const unavailable = (): RecoveryCommandResult => ({
  ok: false,
  status: 503,
  code: 'unavailable',
  retryAfter: null,
});

async function submitRecovery(
  phase: 'start' | 'complete',
  submission: RecoveryStartSubmission | RecoverySubmission,
): Promise<RecoveryCommandResult> {
  try {
    return await privateAuthRead(async (signal) => {
      const response = await fetch(`/recovery/${phase}`, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
        signal,
      });
      const value = await readJsonBounded(
        response,
        response.status === 200 ? recoveryResponseByteBounds.acknowledgement : recoveryResponseByteBounds.nativeError,
        signal,
      );
      if (response.status === 200) return isRecoveryAcknowledgement(value) ? { ok: true, body: value } : unavailable();
      if (!isRecoveryNativeError(value, response.status) || (phase === 'start' && response.status === 401))
        return unavailable();
      const retryAfter = response.headers.get('Retry-After');
      return {
        ok: false,
        status: response.status,
        code: value.error,
        retryAfter: response.status === 429 && retryAfter && /^\d+$/.test(retryAfter) ? retryAfter : null,
      };
    });
  } catch {
    // Once dispatched, transport, stream and decoding errors do not establish refusal.
    return unavailable();
  }
}

export function startRecovery(submission: RecoveryStartSubmission): Promise<RecoveryCommandResult> {
  return submitRecovery('start', submission);
}

export function completeRecovery(submission: RecoverySubmission): Promise<RecoveryCommandResult> {
  return submitRecovery('complete', submission);
}

export function recoverySubmission(accountId: string, token: string, password: string): RecoverySubmission {
  return Object.freeze({ account_id: accountId, token, new_password: password });
}

export function definitiveRecoveryRefusal(result: Exclude<AuthPostResult, { ok: true }>): boolean {
  return result.code === 'authentication_denied' && [400, 401, 429].includes(result.status);
}

export function recoveryFailure(
  result: Exclude<AuthPostResult, { ok: true }>,
  phase: 'start' | 'complete' = 'complete',
): string {
  if (!definitiveRecoveryRefusal(result)) return failureMessage(503, 'unavailable', null);
  if (result.status === 429) return failureMessage(429, 'rate_limited', result.retryAfter);
  if (result.status === 401) return failureMessage(401, 'invalid_recovery', null);
  return failureMessage(400, phase === 'start' ? 'invalid_request' : 'invalid_password', null);
}
