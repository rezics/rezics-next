import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader } from '../session/expected-reader';
import { freshPrivateRequest, prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { UUID } from './price';
import { benefitCreatorName, capturedBenefit } from './benefit';

const ENTITLEMENTS_PAGE_SIZE = 20;
type NativePage = NonNullable<Awaited<ReturnType<KernelClient['entitlements']['get']>>['data']>;
export type BuyerEntitlement = NativePage['entitlements'][number];
export type EntitlementsRead<T> =
  | { kind: 'ready'; data: T }
  | { kind: 'denied' | 'unavailable' | 'preparing' | 'cursor-error' };
export type BuyerEntitlementsPage = EntitlementsRead<NativePage>;
export type BuyerEntitlementPage = EntitlementsRead<BuyerEntitlement> & { creatorName?: string | undefined };
export type EntitlementsAddress =
  | { kind: 'list'; locale: string; cursor: string | null }
  | { kind: 'detail'; locale: string; id: string };
export type BuyerEntitlementsCurrentRead<T = BuyerEntitlementsPage> = {
  sessionSubject: string | null;
  requested: EntitlementsAddress;
  page: T;
};
export type BuyerEntitlementCurrentRead = BuyerEntitlementsCurrentRead<BuyerEntitlementPage>;

async function prepareBuyer(request: Request, sessionEnv: Partial<SessionEnv>) {
  const expected = request.headers.get('X-Receipt-Buyer');
  const token = request.headers.get('X-CSRF-Token');
  if (expected !== null && token !== null) {
    if (request.headers.has('authorization')) return null;
    const authorization = await prepareExpectedReader(request, sessionEnv, {
      expectedReader: expected,
      expectedCredential: token,
    });
    return authorization ? { authorization, subject: expected } : null;
  }
  if (await prepareSession(request, sessionEnv)) return null;
  const authorization = viewerCredential(request);
  if (!authorization) return null;
  // Snapshot the association consumed by this native call, before IO or optional enrichment.
  // Explicit bearer authority is still supported, but does not identify a browser session.
  const subject = request.headers.has('authorization') ? null : sessionSubject(request) || null;
  if (expected !== null && (!subject || subject !== expected)) return null;
  return { authorization, subject };
}

function failure(status: number, headers?: HeadersInit): Exclude<BuyerEntitlementsPage, { kind: 'ready' }> {
  if (status === 401 || status === 403 || status === 404) return { kind: 'denied' };
  if (status === 400 || status === 409) return { kind: 'cursor-error' };
  if (status === 202 && !new Headers(headers).has('retry-after')) return { kind: 'preparing' };
  return { kind: 'unavailable' };
}

function validRecord(row: BuyerEntitlement): boolean {
  return (
    [row.id, row.orderId, row.offerId, row.targetSubjectId].every((id) => UUID.test(id)) &&
    Number.isFinite(Date.parse(row.grantedAt)) &&
    typeof row.active === 'boolean' &&
    (row.revokedAt === null || Number.isFinite(Date.parse(row.revokedAt))) &&
    (row.revokeReason === null || row.revokeReason === 'refund' || row.revokeReason === 'dispute') &&
    (row.summary === null || row.summary.id === row.targetSubjectId) &&
    row.contentEdition !== undefined &&
    row.contentPost !== undefined &&
    capturedBenefit(row.contentEdition, row.targetSubjectId, row.contentPost).kind !== 'unavailable'
  );
}

/** One owner-self keyset page; native code batches the disclosed summaries within this same bounded read. */
export async function loadBuyerEntitlementsCurrent(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { locale: string; cursor?: string },
): Promise<BuyerEntitlementsCurrentRead> {
  const requested: EntitlementsAddress = { kind: 'list', locale: input.locale, cursor: input.cursor ?? null };
  const prepared = await prepareBuyer(freshPrivateRequest(request), sessionEnv);
  if (!prepared) return { sessionSubject: null, requested, page: { kind: 'denied' } };
  const { authorization, subject: sessionSubject } = prepared;
  const finish = (page: BuyerEntitlementsPage) => ({ sessionSubject, requested, page });
  try {
    const result = await client.entitlements.get({
      query: { limit: ENTITLEMENTS_PAGE_SIZE, ...(input.cursor ? { cursor: input.cursor } : {}) },
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (result.error || result.status !== 200 || !result.data) return finish(failure(result.status, result.headers));
    const page = result.data;
    if (
      !Array.isArray(page.entitlements) ||
      page.entitlements.length > ENTITLEMENTS_PAGE_SIZE ||
      !page.entitlements.every(validRecord) ||
      !(page.next === null || (typeof page.next === 'string' && page.next.length > 0 && page.next.length <= 4096))
    )
      return finish({ kind: 'unavailable' });
    return finish({ kind: 'ready', data: page });
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return finish({ kind: 'unavailable' });
  }
}

/** Native account equality, current grants and the purchase gate remain the authority for this exact record. */
export async function loadBuyerEntitlementCurrent(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { locale: string; id: string; receiptBuyer?: string },
): Promise<BuyerEntitlementCurrentRead> {
  const { id, locale } = input;
  const requested: EntitlementsAddress = { kind: 'detail', locale, id };
  if (!UUID.test(id)) return { sessionSubject: null, requested, page: { kind: 'denied' } };
  const prepared = await prepareBuyer(freshPrivateRequest(request), sessionEnv);
  if (!prepared) return { sessionSubject: null, requested, page: { kind: 'denied' } };
  const { authorization, subject: sessionSubject } = prepared;
  if (input.receiptBuyer !== undefined && (!sessionSubject || sessionSubject !== input.receiptBuyer))
    return { sessionSubject: null, requested, page: { kind: 'denied' } };
  const finish = (page: BuyerEntitlementPage) => ({ sessionSubject, requested, page });
  try {
    const result = await client.entitlements({ entitlementId: id }).get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (result.error || result.status !== 200 || !result.data) return finish(failure(result.status, result.headers));
    const row = result.data.entitlement;
    if (row.id !== id || !validRecord(row)) return finish({ kind: 'unavailable' });
    if (input.receiptBuyer !== undefined) return finish({ kind: 'ready', data: row });
    const benefit = capturedBenefit(row.contentEdition, row.targetSubjectId, row.contentPost);
    const creatorName = await benefitCreatorName(client, benefit);
    return finish({ kind: 'ready', data: row, ...(creatorName ? { creatorName } : {}) });
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return finish({ kind: 'unavailable' });
  }
}
