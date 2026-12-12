import type { Pool } from 'pg';
import { readRealmCategoryById, readRealmCategoryIdentity } from '../community/realm-category-identity.ts';
import { REALM_CATEGORY_SUBJECT_TYPES, REALM_CHARACTERS_CATEGORY } from '../community/realm-categories.ts';
import { readRealm } from '../community/realm-read.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { readItemTypes, readSubjectPageStates } from '../semantic/public-subject-facts.ts';
import { feedSnapshot } from './feed-snapshot.ts';

async function memberKeys(pool: Pool, realmId: string, refs: readonly string[], deadline: number) {
  if (refs.length > 128) throw new RangeError('A category match accepts at most 128 opening references');
  const route = routeOf(realmId);
  if (route === null || refs.length === 0) return [];
  return feedSnapshot(pool, route, deadline, async (client) => {
    const result = await client.query<{ subject_id: string }>(
      `SELECT subject_id FROM community.publication_head
       WHERE route = $1 AND realm_id = $2 AND verdict = 'adopt' AND subject_id = ANY($3::uuid[])`,
      [route, realmId, [...new Set(refs)]],
    );
    return result.rows.map(({ subject_id }) => subject_id);
  });
}

export async function readRealmCategoryCandidate(
  pool: Pool,
  realmId: string,
  refs: readonly string[],
  deadline: number,
) {
  if (refs.length === 0) return null;
  const category = await readRealmCategoryIdentity(pool, realmId, REALM_CHARACTERS_CATEGORY, deadline);
  if (!category) return null;
  const members = await memberKeys(pool, realmId, refs, deadline);
  const groups = new Map<number, string[]>();
  for (const id of members) {
    const route = routeOf(id);
    if (route === null) continue;
    const home = partitionOf(route);
    const ids = groups.get(home) ?? [];
    ids.push(id);
    groups.set(home, ids);
  }
  for (const [home, ids] of groups) {
    const match = await feedSnapshot(pool, routeOf(ids[0]!)!, deadline, async (client) => {
      const states = await readSubjectPageStates(client, home, ids);
      const terminal = states.filter((state) => state.visibility === 'visible' && !state.redirect).map(({ id }) => id);
      const types = await readItemTypes(client, terminal);
      return terminal.some((id) => types.get(id) === REALM_CATEGORY_SUBJECT_TYPES[category.key]);
    });
    if (match) return { categoryId: category.id, realmId };
  }
  return null;
}

export async function prepareRealmCategoryMatch(
  dependencies: { pool: Pool; access: Access; routeKey: Uint8Array; clock: () => Date },
  actor: Actor,
  target: { realmId: string } | { categoryId: string },
  refs: readonly string[],
  deadline: number,
) {
  const { pool } = dependencies;
  const readCategory = () =>
    'categoryId' in target
      ? readRealmCategoryById(pool, target.categoryId, deadline)
      : readRealmCategoryIdentity(pool, target.realmId, REALM_CHARACTERS_CATEGORY, deadline);
  async function observe() {
    const category = await readCategory();
    if (!category) return null;
    const realm = await readRealm(dependencies, actor, category.realmId, { deadline });
    if (!realm || realm.contextId === null) return null;
    const keys = await memberKeys(pool, category.realmId, refs, deadline);
    if (!keys.length) return null;
    const matches = new Set<string>();
    const verify: Array<() => Promise<void>> = [];
    for (let start = 0; start < keys.length; start += 100) {
      const page = await readCurrentSubjectSummaries(
        { ...dependencies, actor, deadline },
        keys.slice(start, start + 100),
      );
      for (const [id, summary] of page.summaries)
        if (summary?.id === id && summary.type === REALM_CATEGORY_SUBJECT_TYPES[category.key]) matches.add(id);
      verify.push(page.verify);
    }
    if (!matches.size) return null;
    for (const check of verify) await check();
    const remaining = await memberKeys(pool, category.realmId, [...matches], deadline);
    const current = await readRealm(dependencies, actor, category.realmId, { deadline });
    return remaining.length && current?.headRevisionId === realm.headRevisionId ? category : null;
  }

  if (refs.length === 0) return null;
  const before = await observe();
  if (!before) return null;
  return {
    categoryId: before.id,
    realmId: before.realmId,
    async current() {
      const after = await observe();
      return after?.id === before.id;
    },
  };
}
