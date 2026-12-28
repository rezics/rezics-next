import type { KernelClient } from '@rezics/client';
import { memoFilters, memoTag, validMemoTag, type MemoIntent } from './memo';
import type { MemoCriteria } from './memo-return';
import { isKnowledgeId } from './private-knowledge';

export type MemoView = { id: string; name: string; filters: MemoCriteria };
export type MemoViews = { versionId: string | null; views: MemoView[] };
export type MemoViewsRead = { state: 'ready'; value: MemoViews } | { state: 'unavailable' | 'retired' };
export type MemoViewsWrite =
  | { state: 'saved'; versionId: string }
  | { state: 'conflict' | 'rejected' | 'retired' | 'unavailable' | 'uncertain' };

export function memoViewName(text: string) {
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}
export function memoViewNameKey(text: string) {
  return memoViewName(text).toLowerCase();
}

const fetch = { cache: 'no-store', redirect: 'manual' } as const;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function criteria(value: unknown): MemoCriteria {
  if (!record(value)) throw new Error('Invalid memo view criteria');
  const filters: MemoCriteria = memoFilters(value);
  const { alsoTag } = value;
  if (alsoTag !== undefined) {
    if (
      !filters.tag ||
      typeof alsoTag !== 'string' ||
      !validMemoTag(alsoTag) ||
      memoTag(alsoTag) !== alsoTag ||
      filters.tag.toLowerCase() === alsoTag.toLowerCase()
    )
      throw new Error('Invalid second memo label');
    filters.alsoTag = alsoTag;
  }
  if (!Object.keys(filters).length || Object.keys(value).some((key) => !Object.hasOwn(filters, key)))
    throw new Error('Invalid memo view fields');
  return filters;
}

/** Reconstruct a bounded snapshot before credential preparation and again on the server boundary. */
export function memoViewSet(versionId: unknown, views: unknown): MemoViews {
  if ((versionId !== null && !isKnowledgeId(versionId)) || !Array.isArray(views) || views.length > 24)
    throw new Error('Invalid memo view set');
  const ids = new Set<string>();
  const names = new Set<string>();
  const items = views.map((item) => {
    if (
      !record(item) ||
      Object.keys(item).length !== 3 ||
      !isKnowledgeId(item.id) ||
      typeof item.name !== 'string' ||
      item.name.length > 128
    )
      throw new Error('Invalid memo view');
    const name = memoViewName(item.name);
    const key = memoViewNameKey(name);
    if (!name || Array.from(name).length > 64 || /[\p{Cc}\p{Cs}]/u.test(name) || names.has(key) || ids.has(item.id))
      throw new Error('Invalid memo view name or identifier');
    ids.add(item.id);
    names.add(key);
    return { id: item.id, name, filters: criteria(item.filters) };
  });
  return { versionId, views: items };
}

export async function readMemoViews(client: KernelClient, accountId: string): Promise<MemoViewsRead> {
  const result = await client.accounts({ accountId }).knowledge['memo-views'].get({ fetch });
  if (result.status === 401 || result.status === 403 || result.status === 404) return { state: 'retired' };
  if (result.status !== 200 || !record(result.data)) return { state: 'unavailable' };
  const value = memoViewSet(result.data.versionId, result.data.views);
  if (value.versionId === null && value.views.length) return { state: 'unavailable' };
  return { state: 'ready', value };
}

export async function replaceMemoViews(
  client: KernelClient,
  binding: MemoIntent['binding'],
  { versionId: expectedVersionId, views }: MemoViews,
): Promise<MemoViewsWrite> {
  const result = await client
    .accounts({ accountId: binding.viewer })
    .knowledge['memo-views'].put(
      { expectedVersionId, views },
      { headers: { 'idempotency-key': JSON.stringify(binding.idempotencyKey) }, fetch },
    );
  if (result.status === 401 || result.status === 403 || result.status === 404) return { state: 'retired' };
  if (result.status === 412) return { state: 'conflict' };
  if (result.status === 400 || result.status === 413 || result.status === 422) return { state: 'rejected' };
  if (
    result.status === 200 &&
    record(result.data) &&
    isKnowledgeId(result.data.versionId) &&
    result.data.versionId !== expectedVersionId
  )
    return { state: 'saved', versionId: result.data.versionId };
  return { state: 'uncertain' };
}
