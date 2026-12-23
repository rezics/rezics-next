import { sensitiveAction } from './device-approval';
import { securityJsonStringBytes, securityResponseLimits } from '@rezics/auth-contract';
import { createServerFn } from '@tanstack/react-start';
import { readJsonBounded } from './private-auth-json';
import { privateAuthRead } from './private-auth-read';
import { readSecurityIssuerResponse } from './security-response-config';
import { waitForSecurityReply } from './security-target-operation';

export const emailChangeAddressLimit = 254;
export const emailChangeProofLimit = 43;

export type EmailChangeTarget = { accountId: string; sessionId: string };
export type EmailChangePurpose = 'current' | 'new';
type EmailChangeCommand =
  | { action: 'status' }
  | { action: 'start'; newEmail: string; operationId?: string }
  | { action: 'prove'; operationId: string; purpose: EmailChangePurpose; proof: string }
  | { action: 'apply'; operationId: string };

export type EmailChangeRequest = EmailChangeTarget & EmailChangeCommand;
export type EmailChangeState =
  | { kind: 'idle' }
  | {
      kind: 'pending';
      operation_id: string;
      current_email: string;
      new_email: string;
      current_confirmed: boolean;
      new_confirmed: boolean;
      expires_at: string;
    }
  | { kind: 'applying'; operation_id: string }
  | { kind: 'applied'; operation_id: string; notification: 'sent' | 'pending'; sessionEnded?: true };

export type EmailChangeResult =
  | EmailChangeState
  | { kind: 'step-up' | 'signed-out' | 'invalid' | 'denied' | 'refused' | 'unavailable' | 'unknown' | 'failure' };
export type EmailChangeTransport = (request: EmailChangeRequest, signal: AbortSignal) => Promise<EmailChangeResult>;

const responseByteLimit =
  160 +
  securityJsonStringBytes(36) +
  2 * securityJsonStringBytes(emailChangeAddressLimit) +
  securityJsonStringBytes(securityResponseLimits.date);

const issuerPaths = {
  status: '/email-change/status',
  start: '/email-change/start',
  prove: '/email-change/prove',
  apply: '/email-change/apply',
} as const;

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return (
    record(value) && Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key))
  );
}

function boundedText(value: unknown, limit: number): value is string {
  return (
    typeof value === 'string' && value.length > 0 && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

function uuid(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
  );
}

export function isEmailChangeAddress(value: unknown): value is string {
  return boundedText(value, emailChangeAddressLimit) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);
}

export function isEmailChangeProof(value: unknown): value is string {
  return typeof value === 'string' && value.length === emailChangeProofLimit && /^[A-Za-z0-9_-]+$/u.test(value);
}

function readRequest(value: unknown): EmailChangeRequest {
  if (
    record(value) &&
    boundedText(value.accountId, securityResponseLimits.id) &&
    boundedText(value.sessionId, securityResponseLimits.id)
  ) {
    const target = { accountId: value.accountId, sessionId: value.sessionId };
    const keys = ['action', 'accountId', 'sessionId'];
    if (value.action === 'status' && exact(value, keys)) return { ...target, action: 'status' };
    const { newEmail, operationId } = value;
    if (value.action === 'start' && isEmailChangeAddress(newEmail)) {
      if (exact(value, [...keys, 'newEmail'])) return { ...target, action: 'start', newEmail };
      if (uuid(operationId) && exact(value, [...keys, 'newEmail', 'operationId'])) {
        return { ...target, action: 'start', newEmail, operationId };
      }
    }
    if (uuid(value.operationId)) {
      if (value.action === 'apply' && exact(value, [...keys, 'operationId'])) {
        return { ...target, action: 'apply', operationId: value.operationId };
      }
      if (
        value.action === 'prove' &&
        exact(value, [...keys, 'operationId', 'purpose', 'proof']) &&
        (value.purpose === 'current' || value.purpose === 'new') &&
        isEmailChangeProof(value.proof)
      ) {
        return {
          ...target,
          action: 'prove',
          operationId: value.operationId,
          purpose: value.purpose,
          proof: value.proof,
        };
      }
    }
  }
  throw new Error('Invalid email change request');
}

function parseState(value: unknown, command: EmailChangeCommand): EmailChangeState | null {
  if (!record(value)) return null;
  if (value.kind === 'idle' && command.action === 'status' && exact(value, ['kind'])) return { kind: 'idle' };
  if (
    !uuid(value.operation_id) ||
    ('operationId' in command && command.operationId !== undefined && command.operationId !== value.operation_id)
  )
    return null;
  const operation_id = value.operation_id;
  if (command.action === 'status' || command.action === 'apply') {
    if (value.kind === 'applying' && exact(value, ['kind', 'operation_id'])) return { kind: 'applying', operation_id };
    if (
      value.kind === 'applied' &&
      exact(value, ['kind', 'operation_id', 'notification']) &&
      (value.notification === 'sent' || value.notification === 'pending')
    ) {
      return { kind: 'applied', operation_id, notification: value.notification };
    }
  }
  if (
    command.action === 'apply' ||
    value.kind !== 'pending' ||
    !exact(value, [
      'kind',
      'operation_id',
      'current_email',
      'new_email',
      'current_confirmed',
      'new_confirmed',
      'expires_at',
    ])
  ) {
    return null;
  }
  const { current_email, new_email, current_confirmed, new_confirmed, expires_at } = value;
  if (
    !isEmailChangeAddress(current_email) ||
    !isEmailChangeAddress(new_email) ||
    current_email.toLowerCase() === new_email.toLowerCase() ||
    typeof current_confirmed !== 'boolean' ||
    typeof new_confirmed !== 'boolean' ||
    !boundedText(expires_at, securityResponseLimits.date) ||
    !Number.isFinite(Date.parse(expires_at)) ||
    (command.action === 'start' && command.newEmail.toLowerCase() !== new_email.toLowerCase()) ||
    (command.action === 'prove' && (command.purpose === 'current' ? !current_confirmed : !new_confirmed))
  ) {
    return null;
  }
  return { kind: 'pending', operation_id, current_email, new_email, current_confirmed, new_confirmed, expires_at };
}

