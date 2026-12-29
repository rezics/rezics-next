import { DEVICE_AUTHORIZATION_SCOPES, isDeviceName, isLibraryDeviceScopeSet } from '@rezics/auth-contract';
import { authPostBounded } from './api';
import { loadSignInPage } from './signin-page';

export const deviceLoginQuery = '?return_to=%2Fdevice';
export const deviceLoginHref = `/login${deviceLoginQuery}`;
export const deviceSwitchAccountHref = `${deviceLoginHref}&prompt=select_account`;

export type DeviceReview = {
  review: string;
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
): Promise<Failure | { kind: 'approved' | 'denied' }> {
  const result = await authPostBounded('/device/verify/decide', { review, decision }, responseBytes, signal);
  if (!result.ok) return failure(result.status);
  const status = decision === 'approve' ? 'approved' : 'denied';
  if (record(result.body) && result.body.status === status) return { kind: status };
  return { kind: 'unavailable' };
}

function parseReview(value: unknown): DeviceReview | null {
  if (!record(value)) return null;
  const { review, clientName, accountLabel, deviceName, scopes } = value;
  if (
    !nonEmptyString(review, 4096) ||
    !nonEmptyString(clientName, 100) ||
    !nonEmptyString(accountLabel, 300) ||
    !isLibraryDeviceScopeSet(scopes) ||
    (deviceName === null
      ? scopes.length !== DEVICE_AUTHORIZATION_SCOPES.length ||
        !DEVICE_AUTHORIZATION_SCOPES.every((scope) => scopes.includes(scope))
      : !isDeviceName(deviceName))
  )
    return null;
  return { review, clientName, accountLabel, deviceName, scopes };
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
