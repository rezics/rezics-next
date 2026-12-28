import { memoizedValue } from '../memoized.ts';
import { bindSqlOperands } from '../database/pg-parameters.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { AccessClient } from '../request/access.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { publishedFactInputs, type PublishedFactProof } from './book-list-fact-proof.ts';
import type { ListHome } from './list-presentation-identity.ts';
import type { ListInputHeader } from './list-input-page.ts';
import provenance from './list-presentation-provenance.sql';

export type ListAccount = { id: string; state: string; fenced: boolean; epoch: string };
export const selectedAccounts = `SELECT a.account_id::text AS id, a.state, a.authn_fenced AS fenced,
    a.minimum_authn_epoch::text AS epoch
  FROM unnest($1::integer[], $2::uuid[]) wanted(route,id)
  JOIN LATERAL (SELECT account_id,state,authn_fenced,minimum_authn_epoch FROM access.account
    WHERE route=wanted.route AND account_id=wanted.id LIMIT 1) a ON true`;

// A current small Global range can prove absence for all requested relation
// properties in one seek. The ninth present row always requires the general
// per-property readers. Keep provenance in column order for the List proof.
function closeInputs() {
  return memoizedValue(
    closeInputs,
    () => `WITH requested AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset($3::jsonb)
      AS k(route integer,id uuid,epoch integer,position bigint,properties text[])
  ), covered AS MATERIALIZED (
    SELECT NOT EXISTS (
      SELECT FROM requested k
      LEFT JOIN core.consumer_checkpoint c ON c.partition_no=k.route/16 AND c.consumer='semantic_links'
      CROSS JOIN LATERAL (
        SELECT count(*) AS n, bool_or(l.relation AND l.filter_value='00000000-0000-0000-0000-000000000000'::uuid
          AND l.property=ANY(k.properties)) AS relevant
        FROM (SELECT property,filter_value,relation FROM semantic.outbound_link
          WHERE route=k.route AND subject_id=k.id AND context_id='${GLOBAL_SUBJECT_CONTEXT}'::uuid AND present
          ORDER BY property,filter_value,order_key,target_subject_id,statement_id LIMIT 9) l
      ) links
      WHERE c.epoch IS DISTINCT FROM k.epoch OR c.position IS NULL OR c.position < k.position
        OR links.n>8 OR links.relevant
    ) AND NOT EXISTS (
      SELECT FROM unnest($4::integer[]) h(home)
      WHERE NOT EXISTS (SELECT FROM core.partition p WHERE p.partition_no=h.home AND p.write_state='active')
    ) AS ok
  ), origins AS (${bindSqlOperands(provenance.sql.trim().replace(/;$/, ''), ['$5'])}),
     accounts AS (${selectedAccounts})
  SELECT (SELECT json_agg(o) FROM origins o) AS origins,
    (SELECT coalesce(jsonb_agg(a ORDER BY id),'[]'::jsonb) FROM accounts a) AS accounts
  FROM covered WHERE ok AND NOT EXISTS (
    SELECT FROM origins WHERE source IS NOT NULL AND source <> 'null'::jsonb
  )`,
  );
}

/** Only on the authorized List closing snapshot for fully guarded original Books. */
export async function readScalarBookClose(
  client: AccessClient,
  proofs: ReadonlyMap<string, PublishedFactProof>,
  partitions: ReadonlyMap<number, ListHome>,
  visible: ReadonlyMap<string, { header: ListInputHeader }>,
  requested: readonly { id: string; property: string }[],
  relations: readonly { id: string; property: string }[],
  accounts: string[],
) {
  if (
    !visible.size ||
    visible.size > 100 ||
    !accounts.length ||
    accounts.length > 100 ||
    !relations.length ||
    relations.length > 512 ||
    accounts.some((id) => routeOf(id) === null)
  )
    return;
  const routes = accounts.map((id) => routeOf(id)!);
  const homes = [...new Set(routes.map(partitionOf))];
  const properties = Map.groupBy(requested, ({ id }) => id);
  const related = Map.groupBy(relations, ({ id }) => id);
  const holders: Parameters<typeof publishedFactInputs>[2] = [];
  const subjects = [];
  for (const [id, { header }] of visible) {
    const route = routeOf(id)!;
    const items = properties.get(id);
    const names = new Set(related.get(id)?.map(({ property }) => property));
    if (
      !items ||
      !names.size ||
      header.type !== 'schema:Book' ||
      header.redirect ||
      header.source_position === null ||
      header.source_epoch !== partitions.get(partitionOf(route))?.epoch
    )
      return;
    const slotInputs = items.map(({ property }) => ({
      property,
      locators: [],
      slots: names.has(property) ? [] : [undefined],
    }));
    holders.push([id, { header, slotInputs }]);
    subjects.push({ route, id, epoch: header.source_epoch, position: header.source_position, properties: [...names] });
  }
  const proof = publishedFactInputs(proofs, partitions, holders);
  if (proof.eligible !== holders.length || !proof.keys.length) return;
  const values = [routes, accounts, JSON.stringify(subjects), homes, JSON.stringify(proof.keys)];
  if (Buffer.byteLength(JSON.stringify(values)) > 65_536) return;
  const {
    rows: [row],
  } = await client.query<{
    origins: Parameters<typeof proof.confirm>[0] | null;
    accounts: ListAccount[];
  }>({ name: 'semantic_list_scalar_close_v1', text: closeInputs(), values });
  if (!row?.origins) return;
  const confirmed = proof.confirm(row.origins);
  if (confirmed.size === holders.length)
    return { states: new Map(row.accounts.map((account) => [account.id, account])), confirmed };
}
