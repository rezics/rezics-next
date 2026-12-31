import { verifyDPoP, proofLimit } from '@rezics/auth-contract/dpop';
import {
  DEVICE_STATUS_PATH,
  deviceStatusBinding,
  isInteractiveAuthenticationMethods,
  isDeviceClientId,
  isDeviceScopeSet,
} from '@rezics/auth-contract';
import { createHash } from 'node:crypto';
import type { JWTPayload } from 'jose';
import type { AuthenticationConfig } from './authenticate.ts';
import { AuthenticationError, type AccessContext, type AuthenticationContext } from './check.ts';
import { remaining, within } from './deadline.ts';
import { AccessUnavailableError, throwAccessUnavailable } from './unavailable.ts';
import { deviceStatusWork } from './authentication-work.ts';

const digest = /^[A-Za-z0-9_-]{43}$/;

/** Only for an already verified public device JWT. A cached signature never caches a live decision. */
export async function activeDevice(
  config: AuthenticationConfig,
  payload: JWTPayload,
  context: AccessContext & AuthenticationContext,
  resource: Request,
  token: string,
): Promise<boolean> {
  const { grant_id, device_check, sid, scope, amr, exp } = payload;
  const jkt = (payload.cnf as { jkt?: unknown } | undefined)?.jkt;
  const proof = resource.headers.get('dpop');
  const target = new URL(resource.url);
  const audience = new URL(config.audience);
  // The TLS terminator preserves Host. Never derive a signing origin from forwarded headers.
  if (target.protocol === 'http:' && target.host === audience.host) target.protocol = audience.protocol;
  const local =
    config.audience === 'https://api.rezics.test' &&
    target.protocol === 'http:' &&
    ['127.0.0.1', '[::1]', 'localhost'].includes(target.hostname);
  if (
    (!local && target.origin !== audience.origin) ||
    !proof ||
    proof.length > proofLimit ||
    typeof jkt !== 'string' ||
    !digest.test(jkt) ||
    typeof grant_id !== 'string' ||
    !digest.test(grant_id) ||
    typeof device_check !== 'string' ||
    !digest.test(device_check) ||
    typeof sid !== 'string' ||
    !sid ||
    sid.length > 1024 ||
    typeof scope !== 'string' ||
    !isDeviceClientId(payload.client_id) ||
    !isDeviceScopeSet(payload.client_id, scope.split(' ')) ||
    !isInteractiveAuthenticationMethods(amr) ||
    Object.hasOwn(payload, 'requested_by')
  )
    return false;
  const binding = createHash('sha256')
    .update(
      deviceStatusBinding(
        sid,
        payload.sub!,
        payload.authn_epoch as number,
        payload.auth_time as number,
        amr,
        scope,
        jkt,
      ),
    )
    .digest('base64url');
  let bytes = Buffer.byteLength(proof);
  if (bytes > proofLimit) return false;
  const statusWork = deviceStatusWork();
  const check = async () => {
    const key = await verifyDPoP(proof, resource.method, target, token);
    if (!key) throw new AuthenticationError(401, 'DPoP error="invalid_dpop_proof"');
    if (key.jkt !== jkt) return false;
    const body = JSON.stringify({
      client_id: payload.client_id,
      catalogue: context.operationId === 'openapi.read',
      grant_id,
      device_check,
      binding,
      exp,
      replay: key.replay,
    });
    bytes += Buffer.byteLength(body);
    if (bytes > statusWork.bytes) return false;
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
        statusWork,
        check,
        () => ({ ...statusWork, bytes }),
        'owner',
        context.deadline,
      )
    : check();
}
