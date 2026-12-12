import type { Pool } from 'pg';
import { readRealmCategoryById, readRealmCategoryIdentity } from '../community/realm-category-identity.ts';
import { REALM_CATEGORY_KEYS, realmCategoryMatches, type RealmCategory } from '../community/realm-categories.ts';
import { readRealm } from '../community/realm-read.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { activeRelease } from '../semantic/definitions.ts';
import { readItemTypes, readSubjectPageStates } from '../semantic/public-subject-facts.ts';
import { feedSnapshot } from './feed-snapshot.ts';
import type { ThreadView } from './model.ts';

async function memberKeys(pool: Pool, realmId: string, refs: readonly string[], deadline: number) {
  if (refs.length > 128) throw new RangeError('A category match accepts at most 128 opening references');
  const route = routeOf(realmId);
  if (route === null || refs.length === 0) return [];
  return feedSnapshot(pool, route, deadline, async (client) => {
    const result = await client.query<{ subject_id: string }>(
      `SELECT h.subject_id FROM community.publication_head h
       JOIN community.realm r ON (r.route, r.realm_id) = (h.route, h.realm_id)
       WHERE h.route = $1 AND h.realm_id = $2 AND h.verdict = 'adopt' AND h.subject_id = ANY($3::uuid[])
         AND r.state = 'active' AND r.context_id IS NOT NULL`,
      [route, realmId, [...new Set(refs)]],
    );
    return result.rows.map(({ subject_id }) => subject_id);
  });
}

/** One bounded opening pass. The inventory records potential reasons only, never a viewer decision. */
export async function readRealmCategoryCandidates(
  pool: Pool,
  realmId: string,
  refs: readonly string[],
  deadline: number,
) {
  const members = await memberKeys(pool, realmId, refs, deadline);
  if (!members.length) return [];
  const active = await activeRelease(pool, undefined, deadline);
  if (!active) throw new ProblemError('dependency_unavailable');
  const groups = new Map<number, string[]>();
  for (const id of members) {
    const route = routeOf(id);
    if (route === null) continue;
    const home = partitionOf(route);
    const ids = groups.get(home) ?? [];
    ids.push(id);
    groups.set(home, ids);
  }
  const matched = new Set<RealmCategory>();
  for (const [home, ids] of groups) {
    const types = await feedSnapshot(pool, routeOf(ids[0]!)!, deadline, async (client) => {
      const states = await readSubjectPageStates(client, home, ids);
      const terminal = states.filter((state) => state.visibility === 'visible' && !state.redirect).map(({ id }) => id);
      return readItemTypes(client, terminal);
    });
    for (const type of types.values()) {
      // Semantic's summary exposes the declared type and the active release's emitted bases.
      const summary = { type, types: [type, ...(active.release.types[type]?.bases ?? [])] };
      for (const key of REALM_CATEGORY_KEYS) if (realmCategoryMatches(key, summary)) matched.add(key);
    }
    if (matched.size === REALM_CATEGORY_KEYS.length) break;
  }
  const categoryIds: string[] = [];
  for (const key of REALM_CATEGORY_KEYS) {
    if (!matched.has(key)) continue;
    const category = await readRealmCategoryIdentity(pool, realmId, key, deadline);
    if (category) categoryIds.push(category.id);
  }
  return categoryIds;
}

type Opening = Pick<ThreadView, 'placeId' | 'subjectIds'>;

/** Share the opening's disclosed members only within one observation. Each final pass starts fresh. */
export function createRealmCategoryMatcher(
  dependencies: { pool: Pool; access: Access; routeKey: Uint8Array; clock: () => Date },
  actor: Actor,
  deadline: number,
) {
  const { pool } = dependencies;
  const observations = new WeakMap<Opening, Promise<Set<RealmCategory>>>();
  async function observe({ placeId: realmId, subjectIds }: Opening) {
    const categories = new Set<RealmCategory>();
    const realm = await readRealm(dependencies, actor, realmId, { deadline });
    if (!realm || realm.contextId === null) return categories;
    const keys = await memberKeys(pool, realmId, subjectIds, deadline);
    const matches = new Map<string, RealmCategory[]>();
    const verify: Array<() => Promise<void>> = [];
    for (let start = 0; start < keys.length; start += 100) {
      const page = await readCurrentSubjectSummaries(
        { ...dependencies, actor, deadline },
        keys.slice(start, start + 100),
      );
      for (const [id, summary] of page.summaries) {
        if (summary?.id !== id) continue;
        const kinds = REALM_CATEGORY_KEYS.filter((key) => realmCategoryMatches(key, summary));
        if (kinds.length) matches.set(id, kinds);
      }
      verify.push(page.verify);
    }
    if (!matches.size) return categories;
    for (const check of verify) await check();
    const remaining = await memberKeys(pool, realmId, [...matches.keys()], deadline);
    const current = await readRealm(dependencies, actor, realmId, { deadline });
    if (current?.headRevisionId !== realm.headRevisionId) return categories;
    for (const id of remaining) {
      for (const key of matches.get(id) ?? []) categories.add(key);
    }
    return categories;
  }

  return async (opening: Opening, categoryId: string) => {
    if (!opening.subjectIds.length) return false;
    const category = await readRealmCategoryById(pool, categoryId, deadline);
    if (!category || category.realmId !== opening.placeId) return false;
    let observation = observations.get(opening);
    if (!observation) {
      observation = observe(opening);
      observations.set(opening, observation);
    }
    return (await observation).has(category.key);
  };
}
