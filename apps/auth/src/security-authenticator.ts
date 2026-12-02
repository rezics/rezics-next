import { authPostBounded } from './api';

export type AuthenticatorTarget = Readonly<{ accountId: string; sessionId: string }>;
export type AuthenticatorStatus =
  | Readonly<{ kind: 'step-up' }>
  | Readonly<{ kind: 'managed'; factorId: string | null; stepUpRequired: boolean }>;
export type AuthenticatorEnrollment = Readonly<{ setupId: string; uri: string; secret: string }>;
export type BackupCodes = Readonly<{ codes: readonly string[]; reauthenticate: boolean }>;
export type AuthenticatorOperation = 'enable' | 'replace' | 'rotate' | 'disable';
type AuthenticatorCommand =
  | { path: 'setup'; code?: string }
  | { path: 'confirm'; setupId: string; code: string }
  | { path: 'rotate' | 'disable'; code: string };
export type AuthenticatorResult =
  | { kind: 'setup'; enrollment: AuthenticatorEnrollment }
  | { kind: 'codes'; backup: BackupCodes }
  | { kind: 'disabled' }
  | { kind: 'invalid' | 'step-up' | 'stale' | 'closed' | 'signed-out' | 'unknown' }
  | { kind: 'rate-limited'; retryAfter: string | null };

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export async function readAuthenticatorStatus(
  target: AuthenticatorTarget,
  signal: AbortSignal,
): Promise<AuthenticatorStatus | null> {
  const response = await authPostBounded('/authenticator/status', {}, 2048, signal);
  const body = response.body;
  if (!response.ok || !record(body) || body.account_id !== target.accountId || body.session_id !== target.sessionId)
    return null;
  if (Object.keys(body).length === 3 && body.step_up_required === true) return { kind: 'step-up' };
  if (
    typeof body.enabled !== 'boolean' ||
    typeof body.step_up_required !== 'boolean' ||
    body.enabled !== (body.factor_id !== null) ||
    (body.factor_id !== null && !identifier(body.factor_id))
  )
    return null;
  return { kind: 'managed', factorId: body.factor_id, stepUpRequired: body.step_up_required };
}

function parseEnrollment(body: unknown): AuthenticatorEnrollment | null {
  if (
    !record(body) ||
    !identifier(body.setup_id) ||
    typeof body.uri !== 'string' ||
    body.uri.length > 512 ||
    typeof body.secret !== 'string' ||
    !/^[A-Z2-7]{16,64}$/.test(body.secret)
  )
    return null;
  try {
    const url = new URL(body.uri);
    if (url.protocol !== 'otpauth:' || url.hostname !== 'totp' || url.searchParams.get('secret') !== body.secret)
      return null;
  } catch {
    return null;
  }
  return { setupId: body.setup_id, uri: body.uri, secret: body.secret };
}

function parseBackupCodes(body: unknown): BackupCodes | null {
  if (
    !record(body) ||
    !Array.isArray(body.backup_codes) ||
    body.backup_codes.length < 1 ||
    body.backup_codes.length > 20 ||
    !body.backup_codes.every((value) => typeof value === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(value)) ||
    (body.reauthenticate !== undefined && typeof body.reauthenticate !== 'boolean')
  )
    return null;
  return { codes: body.backup_codes, reauthenticate: body.reauthenticate === true };
}

export async function sendAuthenticatorCommand(
  target: AuthenticatorTarget,
  factorId: string | null,
  command: AuthenticatorCommand,
  signal: AbortSignal,
): Promise<AuthenticatorResult> {
  const response = await authPostBounded(
    `/authenticator/${command.path}`,
    {
      reviewed_account_id: target.accountId,
      factor_id: factorId,
      ...(command.code ? { code: command.code } : {}),
      ...(command.path === 'confirm' ? { setup_id: command.setupId } : {}),
    },
    4096,
    signal,
  );
  if (response.ok) {
    if (command.path === 'setup') {
      const enrollment = parseEnrollment(response.body);
      return enrollment ? { kind: 'setup', enrollment } : { kind: 'unknown' };
    }
    if (command.path === 'disable') {
      return record(response.body) && response.body.success === true ? { kind: 'disabled' } : { kind: 'unknown' };
    }
    const backup = parseBackupCodes(response.body);
    return backup ? { kind: 'codes', backup } : { kind: 'unknown' };
  }
  const error = record(response.body) ? response.body.error : null;
  if (response.status === 429) return { kind: 'rate-limited', retryAfter: response.retryAfter };
  if (response.status === 409) return { kind: 'stale' };
  if (response.status === 403) return { kind: 'closed' };
  if (response.status === 401) {
    if (error === 'invalid_authenticator_code') return { kind: 'invalid' };
    if (error === 'step_up_required') return { kind: 'step-up' };
    return { kind: 'signed-out' };
  }
  return { kind: 'unknown' };
}

export type AuthenticatorTransport = Readonly<{
  read: typeof readAuthenticatorStatus;
  send: typeof sendAuthenticatorCommand;
}>;

export const authenticatorTransport: AuthenticatorTransport = {
  read: readAuthenticatorStatus,
  send: sendAuthenticatorCommand,
};
