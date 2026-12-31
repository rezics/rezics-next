import type { Release } from '@rezics/definitions';
import { facetProperties, relationFacetProperty, type GameGenreFilter } from '@rezics/filter';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { prepareReadDecisions, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { activeRelease, readBaseReleases, readRelease } from './definition-release-read.ts';
import { relatedReadDecisionEligibility } from './eligibility.ts';
import { fencedIds, FencePending, type CandidateSource } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { withReadTransaction } from './read.ts';
import {
  readRelationHeadersOnSnapshot,
  relationSource,
  type RelationHeaderRows,
  type SelectedStatement,
} from './search-relations.ts';
import readSelected from './search-selected-batch.sql';
import readProbes from './search-selected-probe-batch.sql';
import { withPublicStatementReader } from './statement-reader.ts';

const GAME = 'schema:VideoGame';
const RELEASE = 'wd:Q20631656';
const WORK = 'schema:exampleOfWork';
const GENRE = 'schema:genre';
const DATE = 'schema:datePublished';
const ZERO = '00000000-0000-0000-0000-000000000000';
const CANDIDATES = 100;
const ROWS = 256;
const IDENTITIES = 512;
const DIGESTS = 8;
const WITNESS_BYTES = 8192;

type Header = RelationHeaderRows['subjects'][number];
export type GameGenreMembershipKind = GameGenreFilter | 'all+releases';
export type GameGenreWork = { identities: number; witnesses: number; seeks: number; emptySeeks: number; bytes: number };

/** Raw rows include ineligible and fenced entries. A dense holder cannot exhaust an
 * unbounded catalogue walk, and a saturated stream cannot certify a non-match. */
export function gameGenreMembershipBounds(kind: GameGenreMembershipKind, count: number) {
  if (!Number.isSafeInteger(count) || count < 0 || count > CANDIDATES)
    throw new RangeError('Invalid Game genre membership size');
  const links = kind === 'all' ? 0 : Math.min(ROWS, Math.max(32, count * 4));
  const dates = kind === 'before-2000' ? Math.min(ROWS, count * 2 + 2) : 0;
  const genres = Math.min(ROWS, Math.max(32, (links || count) + 2 + (kind === 'all+releases' ? count : 0)));
  const identities = Math.min(IDENTITIES, count + links + 1 + Math.max(4, count));
  const witnesses = links + dates + genres + 1 + Number(links > 0) + Number(dates > 0);
  const seeks = count + links + (dates ? count : 0);
  return { links, dates, genres, identities, witnesses, seeks, emptySeeks: seeks, bytes: WITNESS_BYTES * witnesses };
}

/** Preserve the existing routed prefix and exact-value probe plans. The join
 * needs values, qualifiers and source fences, with no transfer of references.
 * Return a sentinel for an oversized row so an incomplete stream cannot pass. */
function selectionPacket(statement: typeof readSelected | typeof readProbes) {
  return `SELECT CASE WHEN octet_length(row_to_json(w)::text) <= ${WITNESS_BYTES}
                 THEN row_to_json(w) END AS witness
    FROM (
      SELECT s.route, s.subject_id, s.slot_id, s.candidate_id, s.property, s.rank,
             s.ordinal, s.revision, s.release, s.relation, s.eligible,
             CASE WHEN s.eligible THEN s.body - 'references'::text END AS body,
             CASE WHEN s.eligible THEN s.source END AS source
      FROM (${statement.sql.trim().replace(/;$/, '')}) s
    ) w`;
}

function unavailable(): never {
  throw new AccessUnavailableError('contention');
}

/** One bounded positive join over the public Global selection. A release must link to
 * a visible Game that itself has the exact genre. No relation samples or index rows
 * can prove absence. Callers retain the reviewed binding and recheck at publication. */
export async function readCurrentGameGenreMembership(
  { pool, access, routeKey }: { pool: Pool; access: Access; routeKey: Uint8Array },
  input: { actor: Actor; deadline: number; ids: readonly string[]; genreId: string; kind: GameGenreMembershipKind },
): Promise<{ matches: readonly boolean[]; work: GameGenreWork }> {
  const { actor, deadline, genreId, kind } = input;
  const ids = [...input.ids];
  const bounds = gameGenreMembershipBounds(kind, ids.length);
  if (routeOf(genreId) === null || ids.some((id) => routeOf(id) === null))
    throw new TypeError('Invalid Game genre membership request');
  const work: GameGenreWork = { identities: 0, witnesses: 0, seeks: 0, emptySeeks: 0, bytes: 0 };
  if (!ids.length) return { matches: [], work };
  const prepare = (viewer: Actor) =>
    prepareReadDecisions(access, { actor: viewer, actions: new Set(['subject:read']), context: { pool, deadline } });
  const readers = [await prepare(actor)];
  if (actor.kind !== 'anonymous') readers.push(await prepare({ kind: 'anonymous' }));
  const relations = relationSource(pool, routeKey);
  return withPublicStatementReader(() =>
    withReadTransaction(
      pool,
      async (tx) => {
        const active = (await activeRelease(tx)) ?? unavailable();
        const definitions = new Map<string, Release | null>([[active.digest, active.release]]);
        const checked = new Set<string>();
        const visible = new Map<string, Header>();

        // Read each original once, including shared works, qualifier targets and suppressed rows.
        // Each batch uses exact routed keys across homes in this same repeatable-read snapshot.
        async function disclose(requested: readonly string[]) {
          const missing = [...new Set(requested)].filter((id) => !checked.has(id));
          if (missing.length + checked.size > bounds.identities) unavailable();
          work.identities += missing.length;
          for (let offset = 0; offset < missing.length; offset += CANDIDATES) {
            const batch = missing.slice(offset, offset + CANDIDATES);
            const keys = batch.map((id) => ({ id, route: routeOf(id) ?? unavailable() }));
            const homes = [...new Set(keys.map(({ route }) => partitionOf(route)))];
            const page = (await readRelationHeadersOnSnapshot(tx, keys, homes, 'source')) ?? unavailable();
            if (page.owners.length !== homes.length || page.owners.some((home) => home.writeState !== 'active'))
              unavailable();
            const owners = new Map(
              page.owners.map((home) => [home.partitionNo, { ...home, position: BigInt(home.position) }]),
            );
            const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, batch, owners);
            if (mappings.length !== batch.length) unavailable();
            const headers = new Map(page.subjects.map((subject) => [subject.id, subject]));
            const permitted = new Set<string>();
            for (const [index, mapping] of mappings.entries()) {
              const id = batch[index]!;
              if (mapping.state === 'absent') {
                if (headers.get(id)?.visibility === 'visible') unavailable();
                continue;
              }
              if (mapping.state !== 'mapped' || mapping.original !== id) unavailable();
              if (mapping.terminal === id) permitted.add(id);
            }
            for (const reader of readers) {
              const decision = await reader.decide(tx, {
                action: 'subject:read',
                resourceType: 'semantic.subject',
                ids: batch,
                eligibility: relatedReadDecisionEligibility(),
              });
              for (const id of batch) {
                const verdict = decision[id] ?? unavailable();
                if (!verdict.allowed) permitted.delete(id);
              }
            }
            for (const id of permitted) {
              const subject = headers.get(id) ?? unavailable();
              if (subject.visibility === 'visible' && !subject.redirect) visible.set(id, subject);
            }
            for (const id of batch) checked.add(id);
          }
        }

        async function selected(holders: readonly string[], property: typeof WORK | typeof GENRE | typeof DATE) {
          const type = property === GENRE ? GAME : RELEASE;
          const datatype = property === DATE ? 'time' : 'wikibase-item';
          if (
            !facetProperties(active.release, [type]).includes(property) ||
            (property !== DATE && !relationFacetProperty(active.release, property)) ||
            active.release.properties[property]?.datatype !== datatype
          )
            unavailable();
          const keys = [...new Set(holders)].flatMap((id) => {
            const subject = visible.get(id);
            if (subject?.type !== type) return [];
            if (!subject.selection_ready || subject.current_revision === null) unavailable();
            return [{ route: subject.route, subject_id: id }];
          });
          if (!keys.length) return [];
          // One sentinel applies to the whole batch as well as to each ordered holder stream.
          const bound = property === WORK ? bounds.links : property === DATE ? bounds.dates : bounds.genres;
          work.seeks += keys.length;
          const exact = property === GENRE;
          const query = exact ? readProbes : readSelected;
          const requests = keys.map((key) =>
            exact
              ? { ...key, property, value: genreId, after_slot: ZERO, after_candidate: ZERO }
              : { ...key, properties: [property] },
          );
          const { rows: packet } = await tx.query<{ witness: SelectedStatement | null }>({
            name: exact ? 'semantic_game_genre_membership_v1' : 'semantic_game_release_membership_v1',
            text: selectionPacket(query),
            values: nativeQueryValues(query, {
              partition_no: null,
              property_limit: bound + 1,
              input_limit: bound + 1,
              requests: jsonArrayParameter(requests),
            }),
          });
          if (packet.length > bound) unavailable();
          const rows = packet.map(({ witness }) => witness ?? unavailable());
          const bytes = Buffer.byteLength(JSON.stringify(rows));
          if (bytes > (bound + 1) * WITNESS_BYTES) unavailable();
          work.emptySeeks += keys.length - new Set(rows.map((row) => row.subject_id)).size;
          work.witnesses += rows.length + 1;
          work.bytes += bytes;
          const digests = [...new Set(rows.map((row) => row.release))].filter((digest) => !definitions.has(digest));
          if (definitions.size + digests.length > DIGESTS) unavailable();
          if (digests.length) {
            const bases = await readBaseReleases(tx, digests, true);
            for (const digest of digests)
              definitions.set(digest, bases.get(digest) ?? (await readRelease(tx, digest)) ?? unavailable());
          }
          const values = rows.filter((row) => {
            if (!row.eligible) return false;
            const body = row.body as { value?: { type?: string }; qualifiers?: unknown };
            if (
              row.property !== property ||
              row.relation !== (property !== DATE) ||
              (body?.qualifiers !== undefined && !Array.isArray(body.qualifiers))
            )
              unavailable();
            return body?.value?.type !== 'novalue' && body?.value?.type !== 'somevalue';
          });
          const prepared = relations.prepareSelectionDisclosure(
            values,
            definitions,
            visible,
            active,
            'game-membership',
          );
          if (prepared.length !== values.length) unavailable();
          const fenced = await fencedIds(
            tx,
            routeKey,
            prepared.map(({ row }, index) => ({ id: String(index), source: row.source as CandidateSource | null })),
            'in-fence-read',
          ).catch((error) => {
            if (error instanceof FencePending) unavailable();
            throw error;
          });
          const allowed = prepared.filter((_, index) => !fenced.has(String(index)));
          await disclose(allowed.flatMap(({ dependencies }) => dependencies));
          return allowed.flatMap(({ row, statement, dependencies }) => {
            if (!dependencies.every((id) => visible.has(id))) return [];
            if (statement.qualifiers?.some((q) => q.property === 'rezics:spoilerLevel' && q.value !== '0')) return [];
            if (property === DATE) {
              if (statement.facet?.kind !== 'time') unavailable();
              if (statement.facet.year >= 2000) return [];
            } else if (statement.facet?.kind !== 'item') unavailable();
            return [{ subject: row.subject_id, target: statement.value }];
          });
        }

        await disclose([...ids, genreId]);
        if (visible.get(genreId)?.type !== 'skos:Concept') return { matches: ids.map(() => false), work };
        const candidates = kind === 'before-2000' ? (await selected(ids, DATE)).map(({ subject }) => subject) : ids;
        const links = kind === 'all' ? undefined : await selected(candidates, WORK);
        const games = links?.map(({ target }) => target) ?? [];
        if (kind === 'all' || kind === 'all+releases') games.push(...ids);
        const genres = await selected(games, GENRE);
        const matches = new Set(genres.flatMap(({ subject, target }) => (target === genreId ? [subject] : [])));
        const result = new Set(links?.flatMap(({ subject, target }) => (matches.has(target) ? [subject] : [])));
        if (kind === 'all' || kind === 'all+releases') for (const id of matches) result.add(id);
        return { matches: ids.map((id) => result.has(id)), work };
      },
      deadline,
    ),
  );
}
