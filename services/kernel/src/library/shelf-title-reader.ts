import { pg, and } from '../database/pg-fragment.ts';
import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import type { ShelfDateReader, ShelfEntry, ShelfSeek } from './shelf-contract.ts';
import { isShelfEntryState, MAX_SHELF_PAGE_SIZE } from './contract/index.ts';
import { shelfTitlePolicy, titleLanguages } from './shelf-title-source.ts';
import { SHELF_TITLE_KEY_POLICY, shelfTitleFragments } from './shelf-title-key.ts';
import { ShelfReadUnavailableError } from './shelf-reader-unavailable.ts';

type Client = Pick<PoolClient, 'query'>;

/** Same native RR snapshot as the ordered page; source observations have already been released. */
export async function shelfTitleBinding(
  client: Client,
  route: number,
  accountId: string,
  languages: readonly string[],
  sourceBasis: string,
) {
  const policy = shelfTitlePolicy(languages);
  const { rows } = await client.query<{ generation: string; population: string }>(
    `SELECT h.generation,h.population::text FROM library.shelf_title_head h
     JOIN library.shelf_title_owner o USING(route,account_id)
     WHERE h.route=$1 AND h.account_id=$2::uuid AND h.policy=$3 AND h.source_basis=$4
       AND h.phase='ready' AND h.population=o.population`,
    [route, accountId, policy, sourceBasis],
  );
  if (!rows[0]) throw new (ShelfReadUnavailableError())('complete current native title generation');
  return {
    titleGeneration: rows[0].generation,
    titlePopulation: rows[0].population,
    titlePolicy: policy,
    titleKeyPolicy: SHELF_TITLE_KEY_POLICY,
    titleSourceBasis: sourceBasis,
    titleLanguages: JSON.stringify(titleLanguages(languages)),
  };
}

export function validShelfTitleSeek(key: string): boolean {
  if (key === 'm:') return true;
  if (!/^l:[A-Za-z0-9_-]*$/.test(key) || key.length > 1368) return false;
  const bytes = Buffer.from(key.slice(2), 'base64url');
  return bytes.length <= 1024 && bytes.toString('base64url') === key.slice(2);
}

/** Two disjoint, independently limited native ranges; missing titles stay last in both directions. */
export function createShelfTitleReader(): ShelfDateReader {
  return {
    async page(client, route, accountId, query, after) {
      if (query.orderBy !== 'title' || !['asc', 'desc'].includes(query.direction))
        throw new TypeError('Invalid shelf title order');
      if (routeOf(accountId) !== route) throw new TypeError('Invalid shelf owner route');
      if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > MAX_SHELF_PAGE_SIZE)
        throw new RangeError('Invalid shelf page limit');
      if (query.state !== null && !isShelfEntryState(query.state)) throw new TypeError('Invalid shelf state');
      if (query.typeId !== null && routeOf(query.typeId) !== route) throw new TypeError('Invalid private shelf type');
      if (!query.titleGeneration || (after && (routeOf(after.subjectId) === null || !validShelfTitleSeek(after.key))))
        throw new TypeError('Invalid shelf title seek or generation');
      const order = query.direction === 'asc' ? pg`ASC` : pg`DESC`;
      const comparison = query.direction === 'asc' ? pg`>` : pg`<`;
      const conditions = [
        pg`route=${route}`,
        pg`account_id=${accountId}::uuid`,
        pg`generation=${query.titleGeneration}::uuid`,
      ];
      if (query.state !== null) conditions.push(pg`state=${query.state}::text`);
      if (query.typeId !== null) conditions.push(pg`type_id=${query.typeId}::uuid`);
      const predicate = and(conditions);
      let labelled = pg`${predicate} AND NOT missing`;
      let missing = pg`${predicate} AND missing`;
      if (query.titleContains) {
        // Short CJK terms and punctuation need the same literal semantics as longer fragments.
        // The posting lists narrow candidates. Only the complete, ordered substring proves a match.
        const fragments = JSON.stringify(shelfTitleFragments(query.titleGeneration, query.titleContains, true));
        labelled = pg`${labelled} AND fragments @> ARRAY(SELECT jsonb_array_elements_text(${fragments}::jsonb))
          AND strpos(normalized_title, ${query.titleContains}::text) > 0`;
        missing = pg`FALSE`;
      } else if (query.titlePrefix) {
        const lower = Buffer.from(query.titlePrefix, 'utf8');
        const upper = Buffer.from(lower);
        // UTF-8 never ends in 0xff. The successor is a byte bound, not necessarily text.
        upper.writeUInt8(upper.readUInt8(upper.length - 1) + 1, upper.length - 1);
        labelled = pg`${labelled} AND key >= ${lower}::bytea AND key < ${upper}::bytea`;
        missing = pg`FALSE`;
      }
      if (after) {
        const subject = pg`${after.subjectId}::uuid`;
        if (after.key === 'm:') {
          labelled = pg`${labelled} AND FALSE`;
          missing = pg`${missing} AND subject_id${comparison}${subject}`;
        } else {
          const key = Buffer.from(after.key.slice(2), 'base64url');
          labelled = pg`${labelled} AND (key,subject_id)${comparison}(${key}::bytea,${subject})`;
        }
      }
      const count = pg`${query.limit + 1}::integer`;
      type Row = Omit<ShelfEntry, 'activeProgressSession'> & { key: Buffer; missing: boolean; current: boolean };
      const statement = pg`WITH selected AS MATERIALIZED (
           SELECT * FROM (
             (SELECT route,account_id,subject_id,incarnation_id,transaction_id,state,type_id,key,missing FROM library.shelf_title_key WHERE ${labelled}
               ORDER BY key ${order},subject_id ${order} LIMIT ${count})
             UNION ALL
             (SELECT route,account_id,subject_id,incarnation_id,transaction_id,state,type_id,key,missing FROM library.shelf_title_key WHERE ${missing}
               ORDER BY key ${order},subject_id ${order} LIMIT ${count})
           ) candidates ORDER BY missing,key ${order},subject_id ${order} LIMIT ${count}
         ) SELECT s.subject_id AS "subjectId",e.incarnation_id AS "incarnationId",e.state,e.audience,e.revision,
           e.created_at::text AS "createdAt",e.updated_at::text AS "updatedAt",
           e.activity_at::text AS "lastActivityAt",e.finished_at::text AS "finishedAt",s.key,s.missing,
           (e.subject_id IS NOT NULL AND e.incarnation_id=s.incarnation_id AND e.transaction_id=s.transaction_id
             AND e.state=s.state AND e.type_id=s.type_id) AS current
         FROM selected s LEFT JOIN library.entry e USING(route,account_id,subject_id)
         ORDER BY s.missing,s.key ${order},s.subject_id ${order}`.compile();
      const { rows } = await client.query<Row>(statement.text, statement.values);
      if (rows.some((row) => row.current !== true || row.lastActivityAt === null))
        throw new (ShelfReadUnavailableError())('current complete title Entry basis');
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const position: ShelfSeek | undefined = last
        ? {
            key: last.missing ? 'm:' : `l:${last.key.toString('base64url')}`,
            subjectId: last.subjectId,
          }
        : undefined;
      return {
        entries: page.map(({ key: _key, missing, current: _current, ...entry }) => ({
          ...entry,
          titleCoverage: missing ? ('missing' as const) : ('labelled' as const),
        })),
        more: rows.length > query.limit,
        ...(position ? { after: position } : {}),
      };
    },
  };
}
