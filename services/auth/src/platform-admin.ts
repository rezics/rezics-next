import {
  ADMIN_REPLY_BYTES,
  adminReplyMatches,
  freshPlatformAdmin,
  isAdminRequest,
  type PlatformAdmin,
} from '@rezics/auth-contract';
import type { AuthService } from './index.ts';
import { readJsonObject, TransportDenied } from './account-operations-transport.ts';

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
  });
}

const refused = (status: number) => reply({ error: 'platform_admin_refused' }, status);

/** Cookie-only Account transport. The home-page navigation hint has no public operation here. */
export async function platformAdminRequest(
  service: AuthService,
  admin: PlatformAdmin | undefined,
  request: Request,
  deadline: number,
): Promise<Response> {
  const url = new URL(request.url);
  const site = request.headers.get('sec-fetch-site');
  if (request.method !== 'POST' || url.search) return refused(400);
  if (
    url.origin !== service.verifier.issuer ||
    request.headers.has('authorization') ||
    request.headers.get('origin') !== service.verifier.issuer ||
    (site !== null && site !== 'same-origin')
  )
    return refused(403);
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return refused(415);
  if (!admin) return refused(503);
  try {
    const input = await readJsonObject(request, 8192);
    if (!isAdminRequest(input) || input.operation === 'discover') return refused(400);
    return await service.internal.withFreshHuman({ headers: request.headers }, async (human) => {
      const live = () => {
        if (request.signal.aborted || Date.now() >= deadline) throw new TransportDenied(503);
        if (!freshPlatformAdmin(human, Date.now() / 1000)) throw new TransportDenied(401);
        if ('viewerId' in input && human.account_id !== input.viewerId) throw new TransportDenied(403);
      };
      live();
      const result = await admin({ human, request: input, deadline });
      if (
        !adminReplyMatches(result, input) ||
        result.viewerId !== human.account_id ||
        Buffer.byteLength(JSON.stringify(result)) > ADMIN_REPLY_BYTES
      )
        throw new TransportDenied(503);
      if (!(await service.internal.isProofSessionCurrent(human))) throw new TransportDenied(401);
      live();
      return reply(result);
    });
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
    return refused(typeof status === 'number' && [400, 401, 403, 409, 413, 415].includes(status) ? status : 503);
  }
}
