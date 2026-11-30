import { SearchUnavailableError } from './opensearch.ts';

// Keep each query node and its iterator counters, including nested clauses and every shard.
const iteratorFields = [
  'profile.shards.id',
  'profile.shards.searches.query.type',
  'profile.shards.searches.query.**.type',
  'profile.shards.searches.query.**.next_doc_count',
  'profile.shards.searches.query.**.advance_count',
].join(',');

export const searchResultFields =
  'error,status,timed_out,terminated_early,_shards,pit_id,hits.total,hits.hits,aggregations';
export const profiledSearchResultFields = searchResultFields + ',' + iteratorFields;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function measurePublicFilterIteratorSteps(body: unknown): number {
  const malformed = () => new SearchUnavailableError('Native consumer query profile is missing or malformed');
  if (!record(body) || !record(body.profile) || !Array.isArray(body.profile.shards)) throw malformed();
  // Completion is checked before profiling. Every executed shard must still have cost evidence;
  // skipped shards may have no query profile, but duplicates cannot stand in for another shard.
  if (
    !record(body._shards) ||
    typeof body._shards.total !== 'number' ||
    typeof body._shards.skipped !== 'number' ||
    body.profile.shards.length < body._shards.total - body._shards.skipped
  )
    throw malformed();
  const shardIds = new Set<string>();
  let count = 0;
  for (const shard of body.profile.shards) {
    if (
      !record(shard) ||
      typeof shard.id !== 'string' ||
      !shard.id.length ||
      shardIds.has(shard.id) ||
      !Array.isArray(shard.searches) ||
      !shard.searches.length
    )
      throw malformed();
    shardIds.add(shard.id);
    for (const search of shard.searches) {
      if (!record(search) || !Array.isArray(search.query) || !search.query.length) throw malformed();
      const pending: unknown[] = [...search.query];
      while (pending.length) {
        const node = pending.pop();
        if (!record(node) || !record(node.breakdown)) throw malformed();
        for (const field of ['next_doc_count', 'advance_count']) {
          const value = node.breakdown[field];
          if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw malformed();
          count += value;
          if (!Number.isSafeInteger(count)) throw malformed();
        }
        if (node.children !== undefined) {
          if (!Array.isArray(node.children)) throw malformed();
          pending.push(...node.children);
        }
      }
    }
  }
  return count;
}
