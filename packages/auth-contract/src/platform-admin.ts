import type { SessionProof } from './index.ts';
import { isInteractiveAuthenticationMethods } from './sign-in-response-bounds.ts';

/** Dedicated, non-exportable first-party session. The scope is a ceiling, never a grant. */
export const PLATFORM_ADMIN_PROFILE = Object.freeze({
  client_id: 'rezics-platform-admin',
  scope: Object.freeze([
    'access:grant',
    'account:reinstate',
    'account:suspend',
    'gate:account_authenticator',
    'gate:any',
    'gate:device_authorization',
    'gate:realm_book_labels',
    'gate:realm_discussion_classification',
    'gate:vault',
    'staff:read_audit',
  ]),
});
export const ADMIN_FRESH_SECONDS = 300;
export const ADMIN_REPLY_BYTES = 64 * 1024;

export function freshPlatformAdmin(proof: SessionProof, now: number): boolean {
  return (
    proof.client_id === PLATFORM_ADMIN_PROFILE.client_id &&
    proof.scope.length === PLATFORM_ADMIN_PROFILE.scope.length &&
    proof.scope.every((scope, i) => scope === PLATFORM_ADMIN_PROFILE.scope[i]) &&
    isInteractiveAuthenticationMethods(proof.amr) &&
    proof.amr[0] === 'pop' &&
    Number.isSafeInteger(proof.auth_time) &&
    proof.auth_time > 0 &&
    now >= proof.auth_time &&
    now < proof.auth_time + ADMIN_FRESH_SECONDS
  );
}

const products = [
  'vault',
  'device_authorization',
  'account_authenticator',
  'realm_discussion_classification',
  'realm_book_labels',
  'economy',
  'platform_agent',
  'interactive_post_read',
  'interactive_post_run',
  'interactive_post_author',
  'interactive_post_review',
] as const;
export type AdminProduct = (typeof products)[number];
export type AdminChange =
  | { operation: 'suspend' | 'reinstate'; reason: string }
  | { operation: 'grant' | 'revoke'; product: AdminProduct };
export type AdminRequest =
  | { operation: 'discover'; viewerId: string }
  | { operation: 'session' }
  | { operation: 'lookup'; viewerId: string; identity: string }
  | { operation: 'audit'; viewerId: string; targetId: string | null; cursor: string | null }
  | (AdminChange & { viewerId: string; accountId: string; revision: string; key: string });

export type AdminAccount = {
  accountId: string;
  handle: string | null;
  kind: 'actor' | 'organization' | 'automated';
  state: 'active' | 'suspended' | 'pending' | 'deleted';
  fenced: boolean;
  governor: boolean;
  grants: Record<AdminProduct, boolean>;
  revision: string;
};

export type AdminActivity = {
  actorId: string;
  targetId: string;
  at: string;
  action: string;
  permissions: string[];
  omitted: number;
  result: 'recorded' | 'unchanged' | 'accepted';
};
export type AdminResult = { viewerId: string } & (
  | { operation: 'discover' }
  | { operation: 'session'; expiresAt: number }
  | { operation: 'lookup'; account: AdminAccount | null }
  | { operation: 'audit'; items: AdminActivity[]; next: string | null }
  | { operation: 'changed'; accountId: string; transactionId: string }
);

export type PlatformAdmin = (input: {
  human: SessionProof;
  request: AdminRequest;
  deadline: number;
}) => Promise<AdminResult>;

