import { createServerFn } from '@tanstack/react-start';
import { securityActionResponseByteBudgets, securityResponseLimits } from '@rezics/auth-contract';
import { readJsonBounded } from './private-auth-json';
import { readNativeSecurityPage } from './security-inventory';
import { readSecurityIssuerResponse } from './security-response-config';
import { waitForSecurityReply } from './security-target-operation';

export type OtherSessionsTarget = { accountId: string; sessionId: string };
export type OtherSessionsResult =
  | { kind: 'accepted'; revokedCount: number; wait?: true }
  | { kind: 'unknown'; wait?: true }
  | { kind: 'failure' | 'signed-out' | 'denied' | 'step-up' };

function exactFields(value: unknown, fields: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}

function sessionId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= securityResponseLimits.id;
}

function target(value: unknown): OtherSessionsTarget {
  if (!exactFields(value, ['accountId', 'sessionId']) || !sessionId(value.accountId) || !sessionId(value.sessionId))
    throw new TypeError('Invalid other-session review');
  return { accountId: value.accountId, sessionId: value.sessionId };
}

function revokedCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < securityResponseLimits.sessions;
}

export async function receiveOtherSessionsResponse(
  response: Response,
  signal: AbortSignal,
): Promise<OtherSessionsResult> {
  try {
    // The command preserves the presented session and never returns a replacement cookie.
    if (response.headers.has('set-cookie') || response.status >= 500) return { kind: 'unknown' };
    const body = await readJsonBounded(response, securityActionResponseByteBudgets.otherSessions, signal);
    if (response.status === 200 && exactFields(body, ['revoked_count']) && revokedCount(body.revoked_count))
      return { kind: 'accepted', revokedCount: body.revoked_count };
    if (
      response.status === 401 &&
      exactFields(body, ['error', 'effect_status']) &&
      body.error === 'step_up_required' &&
      body.effect_status === 'not_applied'
    )
      return { kind: 'step-up' };
    if (
      response.status === 409 &&
      exactFields(body, ['error', 'code']) &&
      body.error === 'authentication_denied' &&
      body.code === 'stale_review'
    )
      return { kind: 'denied' };
    if (exactFields(body, ['error']) && body.error === 'authentication_denied') {
      if (response.status === 401) return { kind: 'signed-out' };
      if (response.status === 403 || response.status === 404) return { kind: 'denied' };
      if (response.status === 400 || response.status === 429) return { kind: 'failure' };
    }
    return { kind: 'unknown' };
  } catch {
    return { kind: 'unknown' };
  }
}

const revokeOthers = createServerFn({ method: 'POST' })
  .validator(target)
  .handler(async ({ data }): Promise<OtherSessionsResult> => {
    // Both native calls use the BFF request's original cookie. The native writer
    // independently compares the reviewed session ID in its guarded transaction.
    const authority = await readNativeSecurityPage();
    if (authority.kind === 'signed-out' || authority.kind === 'denied') return { kind: authority.kind };
    if (authority.kind !== 'ready') return { kind: 'failure' };
    const { viewer, actions } = authority.page;
    if (viewer.account_id !== data.accountId || viewer.session_id !== data.sessionId) return { kind: 'denied' };
    if (actions.revoke_other_sessions === 'step-up-required') return { kind: 'step-up' };
    if (actions.revoke_other_sessions !== 'allowed') return { kind: 'failure' };

    let started = false;
    try {
      return await readSecurityIssuerResponse(
        '/sessions/revoke-others',
        { current_session_id: data.sessionId },
        async (response, signal) => {
          const result = await receiveOtherSessionsResponse(response, signal);
          if (
            (result.kind === 'accepted' || result.kind === 'unknown') &&
            (response.headers.has('set-cookie') ||
              [401, 403, 429].includes(response.status) ||
              response.headers.has('retry-after'))
          )
            return { ...result, wait: true as const };
          return result;
        },
        () => {
          started = true;
        },
      );
    } catch {
      return { kind: started ? 'unknown' : 'failure' };
    }
  });

function parseOtherSessionsReply(value: unknown): OtherSessionsResult {
  if (exactFields(value, ['kind', 'wait']) && value.kind === 'unknown' && value.wait === true)
    return { kind: 'unknown', wait: true };
  if (
    exactFields(value, ['kind', 'revokedCount', 'wait']) &&
    value.kind === 'accepted' &&
    value.wait === true &&
    revokedCount(value.revokedCount)
  )
    return { kind: 'accepted', wait: true, revokedCount: value.revokedCount };
  if (exactFields(value, ['kind', 'revokedCount']) && value.kind === 'accepted' && revokedCount(value.revokedCount))
    return { kind: 'accepted', revokedCount: value.revokedCount };
  if (exactFields(value, ['kind'])) {
    switch (value.kind) {
      case 'unknown':
      case 'failure':
      case 'signed-out':
      case 'denied':
      case 'step-up':
        return { kind: value.kind };
    }
  }
  return { kind: 'unknown' };
}

export function performOtherSessionsAction(
  value: OtherSessionsTarget,
  caller?: AbortSignal,
  dispatch = (target: OtherSessionsTarget, signal: AbortSignal) => revokeOthers({ data: target, signal }),
): Promise<OtherSessionsResult> {
  return waitForSecurityReply((signal) => dispatch(value, signal), parseOtherSessionsReply, caller);
}
