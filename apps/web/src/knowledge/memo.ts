import type { KernelClient } from '@rezics/client';
import { documentText, parseDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { isKnowledgeId } from './private-knowledge';

export type MemoReceipt = { memoId: string; revisionId: string; versionId: string };
export type MemoRevision = { revisionId: string; savedAt: string; excerpt: string };
export type MemoCapture = { createdAt: string; originalCapturedAt: string | null };
export function memoCapturedAt(memo: MemoCapture) {
  return memo.originalCapturedAt ?? memo.createdAt;
}
export type MemoOrganization = { pinned: boolean; tags: string[] };
export type MemoFilters = {
  q?: string;
  tag?: string;
  tasks?: 'open' | 'done' | 'any';
  from?: string;
  until?: string;
  pinned?: boolean;
  order?: 'newest' | 'oldest';
};
export type MemoSummary = MemoReceipt &
  MemoOrganization &
  MemoCapture &
  MemoRevision & {
    checklist?: { open: number; total: number };
    deletedAt: string | null;
    restoreUntil: string | null;
  };
export type MemoDetail = MemoReceipt &
  MemoOrganization &
  MemoCapture & {
    savedAt: string;
    body: DocumentSnapshot;
    links: ({ id: string; title: string; search?: { original: string; proof: string } } | null)[];
  };
export type MemoTopic = { memoId: string; versionId: string; slot: number; proof: string };
export type MemoState = 'active' | 'trashed';
export type MemoList =
  | { kind: MemoState }
  | { kind: 'search'; filters: MemoFilters; topic?: MemoTopic; limit?: 1 }
  | { kind: 'history'; memoId: string };
export type MemoTagLookup = { prefix: string; after?: string };
export type MemoTagPage = { labels: string[]; more: boolean };
export type MemoDirection = 'outgoing' | 'incoming';
export type MemoRelation = { relationId: string; memo: MemoSummary | null };
export type MemoRelationChange = { add: string; expectedTargetVersionId: string } | { remove: string };
export type MemoRelations = { versionId: string; items: MemoRelation[]; next: string | null };
type RelationQuery = { kind: 'relations'; memoId: string; direction: MemoDirection; cursor?: string };
export type MemoQuery =
  | RelationQuery
  | { kind: 'tags'; tagLookup: MemoTagLookup }
  | { kind: 'days'; dayBounds: string[] }
  | (MemoList & { cursor?: string })
  | { kind: 'read'; memoId: string; revisionId?: string; resolveLinks?: false };
export type MemoPage = {
  items: (MemoSummary | MemoRevision)[];
  next: string | null;
  examined?: number;
};
export type MemoFailure = { state: 'unavailable' | 'retired' | 'missing' | 'stale' };
export type MemoResult =
  | MemoFailure
  | { state: 'relations'; page: MemoRelations }
  | { state: 'tags'; page: MemoTagPage }
  | { state: 'days'; counts: number[] }
  | { state: 'page'; page: MemoPage }
  | { state: 'detail'; detail: MemoDetail };
export type MemoChange =
  | ({ kind: 'create'; body: DocumentSnapshot; originalCapturedAt?: string } & Partial<MemoOrganization>)
  | ({ kind: 'revise'; memoId: string; expectedVersionId: string; body?: DocumentSnapshot } & Partial<MemoOrganization>)
  | { kind: 'link'; memoId: string; expectedVersionId: string; link: { add: string } | { remove: number } }
  | { kind: 'relation'; memoId: string; expectedVersionId: string; relation: MemoRelationChange }
  | { kind: 'trash' | 'restore'; memoId: string; expectedVersionId: string };
export type MemoIntent = {
  receiptOnly?: true;
  change: MemoChange;
  binding: { viewer: string; csrfToken: string; credential: string; idempotencyKey: string };
};
export type MemoOutcome =
  | { state: 'acknowledged'; receipt: MemoReceipt }
  | { state: 'retired' | 'uncertain' | 'rejected' | 'conflict' | 'missing' | 'unavailable' };

const fetch = { cache: 'no-store', redirect: 'manual' } as const;
function pageLimit(query: MemoList) {
  return query.kind === 'search' && query.limit === 1 ? 1 : 20;
}
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const date = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value));
const token = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 4096;

