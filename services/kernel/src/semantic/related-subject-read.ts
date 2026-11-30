import type { Pool, PoolClient } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { Item } from './contract/item-values.ts';
import { RELATED_SUBJECT_BATCH_LIMIT as BATCH_LIMIT } from './contract/subject-values.ts';
import { withReadTransaction } from './read.ts';
import readRelatedStatement from './read-related.sql';
import relatedVisibility from './related-visibility.sql';

type Queryable = Pick<PoolClient, 'query'>;

function assertBatch(ids: readonly string[], message: string): void {
  if (ids.length > BATCH_LIMIT) throw new TypeError(message);
}

export function relatedSubjectKeys(ids: readonly string[]) {
  const routes: number[] = [];
  const subjectIds: string[] = [];
  for (const id of new Set(ids)) {
    const route = routeOf(id);
    if (route !== null) {
      subjectIds.push(id);
      routes.push(route);
    }
  }
  return { routes, subject_ids: subjectIds };
}

export type RelatedState = {
  id: string;
  visibility: string;
  security_revision: string;
  redirect: string | null;
  labels: Item['labels'];
};

export type RelatedVisibility = Pick<RelatedState, 'id' | 'visibility' | 'redirect'>;

type RelatedEpisode = { ids: string[]; pending?: Promise<Map<string, RelatedState>> };

async function queryRelated(client: Queryable, ids: readonly string[]): Promise<Map<string, RelatedState>> {
  const states = new Map<string, RelatedState>();
  const keys = relatedSubjectKeys(ids);
  if (!keys.routes.length) return states;
  const rows = (await nativeSourceQuery(client, readRelatedStatement, {
    ...keys,
    partitions: keys.routes.map(partitionOf),
  })) as RelatedState[];
  for (const row of rows) states.set(row.id, { ...row, labels: row.labels ?? {} });
  return states;
}

/** Collect all requested related labels on this read episode. */
function loadRelatedInEpisode(
  client: object,
  ids: readonly string[],
  episode: RelatedEpisode,
): Promise<Map<string, RelatedState>> {
  assertBatch(ids, 'A related read accepts at most 256 ids');
  const known = episode.pending === undefined ? null : { ids: episode.ids, pending: episode.pending };
  if (known && ids.every((id) => known.ids.includes(id))) return known.pending;
  const pending = queryRelated(client as Queryable, ids).then(async (fetched) => {
    const prior = known ? await known.pending : new Map<string, RelatedState>();
    const merged = new Map(prior);
    for (const [id, state] of fetched) merged.set(id, state);
    return merged;
  });
  episode.ids = [...new Set([...(known?.ids ?? []), ...ids])];
  episode.pending = pending;
  return pending;
}

/** Loads current related state; callers may reuse it only within their bounded read episode. */
export function loadRelated(client: object, ids: readonly string[]): Promise<Map<string, RelatedState>> {
  assertBatch(ids, 'A related read accepts at most 256 ids');
  return queryRelated(client as Queryable, ids);
}

/** Read only the original visibility and latest redirect needed by a disclosure check. */
export async function readRelatedVisibility(
  client: Queryable,
  ids: readonly string[],
): Promise<Map<string, RelatedVisibility>> {
  assertBatch(ids, 'A related read accepts at most 256 ids');
  const keys = relatedSubjectKeys(ids);
  const rows = keys.routes.length ? await nativeSourceQuery(client, relatedVisibility, keys) : [];
  return new Map(rows.map((row) => [row.id, row]));
}

function isPool(value: Pool | PoolClient): value is Pool {
  return typeof (value as Pool).connect === 'function' && typeof (value as PoolClient).release !== 'function';
}

/** Labels of the requested ids, following one redirect, from this related-read episode. */
export async function readRelated(db: Pool | PoolClient, ids: readonly string[]) {
  assertBatch(ids, 'A related read accepts at most 256 ids');
  const assemble = async (client: PoolClient) => {
    const episode: RelatedEpisode = { ids: [] };
    const states = await loadRelatedInEpisode(client, ids, episode);
    const targets = [
      ...new Set(
        ids.flatMap((id) => {
          const state = states.get(id);
          return state?.visibility === 'visible' && state.redirect ? [state.redirect] : [];
        }),
      ),
    ];
    const targetStates = targets.length > 0 ? await loadRelatedInEpisode(client, targets, episode) : states;
    const related: Record<string, { labels: Item['labels']; redirect?: string }> = {};
    for (const id of ids) {
      const state = states.get(id);
      if (!state || state.visibility !== 'visible') continue;
      const target = state.redirect;
      if (target) {
        const redirected = targetStates.get(target);
        if (!redirected || redirected.visibility !== 'visible') continue;
        related[id] = { redirect: target, labels: redirected.labels };
        continue;
      }
      related[id] = { labels: state.labels };
    }
    return related;
  };
  if (isPool(db)) return withReadTransaction(db, assemble);
  return assemble(db);
}
