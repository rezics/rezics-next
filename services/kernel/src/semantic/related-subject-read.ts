import type { Pool, PoolClient } from 'pg';
import type { AnonymousSubjectReadObservation } from '../access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from './anonymous-subject-observation.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { Item } from './contract/item-values.ts';
import { GLOBAL_SUBJECT_CONTEXT, RELATED_SUBJECT_BATCH_LIMIT as BATCH_LIMIT } from './contract/subject-values.ts';
import { observedActiveRelease, routeZeroReleasePointer } from './definition-release-read.ts';
import { withReadTransaction } from './read.ts';
import { slotId } from './slots.ts';
import readRelatedStatement from './read-related.sql';
import readRelatedIdentities from './read-related-identities.sql';
import readLabelChoices from './read-label-choices.sql';

function listed<T>(result: T[] | T | null): T[] {
  if (result == null) return [];
  return Array.isArray(result) ? result : [result];
}

type Queryable = Pick<PoolClient, 'query'>;

function assertBatch(ids: readonly string[], message: string): void {
  if (ids.length > BATCH_LIMIT) throw new TypeError(message);
}

function relatedBindings(ids: readonly string[]) {
  const groups = new Map<number, { id: string; route: number }[]>();
  for (const id of new Set(ids)) {
    const route = routeOf(id);
    if (route === null) continue;
    const partition = partitionOf(route);
    const group = groups.get(partition) ?? [];
    group.push({ id, route });
    groups.set(partition, group);
  }
  const routes: number[] = [];
  const partition_nos: number[] = [];
  const subject_ids: string[] = [];
  // Retain the previous home-first order while addressing all bounded points together.
  for (const [partition, group] of groups) {
    for (const { id, route } of group) {
      routes.push(route);
      partition_nos.push(partition);
      subject_ids.push(id);
    }
  }
  return { routes, partition_nos, subject_ids };
}

export type RelatedState = {
  id: string;
  visibility: string;
  security_revision: string;
  redirect: string | null;
  labels: Item['labels'];
};
type RelatedIdentity = Pick<RelatedState, 'id' | 'visibility' | 'redirect'>;

type RelatedEpisode = { ids: string[]; pending?: Promise<Map<string, RelatedState>> };

async function queryRelated(client: Queryable, ids: readonly string[]): Promise<Map<string, RelatedState>> {
  const bindings = relatedBindings(ids);
  if (!bindings.subject_ids.length) return new Map();
  const rows = listed(
    await nativeSourceQuery(client, readRelatedStatement, bindings, { name: 'semantic_related_subject_points_v1' }),
  ) as RelatedState[];
  return new Map(rows.map((row) => [row.id, { ...row, labels: row.labels ?? {} }]));
}

/** One bounded statement for the requested visibility, eligibility, labels and redirects. */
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

/** Observe the original-language slot and current labels on the authorized home.
 * Keep the requested identity and its fences even if a redirect is present. */
export async function loadRelatedLabelChoice(
  client: Queryable,
  id: string,
): Promise<(RelatedState & { original: string | null }) | undefined> {
  const route = routeOf(id);
  if (route === null) return;
  const [row] = listed(
    await nativeSourceQuery(
      client,
      readLabelChoices,
      {
        partition_no: partitionOf(route),
        context_id: GLOBAL_SUBJECT_CONTEXT,
        subjects: [{ route, id, original: slotId(id, 'schema:inLanguage') }],
      },
      { name: 'semantic_related_label_choice_v1' },
    ),
  );
  if (row?.id !== id || row.security_revision === null) return;
  return { ...row, security_revision: row.security_revision, labels: (row.labels ?? {}) as Item['labels'] };
}

/** Read current foreign identity without collecting labels for the caller's disclosure decision. */
export async function loadRelatedIdentities(
  client: Queryable,
  ids: readonly string[],
): Promise<ReadonlyMap<string, RelatedIdentity>> {
  assertBatch(ids, 'A related read accepts at most 256 ids');
  const bindings = relatedBindings(ids);
  if (!bindings.subject_ids.length) return new Map();
  const rows = listed(
    await nativeSourceQuery(client, readRelatedIdentities, bindings, { name: 'semantic_related_identity_points_v1' }),
  );
  return new Map(rows.map((row) => [row.id, row]));
}

/** A directly visible singleton can supply Access's clock after its identity point read. */
export async function loadRelatedIdentityWithAccess(client: Queryable, id: string, databaseDeadline: string) {
  const bindings = relatedBindings([id]);
  const identity = new Map<string, RelatedIdentity>();
  if (!bindings.subject_ids.length) return { row: identity };
  const {
    rows: [found],
  } = await client.query<RelatedIdentity & { accessObservation: AnonymousSubjectReadObservation | null }>({
    name: 'semantic_related_identity_with_access_v1',
    text: `WITH identity_rows AS MATERIALIZED (${readRelatedIdentities.sql.trim().replace(/;$/, '')})
      SELECT identity_rows.*,
        CASE WHEN visibility='visible' AND redirect IS NULL
          THEN ${anonymousSubjectObservationSql('ARRAY[identity_rows.id]', '$4')}
        END AS "accessObservation"
      FROM identity_rows`,
    values: [...readRelatedIdentities['~standard'].query.encode(bindings), databaseDeadline],
  });
  if (!found) return { row: identity };
  const { accessObservation, ...state } = found;
  identity.set(state.id, state);
  return { row: identity, ...(accessObservation && { observation: accessObservation }) };
}