export function memoTag(text: string) {
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}
export function validMemoTag(text: string) {
  return !!text && !/[\p{Cc}\p{Cs}]/u.test(text) && Array.from(text).length <= 48;
}
function tags(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 12 &&
    value.every(
      (item) => typeof item === 'string' && item.length <= 96 && validMemoTag(item) && memoTag(item) === item,
    ) &&
    new Set(value.map((item) => item.toLowerCase())).size === value.length
  );
}
// C-collated UTF-8 keys sort by Unicode scalar, including across the UTF-16 surrogate range.
export function compareTagKeys(left: string, right: string) {
  const a = Array.from(left);
  const b = Array.from(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const diff = a[i]!.codePointAt(0)! - b[i]!.codePointAt(0)!;
    if (diff) return diff;
  }
  return a.length - b.length;
}

function tagLookup(value: unknown): MemoTagLookup {
  if (record(value)) {
    const { prefix, after } = value;
    if (
      typeof prefix === 'string' &&
      (prefix === '' || tags([prefix])) &&
      (after === undefined ||
        (typeof after === 'string' && tags([after]) && after.toLowerCase().startsWith(prefix.toLowerCase())))
    )
      return { prefix, ...(after ? { after } : {}) };
  }
  throw new Error('Invalid tag lookup');
}

function readTags({ prefix, after }: MemoTagLookup, value: Record<string, unknown>): MemoResult {
  const page = value.tagPage;
  const failed = { state: 'unavailable' } as const;
  if (
    !record(page) ||
    !tags(page.labels) ||
    page.labels.length > 8 ||
    typeof page.more !== 'boolean' ||
    (page.more && page.labels.length !== 8) ||
    value.dayCounts !== undefined ||
    !Array.isArray(value.items) ||
    value.items.length ||
    value.examined !== 0 ||
    value.next !== null
  )
    return failed;
  let last = after?.toLowerCase() ?? '';
  for (const label of page.labels) {
    const key = label.toLowerCase();
    if (!key.startsWith(prefix.toLowerCase()) || compareTagKeys(key, last) <= 0) return failed;
    last = key;
  }
  return { state: 'tags', page: { labels: page.labels, more: page.more } };
}

function organization(value: Record<string, unknown>): Partial<MemoOrganization> {
  const { pinned, tags: labels } = value;
  if ((pinned !== undefined && typeof pinned !== 'boolean') || (labels !== undefined && !tags(labels)))
    throw new Error('Invalid memo organization');
  return { ...(pinned !== undefined ? { pinned } : {}), ...(labels ? { tags: labels } : {}) };
}

export function memoInstant(value: unknown): value is string {
  return date(value) && value.length === 24 && !value.startsWith('0000') && new Date(value).toISOString() === value;
}

function readCapture({ createdAt, originalCapturedAt }: Record<string, unknown>): MemoCapture | null {
  if (
    !memoInstant(createdAt) ||
    !(originalCapturedAt === null || (memoInstant(originalCapturedAt) && originalCapturedAt <= createdAt))
  )
    return null;
  return { createdAt, originalCapturedAt };
}

export function memoFilters(value: unknown): MemoFilters {
  if (!record(value)) throw new Error('Invalid memo filters');
  const { q, tag, pinned, tasks, from, until, order } = value;
  if (
    (q !== undefined &&
      (typeof q !== 'string' ||
        !q.trim() ||
        q.length > 256 ||
        Array.from(q).length > 128 ||
        /[\p{Cc}\p{Cs}]/u.test(q.replace(/\s+/gu, ' ')))) ||
    (tag !== undefined && (typeof tag !== 'string' || tag.length > 96 || !validMemoTag(tag) || memoTag(tag) !== tag)) ||
    (pinned !== undefined && typeof pinned !== 'boolean') ||
    (tasks !== undefined && tasks !== 'open' && tasks !== 'done' && tasks !== 'any') ||
    (order !== undefined && order !== 'newest' && order !== 'oldest') ||
    (from !== undefined && !memoInstant(from)) ||
    (until !== undefined && !memoInstant(until)) ||
    (from && until && from >= until)
  )
    throw new Error('Invalid memo filters');
  return {
    ...(q ? { q } : {}),
    ...(tag ? { tag } : {}),
    ...(tasks ? { tasks } : {}),
    ...(from ? { from } : {}),
    ...(until ? { until } : {}),
    ...(pinned !== undefined ? { pinned } : {}),
    ...(order ? { order } : {}),
  };
}

