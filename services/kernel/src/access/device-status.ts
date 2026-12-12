import {
  DEVICE_STATUS_PATH,
  deviceStatusBinding,
  isInteractiveAuthenticationMethods,
  isLauncherScopeSet,
} from '@rezics/auth-contract';
import { createHash } from 'node:crypto';
import type { JWTPayload } from 'jose';
import type { AuthenticationConfig } from './authenticate.ts';
import type { AccessContext, AuthenticationContext } from './check.ts';
import { remaining, within } from './deadline.ts';
import { AccessUnavailableError, throwAccessUnavailable } from './unavailable.ts';
import { DEVICE_STATUS_WORK } from './authentication-work.ts';

const digest = /^[A-Za-z0-9_-]{43}$/;

/** Only for an already verified public Launcher JWT. A cached signature never caches a live decision. */
export async function activeDevice(
  config: AuthenticationConfig,
  payload: JWTPayload,
  context: AccessContext & AuthenticationContext,
): Promise<boolean> {
  const { grant_id, device_check, sid, scope, amr, exp } = payload;
  if (
    typeof grant_id !== 'string' ||
    !digest.test(grant_id) ||
    typeof device_check !== 'string' ||
    !digest.test(device_check) ||
    typeof sid !== 'string' ||
    !sid ||
    sid.length > 1024 ||
    typeof scope !== 'string' ||
    !isLauncherScopeSet(scope.split(' ')) ||
    !isInteractiveAuthenticationMethods(amr) ||
    Object.hasOwn(payload, 'requested_by')
  )
    return false;
  const binding = createHash('sha256')
    .update(
      deviceStatusBinding(sid, payload.sub!, payload.authn_epoch as number, payload.auth_time as number, amr, scope),
    )
    .digest('base64url');
  const body = JSON.stringify({ grant_id, device_check, binding, exp });
  const bytes = Buffer.byteLength(body);
  if (bytes > DEVICE_STATUS_WORK.bytes) return false;

  const check = async () => {
    const deadline = Math.min(context.deadline, Date.now() + 3000);
    const timeout = AbortSignal.timeout(remaining(deadline));
    const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
    const request = new Request(config.issuer + DEVICE_STATUS_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit',
      signal,
    });
    try {
      const response = await within(deadline, () =>
        config.deviceStatusFetch ? config.deviceStatusFetch(request) : fetch(request),
      );
      if (response.body) await within(deadline, () => response.body!.cancel());
      if (response.status === 401 || response.status === 403) return false;
      if (response.redirected || response.status !== 204 || response.headers.get('x-rezics-device-status') !== 'active')
        throw new AccessUnavailableError('overloaded');
      return true;
    } catch (error) {
      context.signal?.throwIfAborted();
      throwAccessUnavailable(error, deadline);
      throw new AccessUnavailableError('overloaded');
    }
  };

  return context.work
    ? context.work.run(
        'access.authentication.device-status',
        DEVICE_STATUS_WORK,
        check,
        () => ({ ...DEVICE_STATUS_WORK, bytes }),
        'owner',
        context.deadline,
      )
    : check();
}