function isPool(value: Pool | PoolClient): value is Pool {
  return typeof (value as Pool).connect === 'function' && typeof (value as PoolClient).release !== 'function';
}

function relatedReader(
  ids: readonly string[],
  authorize?: (visible: ReadonlySet<string>) => Promise<ReadonlyMap<string, boolean>>,
  observed?: Map<string, RelatedState>,
) {
  return async (client: Queryable) => {
    const episode: RelatedEpisode = observed ? { ids: [...ids], pending: Promise.resolve(observed) } : { ids: [] };
    const states = await loadRelatedInEpisode(client, ids, episode);
    const decisions = authorize
      ? await authorize(new Set(ids.filter((id) => states.get(id)?.visibility === 'visible')))
      : undefined;
    const readable = decisions ? ids.filter((id) => decisions.get(id) === true) : ids;
    const targets = [
      ...new Set(
        readable.flatMap((id) => {
          const state = states.get(id);
          return state?.visibility === 'visible' && state.redirect ? [state.redirect] : [];
        }),
      ),
    ];
    const targetStates = targets.length > 0 ? await loadRelatedInEpisode(client, targets, episode) : states;
    const related: Record<string, { labels: Item['labels']; redirect?: string }> = {};
    for (const id of readable) {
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
}

/** Labels of the requested ids, following one redirect, from this related-read episode. */
export async function readRelated(
  db: Pool | PoolClient,
  ids: readonly string[],
  authorize?: (visible: ReadonlySet<string>) => Promise<ReadonlyMap<string, boolean>>,
) {
  assertBatch(ids, 'A related read accepts at most 256 ids');
  const assemble = relatedReader(ids, authorize);
  if (isPool(db)) return withReadTransaction(db, assemble);
  return assemble(db);
}

/** Project one Book reference and the active Definitions pointer on the same native snapshot. */
export async function readBookRelatedReference(client: Queryable, id: string, databaseDeadline?: string) {
  const ids = [id];
  const bindings = relatedBindings(ids);
  const empty: Awaited<ReturnType<typeof readRelated>> = {};
  const missing = { references: empty, active: null, genericPlan: false, coverlessType: null, accessObservation: null };
  if (!bindings.subject_ids.length) return missing;
  const query = readRelatedStatement['~standard'].query;
  // An absent routed Fact head rules out both compact and expanded image candidates.
  const coverless = databaseDeadline !== undefined;
  const {
    rows: [row],
  } = await client.query<
    RelatedState & {
      releaseDigest: string | null;
      releaseHead: number | null;
      planCacheMode: string | null;
      coverlessType: string | null;
      accessObservation: AnonymousSubjectReadObservation | null;
    }
  >({
    name: coverless
      ? 'semantic_book_related_subject_and_cover_state_v1'
      : 'semantic_book_related_subject_and_release_v1',
    text: `WITH related AS MATERIALIZED (${readRelatedStatement.sql.replace(/;\s*$/, '')})
      SELECT related.*, definitions.digest AS "releaseDigest", definitions.head AS "releaseHead",
        CASE WHEN related.redirect IS NULL AND definitions.head IS NOT NULL
          THEN set_config('plan_cache_mode', 'force_generic_plan', true) END AS "planCacheMode",
        ${
          coverless
            ? `cover_state.type AS "coverlessType",
             CASE WHEN cover_state.type IS NOT NULL
               THEN ${anonymousSubjectObservationSql('ARRAY[related.id]', '$4')} END AS "accessObservation"`
            : 'NULL AS "coverlessType", NULL AS "accessObservation"'
        }
      FROM related
      LEFT JOIN LATERAL (${routeZeroReleasePointer().replace(/;\s*$/, '')}) definitions
        ON related.visibility='visible'
      ${
        coverless
          ? `LEFT JOIN LATERAL (
            SELECT native.type
            FROM semantic.subject native
            JOIN core.partition home ON home.partition_no=($3::integer[])[1] AND home.write_state='active'
            WHERE related.visibility='visible' AND related.redirect IS NULL AND definitions.head IS NOT NULL
              AND native.route=($1::integer[])[1] AND native.subject_id=related.id::uuid
              AND native.route >= home.partition_no * 16 AND native.route < (home.partition_no + 1) * 16
              AND NOT EXISTS (SELECT FROM semantic.fact image
                WHERE (image.route,image.subject_id,image.slot_id)=(native.route,native.subject_id,$5::uuid)
                  AND image.route >= home.partition_no * 16 AND image.route < (home.partition_no + 1) * 16)
            LIMIT 1
          ) cover_state ON true`
          : ''
      }`,
    values: [...query.encode(bindings), ...(coverless ? [databaseDeadline, slotId(id, 'schema:image')] : [])],
  });
  if (!row) return missing;
  const { releaseDigest, releaseHead, planCacheMode, coverlessType, accessObservation, ...state } = row;
  const observed = new Map([[state.id, { ...state, labels: state.labels ?? {} }]]);
  const references = await relatedReader(ids, undefined, observed)(client);
  const active =
    Object.hasOwn(references, id) && releaseDigest !== null && releaseHead !== null
      ? await observedActiveRelease(client, { digest: releaseDigest, head: releaseHead })
      : null;
  return { references, active, genericPlan: planCacheMode === 'force_generic_plan', coverlessType, accessObservation };
}