function memoTopic(value: unknown): MemoTopic {
  if (record(value)) {
    const { memoId, versionId, slot, proof } = value;
    if (
      isKnowledgeId(memoId) &&
      isKnowledgeId(versionId) &&
      typeof slot === 'number' &&
      Number.isInteger(slot) &&
      slot >= 0 &&
      slot < 16 &&
      token(proof) &&
      proof.length <= 512
    )
      return { memoId, versionId, slot, proof };
  }
  throw new Error('Invalid memo link selection');
}

export function memoQuery(value: unknown): MemoQuery {
  if (record(value)) {
    const { kind, memoId, revisionId, cursor } = value;
    if (kind === 'tags') return { kind, tagLookup: tagLookup(value.tagLookup) };
    if (kind === 'days') {
      const bounds = value.dayBounds;
      if (
        Array.isArray(bounds) &&
        bounds.length >= 2 &&
        bounds.length <= 32 &&
        bounds.every((at, i) => memoInstant(at) && (!i || at > bounds[i - 1]))
      )
        return { kind, dayBounds: bounds };
      throw new Error('Invalid journal interval');
    }
    if (kind === 'read' && isKnowledgeId(memoId) && (revisionId === undefined || isKnowledgeId(revisionId)))
      return {
        kind,
        memoId,
        ...(revisionId ? { revisionId } : {}),
        ...(value.resolveLinks === false ? { resolveLinks: false as const } : {}),
      };
    if (cursor === undefined || token(cursor)) {
      if (kind === 'relations' && isKnowledgeId(memoId)) {
        const { direction } = value;
        if (
          (direction === 'outgoing' || direction === 'incoming') &&
          Object.keys(value).every(
            (key) => key === 'kind' || key === 'memoId' || key === 'direction' || key === 'cursor',
          )
        )
          return { kind, memoId, direction, ...(cursor ? { cursor } : {}) };
      }
      if (kind === 'search') {
        if (value.limit !== undefined && value.limit !== 1) throw new Error('Invalid memo search size');
        return {
          kind,
          filters: memoFilters(value.filters),
          ...(value.topic !== undefined && { topic: memoTopic(value.topic) }),
          ...(value.limit === 1 ? { limit: 1 as const } : {}),
          ...(cursor ? { cursor } : {}),
        };
      }
      if (kind === 'history' && isKnowledgeId(memoId)) return { kind, memoId, ...(cursor ? { cursor } : {}) };
      if (kind === 'active' || kind === 'trashed') return { kind, ...(cursor ? { cursor } : {}) };
    }
  }
  throw new Error('Invalid memo selection');
}

function textSnapshot(value: unknown) {
  const body = parseDocument(value);
  if (
    body.profile !== 'text' ||
    !documentText(body).trim() ||
    new TextEncoder().encode(serializeDocument(body)).byteLength > 2 * 1024 * 1024
  )
    throw new Error('Invalid memo text');
  return body;
}

export function memoChange(value: unknown): MemoChange {
  if (record(value)) {
    const { kind, memoId, expectedVersionId, link, originalCapturedAt } = value;
    if (originalCapturedAt !== undefined && (kind !== 'create' || !memoInstant(originalCapturedAt)))
      throw new Error('Invalid memo capture date');
    if (kind === 'create')
      return {
        kind,
        body: textSnapshot(value.body),
        ...organization(value),
        ...(originalCapturedAt !== undefined ? { originalCapturedAt } : {}),
      };
    if (isKnowledgeId(memoId) && isKnowledgeId(expectedVersionId)) {
      if (kind === 'trash' || kind === 'restore') return { kind, memoId, expectedVersionId };
      if (kind === 'revise' && (value.body !== undefined || value.tags !== undefined || value.pinned !== undefined))
        return {
          kind,
          memoId,
          expectedVersionId,
          ...(value.body !== undefined ? { body: textSnapshot(value.body) } : {}),
          ...organization(value),
        };
      if (kind === 'link' && record(link) && Object.keys(link).length === 1) {
        const { add, remove } = link;
        if (isKnowledgeId(add)) return { kind, memoId, expectedVersionId, link: { add } };
        if (typeof remove === 'number' && Number.isInteger(remove) && remove >= 0 && remove < 16)
          return { kind, memoId, expectedVersionId, link: { remove } };
      }
      if (kind === 'relation' && record(value.relation) && Object.keys(value).length === 4) {
        const { add, expectedTargetVersionId, remove } = value.relation;
        const fields = Object.keys(value.relation).length;
        if (fields === 2 && isKnowledgeId(add) && add !== memoId && isKnowledgeId(expectedTargetVersionId))
          return { kind, memoId, expectedVersionId, relation: { add, expectedTargetVersionId } };
        if (fields === 1 && isKnowledgeId(remove)) return { kind, memoId, expectedVersionId, relation: { remove } };
      }
    }
  }
  throw new Error('Invalid memo change');
}

