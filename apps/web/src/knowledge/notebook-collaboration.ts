import { isKnowledgeId } from './private-knowledge';

export const KNOWLEDGE_COLLABORATOR_PAGE_SIZE = 20;

export type KnowledgeCollaboratorRole = 'reader' | 'editor';
export type KnowledgeNotebookRole = 'owner' | KnowledgeCollaboratorRole;
export type KnowledgeCollaborationIdentity = Readonly<{ accountId: string; handle: string; displayName: string }>;
export type KnowledgeCollaborator = Readonly<{
  accountId: string;
  role: KnowledgeCollaboratorRole;
  identity?: KnowledgeCollaborationIdentity;
}>;
export type KnowledgeRealmCollaborator = Readonly<{ realmId: string; role: KnowledgeCollaboratorRole }>;
export type KnowledgeCollaboratorPage = Readonly<{
  collaborators: readonly KnowledgeCollaborator[];
  realms: readonly KnowledgeRealmCollaborator[];
  next: string | null;
}>;
export type KnowledgeCollaborationFailure = 'denied' | 'missing' | 'signed-out' | 'retired' | 'unavailable';
type Failure = { state: KnowledgeCollaborationFailure };
export type KnowledgeCollaborationRead = { state: 'ready'; title: string; role: KnowledgeNotebookRole } | Failure;
export type KnowledgeCollaboratorsRead =
  | { state: 'ready'; page: KnowledgeCollaboratorPage; credential: string }
  | Failure;
export type KnowledgeCollaboratorLookup = { state: 'ready'; identity: KnowledgeCollaborationIdentity } | Failure;
export type KnowledgeCollaboratorTarget =
  | { accountId: string; role: KnowledgeCollaboratorRole | null }
  | { realmId: string; role: null };
export type KnowledgeCollaboratorChange = Readonly<
  KnowledgeCollaboratorTarget & { idempotencyKey: string; credential: string }
>;
export type KnowledgeCollaboratorChangeResult = { state: 'acknowledged' | 'uncertain' | 'rejected' } | Failure;

export function isKnowledgeCollaboratorRole(value: unknown): value is KnowledgeCollaboratorRole {
  return value === 'reader' || value === 'editor';
}

export function normalizeKnowledgeCollaboratorHandle(value: string): string | null {
  const handle = value.trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(handle)) return null;
  const normalized = handle.toLowerCase();
  return isKnowledgeId(normalized) ? null : normalized;
}

export function collaborationReadFailure(status: number): Failure {
  if (status === 401 || status === 403) return { state: 'denied' };
  if (status === 404) return { state: 'missing' };
  return { state: 'unavailable' };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function admitKnowledgeCollaboration(value: unknown, notebookId: string): KnowledgeCollaborationRead {
  if (
    !record(value) ||
    value.notebookId !== notebookId ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    value.title.length > 256 ||
    !(value.role === 'owner' || isKnowledgeCollaboratorRole(value.role))
  )
    return { state: 'unavailable' };
  return { state: 'ready', title: value.title, role: value.role };
}

export function admitKnowledgeCollaborators(value: unknown): KnowledgeCollaboratorPage | null {
  if (
    !record(value) ||
    !Array.isArray(value.collaborators) ||
    !Array.isArray(value.realms) ||
    value.collaborators.length + value.realms.length > KNOWLEDGE_COLLABORATOR_PAGE_SIZE ||
    !(value.next === null || (typeof value.next === 'string' && value.next.length > 0 && value.next.length <= 4096))
  )
    return null;
  const collaborators: KnowledgeCollaborator[] = [];
  const seen = new Set<string>();
  for (const entry of value.collaborators) {
    if (
      !record(entry) ||
      !isKnowledgeId(entry.accountId) ||
      !isKnowledgeCollaboratorRole(entry.role) ||
      seen.has(entry.accountId)
    )
      return null;
    seen.add(entry.accountId);
    collaborators.push({ accountId: entry.accountId, role: entry.role });
  }
  const realms: KnowledgeRealmCollaborator[] = [];
  seen.clear();
  for (const entry of value.realms) {
    if (
      !record(entry) ||
      !isKnowledgeId(entry.realmId) ||
      !isKnowledgeCollaboratorRole(entry.role) ||
      seen.has(entry.realmId)
    )
      return null;
    seen.add(entry.realmId);
    realms.push({ realmId: entry.realmId, role: entry.role });
  }
  return { collaborators, realms, next: value.next };
}

export function admitKnowledgeCollaborationIdentity(value: unknown): KnowledgeCollaborationIdentity | undefined {
  if (
    !record(value) ||
    value.state !== 'active' ||
    !isKnowledgeId(value.id) ||
    typeof value.handle !== 'string' ||
    !normalizeKnowledgeCollaboratorHandle(value.handle) ||
    !(value.displayName === null || (typeof value.displayName === 'string' && value.displayName.length <= 256))
  )
    return undefined;
  return { accountId: value.id, handle: value.handle, displayName: value.displayName ?? '' };
}
