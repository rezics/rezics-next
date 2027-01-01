import {
  isDeveloperClientId,
  registrationAccountId,
  validDeveloperClaims,
  validDeveloperName,
  type DeveloperClaim,
} from '@rezics/auth-contract';
import { authPostBounded, type BoundedAuthPostResult } from './api';

export type SharingGrant = {
  client_id: string;
  name: string;
  claims: DeveloperClaim[];
  expires_at: string;
  revision: string;
};
export type SharingPage = { account_id: string; viewer: string; grants: SharingGrant[]; next: string | null };
export type SharingChange = {
  action: 'revoke';
  account_id: string;
  client_id: string;
  revision: string;
  retain: DeveloperClaim[];
};
export type SharingTarget = { client_id: string; account_id: string };
export type SharingRequest =
  | { action: 'list'; after?: string; viewer?: string }
  | ({ action: 'check'; viewer?: string } & SharingTarget)
  | SharingChange;
export type SharingTransport = (request: SharingRequest, signal: AbortSignal) => Promise<BoundedAuthPostResult>;
export const postSharing: SharingTransport = (request, signal) =>
  authPostBounded('/connect/sharing', request, request.action === 'revoke' ? 1024 : 16 * 1024, signal);

const revisionId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function record(value: unknown, size: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === size;
}

function parsePage(body: unknown, after?: string): SharingPage | null {
  if (!record(body, 4)) return null;
  const { account_id, viewer, grants, next } = body;
  if (typeof viewer !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(viewer)) return null;
  if (!registrationAccountId(account_id) || !account_id.trim() || !Array.isArray(grants) || grants.length > 20)
    return null;
  let previous = after ?? '';
  const rows: SharingGrant[] = [];
  for (const row of grants) {
    if (!record(row, 5)) return null;
    const { client_id, name, claims, expires_at, revision } = row;
    if (
      typeof client_id !== 'string' ||
      !isDeveloperClientId(client_id) ||
      client_id <= previous ||
      typeof name !== 'string' ||
      !validDeveloperName(name) ||
      !validDeveloperClaims(claims) ||
      !claims.length ||
      typeof expires_at !== 'string' ||
      expires_at.length !== 24 ||
      !Number.isFinite(Date.parse(expires_at)) ||
      new Date(expires_at).toISOString() !== expires_at ||
      typeof revision !== 'string' ||
      !revisionId.test(revision)
    )
      return null;
    rows.push({ client_id, name, claims, expires_at, revision });
    previous = client_id;
  }
  if (next !== null && (typeof next !== 'string' || rows.length !== 20 || next !== previous)) return null;
  return { account_id, viewer, grants: rows, next };
}

export async function checkSharing(
  transport: SharingTransport,
  signal: AbortSignal,
  target: SharingTarget,
  viewer?: string,
) {
  const response = await transport({ action: 'check', ...target, ...(viewer ? { viewer } : {}) }, signal);
  if (!response.ok) {
    if (response.status === 409) return 'stale' as const;
    if (response.status === 401) return 'signedOut' as const;
    if (response.status === 403) return 'denied' as const;
    return 'unavailable' as const;
  }
  const { body } = response;
  if (!record(body, 4) || body.account_id !== target.account_id || body.client_id !== target.client_id)
    return 'unavailable' as const;
  const page = parsePage({
    account_id: body.account_id,
    viewer: body.viewer,
    grants: body.grant === null ? [] : [body.grant],
    next: null,
  });
  return page && page.grants.every((grant) => grant.client_id === target.client_id) ? page : ('unavailable' as const);
}

export async function listSharing(transport: SharingTransport, signal: AbortSignal, after?: string, viewer?: string) {
  const response = await transport(
    { action: 'list', ...(after ? { after } : {}), ...(viewer ? { viewer } : {}) },
    signal,
  );
  if (!response.ok && response.status === 409) return 'stale' as const;
  if (response.ok) return parsePage(response.body, after) ?? ('unavailable' as const);
  if (response.status === 401) return 'signedOut' as const;
  if (response.status === 403) return 'denied' as const;
  return 'unavailable' as const;
}

export async function stopSharing(transport: SharingTransport, signal: AbortSignal, change: SharingChange) {
  const response = await transport(change, signal);
  if (!response.ok) {
    if (response.status === 401) return 'signedOut' as const;
    if (response.status === 403) return 'denied' as const;
    if (response.retryAfter || response.status === 429) return 'hold' as const;
    if (response.status === 409) return 'stale' as const;
    return 'unconfirmed' as const;
  }
  const { body } = response;
  if (
    !record(body, 4) ||
    body.account_id !== change.account_id ||
    body.client_id !== change.client_id ||
    body.revision !== change.revision ||
    !validDeveloperClaims(body.claims) ||
    body.claims.length !== change.retain.length ||
    !body.claims.every((claim) => change.retain.includes(claim))
  )
    return 'unconfirmed' as const;
  return 'confirmed' as const;
}
