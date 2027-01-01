import { expiredKnowledgePosition } from './continuation-error';
import type { KernelClient } from '@rezics/client';
import { parseKnowledgeHistoryCursor } from './history';
import { isKnowledgeId, type KnowledgePrivateAddress } from './private-knowledge';
import { referenceRoles, type KnowledgeReference } from './reference-model';

export const KNOWLEDGE_BACKLINKS_LIMIT = 20;

export type LiveHead = Readonly<{ revisionId: string; sha256: string }>;

export type KnowledgeBacklinksRequest = Readonly<
  {
    sourceNotebookId: string;
    cursor: string | null;
  } & ({ scope?: never; revisionId: string; sha256: string } | { scope: 'live'; revisionId?: never; sha256?: never })
>;

type BacklinkReference = Readonly<{ referenceId: string; role: KnowledgeReference['role']; sourceBlockId?: string }>;
type Backlink = Readonly<{
  documentId: string;
  revisionId: string;
  title: string;
  sha256: string;
  references: readonly BacklinkReference[];
  copiedFromTarget: boolean;
}>;

export type KnowledgeBacklinksRead =
  | { state: 'ready'; page: Readonly<{ items: readonly Backlink[]; next: string | null; liveHead?: LiveHead }> }
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'not-found'; status: 404 }
  | { state: 'stale'; status: 400 | 409 }
  | { state: 'unavailable'; status?: number }
  | { state: 'signed-out' | 'retired' };

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= limit;
const digest = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function parseKnowledgeBacklinksRequest(value: unknown): KnowledgeBacklinksRequest | null {
  if (!record(value) || !isKnowledgeId(value.sourceNotebookId)) return null;
  const cursor = parseKnowledgeHistoryCursor(value.cursor);
  if (cursor === undefined) return null;
  if (value.scope === 'live')
    return value.revisionId === undefined && value.sha256 === undefined
      ? { scope: 'live', sourceNotebookId: value.sourceNotebookId, cursor }
      : null;
  if (value.scope !== undefined || !isKnowledgeId(value.revisionId) || !digest(value.sha256)) return null;
  return { revisionId: value.revisionId, sha256: value.sha256, sourceNotebookId: value.sourceNotebookId, cursor };
}

function admitReference(value: unknown): BacklinkReference | null {
  if (!record(value) || !text(value.referenceId, 256)) return null;
  const role = referenceRoles.find((role) => role === value.role);
  if (role === undefined || (value.sourceBlockId !== undefined && !text(value.sourceBlockId, 256))) return null;
  return {
    referenceId: value.referenceId,
    role,
    ...(value.sourceBlockId === undefined ? {} : { sourceBlockId: value.sourceBlockId }),
  };
}

function admitItem(value: unknown): Backlink | null {
  if (
    !record(value) ||
    !isKnowledgeId(value.documentId) ||
    !isKnowledgeId(value.revisionId) ||
    !text(value.title, 512) ||
    !digest(value.sha256) ||
    typeof value.copiedFromTarget !== 'boolean' ||
    !Array.isArray(value.references) ||
    value.references.length > 64 ||
    (value.references.length === 0 && !value.copiedFromTarget)
  )
    return null;
  const references: BacklinkReference[] = [];
  const seen = new Set<string>();
  for (const input of value.references) {
    const reference = admitReference(input);
    if (!reference || seen.has(reference.referenceId)) return null;
    seen.add(reference.referenceId);
    references.push(reference);
  }
  return {
    documentId: value.documentId,
    revisionId: value.revisionId,
    title: value.title,
    sha256: value.sha256,
    references,
    copiedFromTarget: value.copiedFromTarget,
  };
}

function failure(status: number): KnowledgeBacklinksRead {
  if (status === 401 || status === 403) return { state: 'denied', status };
  if (status === 404) return { state: 'not-found', status };
  return { state: 'unavailable', status: status >= 400 && status <= 599 ? status : 502 };
}

export function admitKnowledgeBacklinks(
  value: unknown,
  address: KnowledgePrivateAddress,
  request: KnowledgeBacklinksRequest,
): KnowledgeBacklinksRead {
  if (
    !record(value) ||
    !record(value.target) ||
    value.target.documentId !== address.documentId ||
    value.target.scope !== request.scope ||
    !isKnowledgeId(value.target.revisionId) ||
    !digest(value.target.sha256) ||
    (request.scope !== 'live' &&
      (value.target.revisionId !== request.revisionId || value.target.sha256 !== request.sha256)) ||
    value.sourceNotebookId !== request.sourceNotebookId ||
    !Array.isArray(value.items) ||
    value.items.length > KNOWLEDGE_BACKLINKS_LIMIT ||
    !(value.next === null || (text(value.next, 4096) && value.next !== request.cursor))
  )
    return failure(502);

  const items: Backlink[] = [];
  const seen = new Set<string>();
  for (const input of value.items) {
    const item = admitItem(input);
    if (!item || seen.has(item.documentId) || (request.scope === 'live' && item.copiedFromTarget)) return failure(502);
    seen.add(item.documentId);
    items.push(item);
  }
  const page = { items, next: value.next };
  return request.scope === 'live'
    ? {
        state: 'ready',
        page: { ...page, liveHead: { revisionId: value.target.revisionId, sha256: value.target.sha256 } },
      }
    : { state: 'ready', page };
}

/** Read one native page of metadata using the prepared viewer's own account address. */
export async function readKnowledgeBacklinks(
  client: KernelClient,
  input: KnowledgePrivateAddress & { accountId: string; authorization: string; request: KnowledgeBacklinksRequest },
): Promise<KnowledgeBacklinksRead> {
  const { request } = input;
  const result = await client
    .accounts({ accountId: input.accountId })
    .knowledge.notebooks({ notebookId: input.notebookId })
    .documents({ documentId: input.documentId })
    .backlinks.get({
      query: {
        ...(request.scope === 'live' ? { scope: 'live' as const } : { revisionId: request.revisionId }),
        sourceNotebookId: request.sourceNotebookId,
        limit: KNOWLEDGE_BACKLINKS_LIMIT,
        ...(request.cursor === null ? {} : { cursor: request.cursor }),
      },
      headers: { authorization: input.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
  if (!result.response || result.error || result.status !== 200) {
    const { status } = result;
    if (!result.response?.headers.has('Retry-After') && expiredKnowledgePosition(status, result.error, request.cursor))
      return { state: 'stale', status };
    return failure(status);
  }
  return admitKnowledgeBacklinks(result.data, input, request);
}