function receipt(value: Record<string, unknown>): MemoReceipt | null {
  const { memoId, revisionId, versionId } = value;
  return isKnowledgeId(memoId) && isKnowledgeId(revisionId) && isKnowledgeId(versionId)
    ? { memoId, revisionId, versionId }
    : null;
}

function readChecklist(value: unknown): MemoSummary['checklist'] | null {
  if (value === undefined) return;
  if (!record(value)) return null;
  const { open, total } = value;
  if (
    typeof total !== 'number' ||
    !Number.isSafeInteger(total) ||
    total < 1 ||
    typeof open !== 'number' ||
    !Number.isSafeInteger(open) ||
    open < 0 ||
    open > total
  )
    return null;
  return { open, total };
}

export function matchesChecklist(tasks: MemoFilters['tasks'], counts: MemoSummary['checklist']) {
  return !tasks || (!!counts && (tasks === 'any' || (tasks === 'open' ? counts.open > 0 : counts.open === 0)));
}

function readRevision(row: Record<string, unknown>): MemoRevision | null {
  const { revisionId, savedAt, excerpt } = row;
  return isKnowledgeId(revisionId) && date(savedAt) && typeof excerpt === 'string' && excerpt.length <= 320
    ? { revisionId, savedAt, excerpt }
    : null;
}

function readSummary(row: Record<string, unknown>, trashed: boolean): MemoSummary | null {
  const { deletedAt, restoreUntil, pinned, tags: labels } = row;
  const ids = receipt(row);
  const revision = readRevision(row);
  const capture = readCapture(row);
  const checklist = readChecklist(row.checklist);
  if (
    !ids ||
    !revision ||
    !capture ||
    checklist === null ||
    typeof pinned !== 'boolean' ||
    !tags(labels) ||
    !(deletedAt === null || date(deletedAt)) ||
    !(restoreUntil === null || date(restoreUntil)) ||
    (trashed ? !deletedAt || !restoreUntil : deletedAt !== null || restoreUntil !== null)
  )
    return null;
  return {
    ...ids,
    ...revision,
    ...capture,
    deletedAt,
    restoreUntil,
    pinned,
    tags: labels,
    ...(checklist && { checklist }),
  };
}

function readPage(query: MemoList & { cursor?: string }, value: unknown): MemoResult {
  const failed = { state: 'unavailable' } as const;
  if (
    !record(value) ||
    !Array.isArray(value.items) ||
    value.items.length > pageLimit(query) ||
    !(value.next === null || (token(value.next) && value.next !== query.cursor))
  )
    return failed;
  const items: MemoPage['items'] = [];
  const seen = new Set<string>();
  for (const row of value.items) {
    if (!record(row)) return failed;
    const id = query.kind === 'history' ? row.revisionId : row.memoId;
    if (!isKnowledgeId(id) || seen.has(id)) return failed;
    seen.add(id);
    if (query.kind === 'history') {
      const revision = readRevision(row);
      if (!revision) return failed;
      items.push(revision);
      continue;
    }
    const summary = readSummary(row, query.kind === 'trashed');
    if (!summary || (query.kind === 'search' && !matchesChecklist(query.filters.tasks, summary.checklist)))
      return failed;
    items.push(summary);
  }
  if (query.kind === 'search') {
    const { examined } = value;
    if (typeof examined !== 'number' || !Number.isSafeInteger(examined) || examined < items.length || examined > 128)
      return failed;
    return { state: 'page', page: { items, next: value.next, examined } };
  }
  return { state: 'page', page: { items, next: value.next } };
}

