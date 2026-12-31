import { expect } from 'bun:test';
import { calculateJwkThumbprint, SignJWT, generateKeyPair, exportJWK } from 'jose';
import { createProofKey, signDPoP } from '@rezics/auth-contract/dpop';
import { isDeviceClientId } from '@rezics/auth-contract';
import { createKernelClient } from '@rezics/client';
import type { createKernel } from '../../src/http/kernel.ts';

const pair = await generateKeyPair('ES256');
const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'private-records', alg: 'ES256' };
export const firstPartyAuth = {
  issuer: 'https://data.test',
  audience: 'https://api.test',
  jwksUrl: 'https://data.test/jwks',
  fetch: async () => Response.json({ keys: [jwk] }),
  deviceStatusFetch: async () => new Response(null, { status: 204, headers: { 'x-rezics-device-status': 'active' } }),
};

/** Use the real signed Website bearer and device proof paths against the private API. */
export function firstPartyCredentials(kernel: Pick<ReturnType<typeof createKernel>, 'handle'>) {
  const auth = firstPartyAuth;
  return async function credential(accountId: string, scope: string, clientId: string, requestedBy?: string) {
    const key = isDeviceClientId(clientId) ? await createProofKey() : null;
    const bearer = await new SignJWT({
      client_id: clientId,
      scope,
      authn_epoch: 1,
      auth_time: Math.floor(Date.now() / 1000),
      amr: ['pwd'],
      ...(key && {
        cnf: { jkt: await calculateJwkThumbprint(key) },
        grant_id: 'd'.repeat(43),
        device_check: 'p'.repeat(43),
      }),
      ...(requestedBy && { requested_by: requestedBy }),
      sid: crypto.randomUUID(),
    })
      .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
      .setIssuer(auth.issuer)
      .setAudience(auth.audience)
      .setSubject(accountId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(pair.privateKey);
    return createKernelClient(auth.audience, {
      headers: { authorization: (key ? 'DPoP ' : 'Bearer ') + bearer },
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        if (key) request.headers.set('DPoP', await signDPoP(key, request.method, new URL(request.url), bearer));
        const response = await kernel.handle(request);
        const catalogue = ['/v1/platform/exposure', '/v1/openapi.json'].includes(new URL(request.url).pathname);
        expect(response.headers.get('cache-control')).toBe(catalogue ? 'no-store' : 'private, no-store');
        return response;
      }) as typeof fetch,
    });
  };
}
