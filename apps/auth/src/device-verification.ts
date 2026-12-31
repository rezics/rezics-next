import {
  DEVICE_AUTHORIZATION_SCOPES,
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_LIFETIMES,
  isDeviceClientId,
  isDeviceName,
  isDeviceScopeSet,
  type DeviceClientId,
  type PersonalAgentLifetime,
} from '@rezics/auth-contract';
import { authPostBounded } from './api';
import { loadSignInPage } from './signin-page';

export const deviceLoginQuery = '?return_to=%2Fdevice';
export const deviceLoginHref = `/login${deviceLoginQuery}`;
export const deviceSwitchAccountHref = `${deviceLoginHref}&prompt=select_account`;

export type DeviceReview = {
  review: string;
  clientId: DeviceClientId;
  clientName: string;
  accountLabel: string;
  deviceName: string | null;
  scopes: string[];
};
export type DeviceDecision = 'approve' | 'deny';

type Failure = { kind: 'signed-out' | 'forbidden' | 'unusable' | 'stale' | 'limited' | 'unavailable' };
const responseBytes = 16384;

export async function deviceViewer(
  origin: string,
  signal: AbortSignal,
): Promise<'signed-in' | 'signed-out' | 'unavailable'> {
  const result = await loadSignInPage(deviceLoginQuery, origin, signal);
  if (result.kind !== 'ready' || result.page.continuation.href !== '/device') return 'unavailable';
  return result.page.viewer.kind;
}

export async function inspectDeviceCode(
  userCode: string,
  signal: AbortSignal,
): Promise<Failure | { kind: 'review'; value: DeviceReview }> {
  const result = await authPostBounded('/device/verify/inspect', { user_code: userCode }, responseBytes, signal);
  if (!result.ok) return failure(result.status);
  const value = parseReview(result.body);
  return value ? { kind: 'review', value } : { kind: 'unavailable' };
}

export async function decideDevice(
  review: string,
  decision: DeviceDecision,
  signal: AbortSignal,
  lifetime?: PersonalAgentLifetime,
): Promise<Failure | { kind: 'approved' | 'denied' }> {
  const result = await authPostBounded(
    '/device/verify/decide',
    { review, decision, ...(decision === 'approve' && lifetime && { lifetime }) },
    responseBytes,
    signal,
  );
  if (!result.ok) return failure(result.status);
  const status = decision === 'approve' ? 'approved' : 'denied';
  if (record(result.body) && result.body.status === status) return { kind: status };
  return { kind: 'unavailable' };
}

function parseReview(value: unknown): DeviceReview | null {
  if (!record(value)) return null;
  const { review, clientId, clientName, accountLabel, deviceName, scopes, lifetimes } = value;
  if (
    !nonEmptyString(review, 4096) ||
    !nonEmptyString(clientName, 100) ||
    !nonEmptyString(accountLabel, 300) ||
    !isDeviceClientId(clientId) ||
    !isDeviceScopeSet(clientId, scopes) ||
    (deviceName !== null && !isDeviceName(deviceName))
  )
    return null;
  if (clientId === PERSONAL_AGENT_CLIENT_ID) {
    if (
      deviceName === null ||
      !Array.isArray(lifetimes) ||
      lifetimes.length !== PERSONAL_AGENT_LIFETIMES.length ||
      !PERSONAL_AGENT_LIFETIMES.every((choice, index) => lifetimes[index] === choice)
    )
      return null;
  } else if (
    lifetimes !== undefined ||
    (deviceName === null &&
      (scopes.length !== DEVICE_AUTHORIZATION_SCOPES.length ||
        !DEVICE_AUTHORIZATION_SCOPES.every((scope) => scopes.includes(scope))))
  )
    return null;
  return { review, clientId, clientName, accountLabel, deviceName, scopes };
}

function failure(status: number): Failure {
  if (status === 401) return { kind: 'signed-out' };
  if (status === 403) return { kind: 'forbidden' };
  if ([400, 404, 410].includes(status)) return { kind: 'unusable' };
  if (status === 409) return { kind: 'stale' };
  if (status === 429) return { kind: 'limited' };
  return { kind: 'unavailable' };
}

function nonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength && value.trim().length > 0;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