/** An incoming page can skip trashed sources. Only the writer can see a removable, unavailable slot. */
function readRelations(query: RelationQuery, value: Record<string, unknown>): MemoResult {
  const failed = { state: 'unavailable' } as const;
  const { relations, examined, next } = value;
  const limit = pageLimit({ kind: 'active' });
  if (
    !Array.isArray(value.items) ||
    value.items.length ||
    value.tagPage !== undefined ||
    value.dayCounts !== undefined ||
    !record(relations) ||
    !isKnowledgeId(relations.versionId) ||
    !Array.isArray(relations.items) ||
    typeof examined !== 'number' ||
    !Number.isInteger(examined) ||
    examined < relations.items.length ||
    examined > limit ||
    (next !== null && (!token(next) || next === query.cursor || examined !== limit)) ||
    (query.direction === 'outgoing' && examined !== relations.items.length)
  )
    return failed;
  const items: MemoRelation[] = [];
  const seen = new Set<string>();
  const ids = new Set([query.memoId]);
  for (const entry of relations.items) {
    if (!record(entry) || !isKnowledgeId(entry.relationId) || seen.has(entry.relationId)) return failed;
    const { relationId, memo } = entry;
    seen.add(relationId);
    if (memo === null && query.direction === 'outgoing') {
      items.push({ relationId, memo: null });
      continue;
    }
    const peer = record(memo) && readSummary(memo, false);
    if (!peer || ids.has(peer.memoId)) return failed;
    ids.add(peer.memoId);
    items.push({ relationId, memo: peer });
  }
  return { state: 'relations', page: { versionId: relations.versionId, items, next } };
}

/** Resolve only currently disclosed slots, in one private request. Never retain an old preview or infer a link. */
async function memoLinks(
  client: KernelClient,
  ids: (string | null)[],
  selections: unknown,
): Promise<MemoDetail['links']> {
  const keys = ids.filter((id): id is string => id !== null);
  const hidden = ids.map(() => null);
  if (!keys.length) return hidden;
  try {
    const result = await client.subjects.previews.get({ query: { ids: keys.join(',') }, fetch });
    if (result.status !== 200 || !result.data) return hidden;
    const labels = new Map(result.data.previews.map(({ original, summary }) => [original, summary]));
    return ids.map((original, slot) => {
      const target = original ? labels.get(original) : null;
      if (!original || !target || !isKnowledgeId(target.id) || !target.label?.value.trim()) return null;
      const link = { id: target.id, title: target.label.value };
      if (selections === undefined) return link;
      const selected = Array.isArray(selections) && selections.length === ids.length ? selections[slot] : null;
      // A preview can race a released remapping after the detail read. Withhold that slot.
      if (
        !record(selected) ||
        selected.terminalId !== target.id ||
        !token(selected.proof) ||
        selected.proof.length > 512
      )
        return null;
      return { ...link, search: { original, proof: selected.proof } };
    });
  } catch {
    return hidden;
  }
}

