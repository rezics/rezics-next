import type { KernelClient } from '@rezics/client';
import { readWithin } from '../accounts/management/read-deadline';

export type AgentClaim = {
  id: string;
  accountId: string;
  subjectId: string;
  label: string | null;
  relationship: 'pen_name' | 'representative';
  origin: 'created' | 'reviewed';
  visibility: 'private' | 'public';
  visibilityRevision: string;
  usable: boolean;
  createdAt: string;
  viewerActions: { action: string; operations: string[] }[];
};
export type AgentClaimPage = { claims: AgentClaim[]; next: string | null };
export type PublicClaim = Pick<AgentClaim, 'accountId' | 'subjectId' | 'relationship' | 'origin'> & { label: string };
export type PublicClaimPage = { claims: PublicClaim[]; next: string | null };
export const claimPageSize = 20;

export class ClaimFailure extends Error {
  constructor(readonly status: number) {
    super('The identity operation did not complete.');
  }
}
function checkClaim(claim: AgentClaim, account: string): AgentClaim {
  if (
    !claim ||
    claim.accountId !== account ||
    !claim.id ||
    !claim.subjectId ||
    !['pen_name', 'representative'].includes(claim.relationship) ||
    !['created', 'reviewed'].includes(claim.origin) ||
    !['public', 'private'].includes(claim.visibility) ||
    typeof claim.visibilityRevision !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(claim.visibilityRevision) ||
    !Array.isArray(claim.viewerActions)
  )
    throw new ClaimFailure(0);
  return claim;
}

export async function listAgentClaims(
  client: KernelClient,
  authorization: string,
  accountId: string,
  use: 'management' | 'byline' | 'review',
  cursor?: string,
  caller?: AbortSignal,
): Promise<AgentClaimPage> {
  const result = await readWithin(
    async (signal) =>
      use === 'review'
        ? client['verification-requests']['agent-claims'].get({
            query: { accountId, limit: claimPageSize, ...(cursor ? { cursor } : {}) },
            headers: { authorization },
            fetch: { signal, cache: 'no-store' },
          })
        : client.accounts({ accountId })['agent-claims'].get({
            query: { use, limit: claimPageSize, ...(cursor ? { cursor } : {}) },
            headers: { authorization },
            fetch: { signal, cache: 'no-store' },
          }),
    caller,
  );
  if (result.error || !result.data) throw new ClaimFailure(result.status);
  const { claims, next } = result.data;
  if (claims.length > claimPageSize || next === cursor || (next !== null && (!next || next.length > 4096)))
    throw new ClaimFailure(0);
  for (const claim of claims) {
    checkClaim(claim, accountId);
    if (use === 'byline' && (claim.relationship !== 'pen_name' || !claim.usable)) throw new ClaimFailure(0);
  }
  return { claims, next };
}

export async function createPenName(
  client: KernelClient,
  authorization: string,
  accountId: string,
  name: string,
  key: string,
  caller?: AbortSignal,
): Promise<AgentClaim> {
  const result = await readWithin(
    (signal) =>
      client
        .accounts({ accountId })
        ['pen-names'].post(
          { name: name.trim() },
          { headers: { authorization, 'idempotency-key': JSON.stringify(key) }, fetch: { signal } },
        ),
    caller,
  );
  if (result.error || !result.data) throw new ClaimFailure(result.status);
  const claim = checkClaim(result.data.claim, accountId);
  if (claim.relationship !== 'pen_name' || claim.origin !== 'created' || claim.visibility !== 'private')
    throw new ClaimFailure(0);
  return claim;
}
