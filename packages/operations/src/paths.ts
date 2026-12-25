import type { Resource } from './resource.ts';

/** The only namespace supplied by the platform. Its ID never has to be resolved. */
export const ROOT_NAMESPACE_ID = '1e0dc248-77b3-8873-a79f-281c12658b55';
export const PATH_POLICIES = ['exact', 'folded', 'npm'] as const;
export type PathPolicy = (typeof PATH_POLICIES)[number];
export const PATH_FAMILIES = [
  'subject',
  'post',
  'thread',
  'realm',
  'zone',
  'collection',
  'conversation',
  'account',
  'launcher-package',
  'namespace',
  'zone-page',
  'plugin',
] as const;
export type PathFamily = (typeof PATH_FAMILIES)[number];
/** Page IDs are local to their Zone. Display fields are always obtained from the current owner. */
export type PathTarget = Resource<PathFamily> & {
  zoneId?: string;
  route?: string;
  handle?: string;
  threadId?: string;
  title?: string | null;
};
export type PathGrant = { accountId: string; role: 'editor' | 'reader' };
export type PathNamespace = {
  id: string;
  ownerId: string;
  title: string;
  policy: PathPolicy;
  visibility: 'private' | 'public';
  version: number;
  role: 'owner' | 'editor' | 'reader';
  grants: PathGrant[];
};
export type PathBinding = {
  namespaceId: string;
  /** A Zone supplies its own exact page namespace. It can be selected without a Root name. */
  namespaceKind?: 'zone';
  path: string;
  target: PathTarget;
  primary: boolean;
  revision: number;
};
export type PathPage<T> = { items: T[]; next: string | null; canEdit?: boolean };
export type CreateNamespace = Pick<PathNamespace, 'title' | 'policy' | 'visibility'> & { ownerId?: string };
export type UpdateNamespace = Pick<PathNamespace, 'id' | 'version' | 'title' | 'visibility' | 'grants'>;
export type PathClaim = Pick<PathBinding, 'namespaceId' | 'path' | 'target'>;
export type PathEdit = Pick<PathBinding, 'namespaceId' | 'path' | 'revision'>;
export type PathLookup = { namespaceId?: string; namespaceKind?: 'zone'; path: string };
export type PathList = { namespaceId: string; prefix?: string; target?: PathTarget; after?: string };
export const PATH_PAGE_SIZE = 20;
export const PATH_GRANT_LIMIT = 16;
export const PATH_MAX_BYTES = 512;
export const PATH_MAX_SEGMENTS = 16;
const bytes = new TextEncoder();
const segment = /^[\p{L}\p{M}\p{N}._~-]+$/u;
const npmName = /^[a-z0-9~-][a-z0-9._~-]*$/;
const namedZone = /^(z|space)\/[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/;
const entry = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const reserved = new Set(['p', 'u', 'r', 'z', 'space']);

/** Input is decoded text. Never decode escapes or interpret a prefix as another lookup. */
export function normalizePath(raw: string, policy: PathPolicy = 'exact'): string | null {
  if (typeof raw !== 'string' || !raw || raw.length > PATH_MAX_BYTES || bytes.encode(raw).length > PATH_MAX_BYTES)
    return null;
  let key = raw.normalize('NFC');
  if (policy === 'folded') key = key.toLowerCase().normalize('NFC');
  if (policy === 'npm' && key.startsWith('@') && key.includes('/')) key = key.slice(1);
  const parts = key.split('/');
  if (
    parts.length > PATH_MAX_SEGMENTS ||
    bytes.encode(key).length > PATH_MAX_BYTES ||
    parts.some((part) => !segment.test(part) || part === '.' || part === '..' || part === '-')
  )
    return null;
  if (
    policy === 'npm' &&
    (parts.length > 2 || key.length + (parts.length === 2 ? 1 : 0) > 214 || !parts.every((part) => npmName.test(part)))
  )
    return null;
  return key;
}

/** A trailing separator restricts browsing to longer names. It never creates an address. */
export function normalizePathPrefix(raw: string, policy: PathPolicy): string | null {
  if (!raw) return '';
  if (raw.length > PATH_MAX_BYTES || bytes.encode(raw).length > PATH_MAX_BYTES) return null;
  if (!raw.endsWith('/')) return normalizePath(raw, policy);
  const scope = policy === 'npm' && raw.startsWith('@') ? raw.slice(1, -1) : raw.slice(0, -1);
  const key = normalizePath(scope, policy);
  if (!key || (policy === 'npm' && key.includes('/'))) return null;
  return key + '/';
}

export function rootPathFamily(path: string): 'zone' | 'namespace' | null {
  if (namedZone.test(path)) return 'zone';
  return entry.test(path) && !reserved.has(path) ? 'namespace' : null;
}

/** Public route boundaries depend only on the grammar, never on the rows a viewer happens to see. */
export function splitPublicPath(input: string): { root: string; local: string | null } | null {
  if (!input || input.length > PATH_MAX_BYTES + 72) return null;
  const path = input.startsWith('@') ? 'u/' + input.slice(1) : input;
  const [first, second, ...tail] = path.split('/');
  if (!first || second === '' || tail.some((part) => !part)) return null;
  const key = first.toLowerCase();
  if (key === 'u' || key === 'r') {
    if (!second || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(second) || tail.length) return null;
    return { root: key + '/' + second.toLowerCase(), local: null };
  }
  if (key === 'z' || key === 'space') {
    if (!second) return null;
    const root = key + '/' + second.toLowerCase();
    return namedZone.test(root) ? { root, local: tail.length ? tail.join('/') : null } : null;
  }
  if (rootPathFamily(key) !== 'namespace') return null;
  return { root: key, local: second ? [second, ...tail].join('/') : null };
}