export async function readMemo(client: KernelClient, accountId: string, request: MemoQuery): Promise<MemoResult> {
  const memos = client.accounts({ accountId }).knowledge.memos;
  function retrieve() {
    if (request.kind === 'relations') {
      const { memoId, direction, cursor } = request;
      return memos.$search.post(
        { relations: { memoId, direction }, limit: pageLimit({ kind: 'active' }), ...(cursor ? { cursor } : {}) },
        { fetch },
      );
    }
    if (request.kind === 'tags') return memos.$search.post({ tagLookup: request.tagLookup }, { fetch });
    if (request.kind === 'days') return memos.$search.post({ dayBounds: request.dayBounds }, { fetch });
    if (request.kind === 'read')
      return memos({ memoId: request.memoId }).get({
        query: request.revisionId ? { revisionId: request.revisionId } : {},
        fetch,
      });
    const page = {
      limit: pageLimit(request),
      ...(request.cursor ? { cursor: request.cursor } : {}),
    };
    if (request.kind === 'search')
      return memos.$search.post(
        { ...request.filters, ...(request.topic && { topic: request.topic }), ...page },
        { fetch },
      );
    if (request.kind === 'history') return memos({ memoId: request.memoId }).history.get({ query: page, fetch });
    return memos.get({ query: { state: request.kind, ...page }, fetch });
  }
  const result = await retrieve();
  if (result.status === 401 || result.status === 403) return { state: 'retired' };
  if (result.status === 404) return { state: 'missing' };
  if (result.status === 409 || result.status === 400) return { state: 'stale' };
  const value: unknown = result.data;
  if (result.status !== 200 || !record(value)) return { state: 'unavailable' };
  if (request.kind === 'relations') return readRelations(request, value);
  if (value.relations !== undefined) return { state: 'unavailable' };
  if (request.kind === 'tags') return readTags(request.tagLookup, value);
  if (value.tagPage !== undefined) return { state: 'unavailable' };
  if (request.kind === 'days') {
    const counts = value.dayCounts;
    if (
      !Array.isArray(counts) ||
      counts.length !== request.dayBounds.length - 1 ||
      !counts.every((count) => Number.isInteger(count) && count >= 0 && count <= 21) ||
      !Array.isArray(value.items) ||
      value.items.length ||
      value.examined !== 0 ||
      value.next !== null
    )
      return { state: 'unavailable' };
    return { state: 'days', counts };
  }
  if (value.dayCounts !== undefined) return { state: 'unavailable' };
  if (request.kind !== 'read') return readPage(request, value);
  const ids = receipt(value);
  const capture = readCapture(value);
  const { savedAt, subjectIds, pinned, tags: labels } = value;
  if (
    !ids ||
    ids.memoId !== request.memoId ||
    (request.revisionId && ids.revisionId !== request.revisionId) ||
    !date(savedAt) ||
    !capture ||
    typeof pinned !== 'boolean' ||
    !tags(labels) ||
    !Array.isArray(subjectIds) ||
    subjectIds.length > 16 ||
    !subjectIds.every((id) => id === null || isKnowledgeId(id))
  )
    return { state: 'unavailable' };
  const body = textSnapshot(value.body);
  const canonical = new TextEncoder().encode(serializeDocument(body));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', canonical));
  if (Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') !== value.sha256)
    return { state: 'unavailable' };
  // Notebook and download pickers need only the number of withheld links.
  const links =
    request.resolveLinks === false
      ? subjectIds.map(() => null)
      : await memoLinks(client, subjectIds, request.revisionId ? undefined : value.subjectSearch);
  return { state: 'detail', detail: { ...ids, ...capture, savedAt, body, links, pinned, tags: labels } };
}

export async function writeMemo(
  client: KernelClient,
  { change, binding, receiptOnly }: MemoIntent,
): Promise<MemoOutcome> {
  const memos = client.accounts({ accountId: binding.viewer }).knowledge.memos;
  const options = { headers: { 'idempotency-key': JSON.stringify(binding.idempotencyKey) }, fetch };
  function send() {
    if (change.kind === 'create') {
      const { originalCapturedAt } = change;
      return memos.post(
        {
          body: change.body,
          ...organization(change),
          ...(originalCapturedAt !== undefined ? { originalCapturedAt } : {}),
        },
        receiptOnly ? { ...options, query: { receiptOnly: 'true' } } : options,
      );
    }
    const memo = memos({ memoId: change.memoId });
    const basis = { expectedVersionId: change.expectedVersionId };
    switch (change.kind) {
      case 'trash':
        return memo.$trash.post(basis, options);
      case 'restore':
        return memo.$restore.post(basis, options);
      case 'revise':
        return memo.put({ ...basis, ...(change.body ? { body: change.body } : {}), ...organization(change) }, options);
      case 'link':
        return memo.put({ ...basis, link: change.link }, options);
      case 'relation':
        return memo.put({ ...basis, relation: change.relation }, options);
    }
  }
  const result = await send();
  if (result.status === 401 || result.status === 403) return { state: 'retired' };
  if (result.status === 412) return { state: 'conflict' };
  if (result.status === 404)
    return { state: change.kind === 'link' || change.kind === 'relation' ? 'rejected' : 'missing' };
  if (result.status === 400 || result.status === 413 || result.status === 422) return { state: 'rejected' };
  const ack = result.status === 200 && record(result.data) ? receipt(result.data) : null;
  if (!ack || (change.kind !== 'create' && ack.memoId !== change.memoId)) return { state: 'uncertain' };
  return { state: 'acknowledged', receipt: ack };
}