function exact(body: Record<string, unknown>, fields: readonly string[]) {
  return Object.keys(body).length === fields.length && fields.every((key) => Object.hasOwn(body, key));
}
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const revision = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);
const cursor = (v: unknown) => v === null || (typeof v === 'string' && v.length > 0 && v.length <= 4096);
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export function isAdminRequest(body: unknown): body is AdminRequest {
  if (!record(body)) return false;
  if (body.operation === 'session') return exact(body, ['operation']);
  if (!uuid(body.viewerId)) return false;
  const base = ['operation', 'viewerId'];
  switch (body.operation) {
    case 'discover':
      return exact(body, base);
    case 'lookup':
      return (
        exact(body, [...base, 'identity']) &&
        typeof body.identity === 'string' &&
        (uuid(body.identity) || /^@?[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(body.identity))
      );
    case 'audit':
      return (
        exact(body, [...base, 'targetId', 'cursor']) &&
        (body.targetId === null || uuid(body.targetId)) &&
        cursor(body.cursor)
      );
  }
  if (!uuid(body.accountId) || !uuid(body.key) || !revision(body.revision)) return false;
  const change = [...base, 'accountId', 'key', 'revision'];
  if (body.operation === 'suspend' || body.operation === 'reinstate')
    return (
      exact(body, [...change, 'reason']) &&
      typeof body.reason === 'string' &&
      body.reason.length <= 500 &&
      !!body.reason.trim() &&
      !body.reason.includes('\0')
    );
  return (
    (body.operation === 'grant' || body.operation === 'revoke') &&
    exact(body, [...change, 'product']) &&
    products.some((product) => body.product === product) &&
    (body.operation === 'grant' || body.product !== 'account_authenticator')
  );
}

function isAdminGrants(value: unknown): value is AdminAccount['grants'] {
  return record(value) && exact(value, products) && products.every((product) => typeof value[product] === 'boolean');
}

function isAdminAccount(a: unknown): a is AdminAccount {
  return (
    record(a) &&
    exact(a, ['accountId', 'handle', 'kind', 'state', 'fenced', 'governor', 'grants', 'revision']) &&
    uuid(a.accountId) &&
    (a.handle === null || (typeof a.handle === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(a.handle))) &&
    (a.kind === 'actor' || a.kind === 'automated' || a.kind === 'organization') &&
    (a.state === 'active' || a.state === 'suspended' || a.state === 'pending' || a.state === 'deleted') &&
    typeof a.fenced === 'boolean' &&
    typeof a.governor === 'boolean' &&
    revision(a.revision) &&
    isAdminGrants(a.grants)
  );
}

function isAdminActivity(row: unknown) {
  return (
    record(row) &&
    exact(row, ['actorId', 'targetId', 'at', 'action', 'permissions', 'omitted', 'result']) &&
    uuid(row.actorId) &&
    typeof row.targetId === 'string' &&
    /^[a-z0-9_-]{1,64}$|^sha256:[a-f0-9]{64}$/.test(row.targetId) &&
    typeof row.at === 'string' &&
    row.at.length <= 40 &&
    Number.isFinite(Date.parse(row.at)) &&
    typeof row.action === 'string' &&
    /^[a-z][a-z_.:-]{1,80}$/.test(row.action) &&
    Array.isArray(row.permissions) &&
    row.permissions.length <= 8 &&
    row.permissions.every((permission) => typeof permission === 'string' && /^[a-z0-9_.:-]{1,128}$/.test(permission)) &&
    typeof row.omitted === 'number' &&
    Number.isInteger(row.omitted) &&
    row.omitted >= 0 &&
    row.omitted <= 1000 &&
    (row.result === 'recorded' || row.result === 'unchanged' || row.result === 'accepted')
  );
}

/** Validate both sides of the private boundary. Never forward the richer native records. */
export function adminReplyMatches(value: unknown, request: AdminRequest): value is AdminResult {
  if (!record(value) || !uuid(value.viewerId) || ('viewerId' in request && value.viewerId !== request.viewerId))
    return false;
  const base = ['operation', 'viewerId'];
  switch (request.operation) {
    case 'session':
      return (
        value.operation === 'session' && exact(value, [...base, 'expiresAt']) && Number.isSafeInteger(value.expiresAt)
      );
    case 'discover':
      return value.operation === 'discover' && exact(value, base);
    case 'lookup':
      return (
        value.operation === 'lookup' &&
        exact(value, [...base, 'account']) &&
        (value.account === null ||
          (isAdminAccount(value.account) &&
            (value.account.accountId === request.identity ||
              value.account.handle?.toLowerCase() === request.identity.replace(/^@/, '').toLowerCase())))
      );
    case 'audit':
      return (
        value.operation === 'audit' &&
        exact(value, [...base, 'items', 'next']) &&
        cursor(value.next) &&
        Array.isArray(value.items) &&
        value.items.length <= 20 &&
        value.items.every((item) => isAdminActivity(item) && (!request.targetId || item.targetId === request.targetId))
      );
    default:
      return (
        value.operation === 'changed' &&
        exact(value, [...base, 'accountId', 'transactionId']) &&
        value.accountId === request.accountId &&
        uuid(value.transactionId)
      );
  }
}