function unconfirmed(command: EmailChangeCommand): EmailChangeResult {
  return command.action === 'status' ? { kind: 'unavailable' } : { kind: 'unknown' };
}

export async function receiveEmailChangeResponse(
  command: EmailChangeCommand,
  response: Response,
  signal: AbortSignal,
): Promise<EmailChangeResult> {
  try {
    const body = await readJsonBounded(response, responseByteLimit, signal);
    if (response.status === 200) return parseState(body, command) ?? unconfirmed(command);
    if (
      response.status === 401 &&
      exact(body, ['error', 'effect_status']) &&
      body.error === 'step_up_required' &&
      body.effect_status === 'not_applied'
    ) {
      return { kind: 'step-up' };
    }
    if (exact(body, ['error']) && body.error === 'authentication_denied') {
      if (response.status === 401) return { kind: 'signed-out' };
      if (response.status === 400) return { kind: 'invalid' };
      if (response.status === 403) return { kind: 'denied' };
    }
    if (
      response.status === 409 &&
      exact(body, ['error', 'code']) &&
      body.error === 'authentication_denied' &&
      body.code === 'stale_review'
    ) {
      return { kind: 'refused' };
    }
  } catch {
    return unconfirmed(command);
  }
  return unconfirmed(command);
}

const requestEmailChange = createServerFn({ method: 'POST' })
  .validator(readRequest)
  .handler(async ({ data }): Promise<EmailChangeResult> => {
    const binding = { reviewed_account_id: data.accountId, reviewed_session_id: data.sessionId };
    const body =
      data.action === 'start'
        ? { ...binding, new_email: data.newEmail, ...(data.operationId ? { operation_id: data.operationId } : {}) }
        : data.action === 'prove'
          ? { ...binding, operation_id: data.operationId, purpose: data.purpose, proof: data.proof }
          : data.action === 'apply'
            ? { ...binding, operation_id: data.operationId }
            : binding;
    try {
      // The issuer checks these reviewed IDs against the request cookie. An admitted apply can outlive its old epoch.
      return await readSecurityIssuerResponse(issuerPaths[data.action], body, async (response, signal) => {
        const result = await receiveEmailChangeResponse(data, response, signal);
        const cookies = response.headers.getSetCookie();
        if (data.action === 'apply' && result.kind === 'applied') {
          if (cookies.length > 0) {
            const { setResponseHeader } = await import('@tanstack/react-start/server');
            setResponseHeader('Set-Cookie', cookies);
            return { ...result, sessionEnded: true };
          }
        } else if (cookies.length > 0) {
          return unconfirmed(data);
        }
        return result;
      });
    } catch {
      return unconfirmed(data);
    }
  });

function receivePageReply(value: unknown, command: EmailChangeCommand): EmailChangeResult {
  if (
    command.action === 'apply' &&
    exact(value, ['kind', 'operation_id', 'notification', 'sessionEnded']) &&
    value.sessionEnded === true
  ) {
    const { kind, operation_id, notification } = value;
    const state = parseState({ kind, operation_id, notification }, command);
    if (state?.kind === 'applied') return { ...state, sessionEnded: true };
  }
  const state = parseState(value, command);
  if (state) return state;
  if (exact(value, ['kind'])) {
    switch (value.kind) {
      case 'step-up':
      case 'signed-out':
      case 'invalid':
      case 'denied':
      case 'refused':
        return { kind: value.kind };
    }
  }
  return unconfirmed(command);
}

export async function performEmailChange(
  request: EmailChangeRequest,
  signal: AbortSignal,
  source?: EmailChangeTransport,
  protectedAccount = false,
): Promise<EmailChangeResult> {
  let headers: Record<string, string> = {};
  if (protectedAccount && !source && (request.action === 'start' || request.action === 'apply')) {
    try {
      headers = await sensitiveAction(
        request.accountId,
        'email-' + request.action,
        request.action === 'start' ? request.newEmail : request.operationId,
      );
    } catch {
      return { kind: 'denied' };
    }
  }
  const dispatch = (requestSignal: AbortSignal) =>
    source ? source(request, requestSignal) : requestEmailChange({ data: request, signal: requestSignal, headers });
  const receive = (value: unknown) => receivePageReply(value, request);
  if (request.action !== 'status') return waitForSecurityReply(dispatch, receive, signal);
  try {
    return receive(await privateAuthRead(dispatch, signal));
  } catch {
    return { kind: 'unavailable' };
  }
}
