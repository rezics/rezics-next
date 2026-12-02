import {
  isOperatorPageId,
  isOperatorPageVersion,
  managementOperationProfile,
  isInteractiveAuthenticationMethods,
  type SessionProof,
} from '@rezics/auth-contract';
import type { AuthService } from './index.ts';
import { readJsonObject, TransportDenied } from './account-operations-transport.ts';
import { securityId } from './security-response-bounds.ts';

export interface OperatorOpeningPageAccess {
  readOperatorOpeningPage(input: {
    human: SessionProof;
    subjectAccountId: string;
    operatorAccountId: string;
    deadline: number;
  }): Promise<{
    stage: 'current';
    viewer: { accountId: string };
    subject: { id: string; kind: 'actor' };
    operator: { id: string; kind: 'actor' | 'organization' };
    relation: { reservationId: string; version: string };
    disclosure: 'unavailable';
    allowedActions: ['opening'];
  } | null>;
}
export const OPERATOR_OPENING_PAGE_PATH = '/account-management/operators/opening-page';
/** One cookie-authenticated page observation. An observation never authorizes submission. */
export function operatorOpeningPageTransport(
  service: AuthService,
  fallback: (request: Request) => Promise<Response>,
  access?: OperatorOpeningPageAccess,
) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname !== OPERATOR_OPENING_PAGE_PATH) return fallback(request);
    const response = (body: unknown, status = 200) =>
      Response.json(body, {
        status,
        headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
      });
    if (
      request.method !== 'POST' ||
      url.search ||
      request.headers.has('authorization') ||
      request.headers.get('origin') !== new URL(service.verifier.issuer).origin ||
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json'
    )
      return response({ stage: 'refused' }, 400);
    try {
      const body = await readJsonObject(request);
      if (
        Object.keys(body).sort().join(',') !== 'operatorAccountId,subjectAccountId' ||
        !isOperatorPageId(body.subjectAccountId) ||
        !isOperatorPageId(body.operatorAccountId)
      )
        throw new TransportDenied(400);
      if (!access) return response({ stage: 'unavailable' }, 503);
      const deadline = Date.now() + 10_000;
      const page = await service.internal.withFreshHuman({ headers: request.headers }, async (human) => {
        const profile = managementOperationProfile('opening');
        if (
          human.client_id !== profile.client_id ||
          JSON.stringify(human.scope) !== JSON.stringify(profile.scope) ||
          !isInteractiveAuthenticationMethods(human.amr)
        )
          throw new TransportDenied(403);
        const result = await access.readOperatorOpeningPage({
          human,
          subjectAccountId: body.subjectAccountId as string,
          operatorAccountId: body.operatorAccountId as string,
          deadline,
        });
        await service.internal.accessTokenForProof(human);
        if (!result) throw new TransportDenied(403);
        // Imported native fields must fit the closed page before serialization.
        if (
          !isOperatorPageId(result.relation.reservationId) ||
          !isOperatorPageVersion(result.relation.version) ||
          !['actor', 'organization'].includes(result.operator.kind)
        )
          throw new Error('Invalid opening page projection');
        // Selected IDs come from the admitted request; no port extension is echoed.
        return {
          stage: 'current',
          viewer: { accountId: securityId(human.account_id) },
          subject: { id: body.subjectAccountId, kind: 'actor' },
          operator: { id: body.operatorAccountId, kind: result.operator.kind },
          relation: { reservationId: result.relation.reservationId, version: result.relation.version },
          disclosure: 'unavailable',
          allowedActions: ['opening'],
        };
      });
      return response(page);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'step_up_required')
        return response({ stage: 'step-up' }, 401);
      const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
      if (typeof status === 'number' && [400, 401, 403, 409, 413].includes(status))
        return response({ stage: 'refused' }, status);
      return response({ stage: 'unavailable' }, 503);
    }
  };
}
