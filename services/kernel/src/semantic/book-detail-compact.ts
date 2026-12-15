import { inlineProjectionSuffixSql, inlineProjectionUnaffected, type InlineProjectionSuffix } from '../events/log.ts';
import { detailLinksUnaffected } from './link-projection-inputs.ts';
import { capturePublicStampSql, rememberNativeBook, type PublicStamp } from './book-presentation-inputs.ts';
import type { PoolClient } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { currentSemanticRecordSourceSet } from './record-source-set.ts';
import { candidateFact, type Candidate, type GlobalPropertySlotReader } from './slots.ts';
import { detailSlotId } from './item.ts';
import { readsPrivateStatements, statementAudience } from './statement-disclosure.ts';
import type { SubjectReadRow } from './subject-reading-application.ts';
import type { SubjectDetailIdentity } from './eligibility.ts';
import identity from './read-subject-identity.sql';
import holder from './read-subject.sql';
import hidden from './slots-read-hidden.sql';
import preview from './subject-global-link-previews.sql';

function bind(sql: string, names: readonly string[], expressions: Readonly<Record<string, string>>) {
  return sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$(\d+)\b/g, (_, index: string) => {
      const key = names[Number(index) - 1]!;
      if (!Object.hasOwn(expressions, key)) throw new TypeError('Unknown holder operand');
      return expressions[key]!;
    });
}

const subject = { route: 'request.route', subject_id: 'request.subject_id' };
const audience = { viewer_moderator: '$2', viewer_account: '$3' };
const read = bind(holder.sql, holder.params, {
  ...subject,
  probe_global_properties: 'true',
  public_detail: 'true',
  include_term_sources: 'true',
});
const withheld = bind(hidden.sql, hidden.params, {
  ...audience,
  candidates: `(SELECT coalesce(jsonb_agg(jsonb_build_object('route',request.route,
    'subject_id',request.subject_id,'candidate_id',statement_id)), '[]'::jsonb)
    FROM compact_facts WHERE kind='statement' AND NOT relation)`,
});

/** The ninth entry makes the entire shortcut unavailable. Count every Fact
 * and present Global link before selecting any property or filtering payloads. */
export function createBookHolderRead<R extends { property: string }, P>(
  previewSql: string,
  expose: (client: CommandTransaction, id: string, rows: R[]) => P[],
) {
  const links = bind(previewSql, [...preview.params, 'viewer_moderator', 'viewer_account'], {
    ...subject,
    ...audience,
    page_limit: '13',
    prove_native: 'true',
    properties: 'ARRAY(SELECT DISTINCT property FROM compact_links)',
  });
  const select = `SELECT request.ordinal,holder.*,
    CASE WHEN holder.type='schema:Book' AND holder.revision=1 AND holder.security_revision='0'
      AND holder.has_global_properties AND NOT holder.has_members AND holder.redirect IS NULL
      AND holder.native_revision AND holder.fact_revision=1
      AND row_number() OVER (PARTITION BY request.ordinal ORDER BY holder.slot_id,holder.log_seq)=1
    THEN (
      WITH compact_facts AS MATERIALIZED (
        SELECT slot_id, log_seq, kind, property, statement_id, relation, operation, recorded_transaction_id, body
        FROM semantic.fact
        WHERE route=request.route AND subject_id=request.subject_id
        ORDER BY slot_id,log_seq LIMIT 9
      ), compact_links AS MATERIALIZED (
        SELECT property FROM semantic.outbound_link
        WHERE route=request.route AND subject_id=request.subject_id AND present
          AND context_id='${GLOBAL_SUBJECT_CONTEXT}'::uuid
        ORDER BY property,filter_value,order_key,target_subject_id,statement_id LIMIT 9
      )
      SELECT jsonb_build_object(
        'slots', (SELECT jsonb_agg(jsonb_build_object('slot',f.slot_id,'property',f.property,
          'candidate',CASE WHEN f.kind='statement' AND NOT f.relation THEN jsonb_build_object(
            'candidate_id',f.statement_id,'statement',f.body,'rank',f.body->>'rank','relation',false,
            'release',birth.release,'revision',birth.revision,'view_order',f.log_seq) END))
          FROM compact_facts f),
        'links', (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.property COLLATE "C",l.order_key COLLATE "C",
            l.target COLLATE "C" NULLS FIRST,l.statement COLLATE "C"), '[]'::jsonb) FROM (
          ${links}
        ) l))
      FROM semantic.revision birth
      WHERE (birth.route,birth.subject_id,birth.revision)=(request.route,request.subject_id,1)
        AND birth.kind='create' AND (birth.source IS NULL OR birth.source='null'::jsonb)
        AND (SELECT count(*) FROM compact_facts) BETWEEN 1 AND 8
        AND (SELECT count(*) FROM compact_links)<=8
        AND NOT EXISTS (SELECT FROM compact_facts f WHERE f.log_seq<>1 OR f.operation<>'assert'
          OR f.recorded_transaction_id<>birth.recorded_transaction_id
          OR (f.kind='statement' AND octet_length(f.body::text)>8192))
        AND NOT EXISTS (${withheld})
    ) END AS compact`;
  const scope = `CROSS JOIN LATERAL (${read}) holder
  ORDER BY request.ordinal,holder.slot_id,holder.log_seq`;
  const input = 'jsonb_to_recordset($1::jsonb) AS request(ordinal integer, route integer, subject_id uuid)';
  const sql = `${select} FROM ${input} ${scope}`;

  // The ordinary public eligibility probe observed a visible Book at security
  // revision zero. Prove that state and Link coverage again before entering
  // the holder. Keep wide or edited objects on the general transaction path.
  // Use the actual roster at execution. Folding a one-member input into
  // the coverage predicate makes each new singleton look cheaper to plan
  // separately, even when it follows exactly the preceding holder path.
  const protectedInput =
    'jsonb_to_recordset(roster.members) AS request(ordinal integer, route integer, subject_id uuid, partition_no integer, link_consumer text)';
  const singleSql = `WITH roster AS MATERIALIZED (SELECT $1::jsonb AS members), original AS MATERIALIZED (
    SELECT request.*,to_jsonb(i) AS identity,
      CASE WHEN NOT i."anchorLinksCovered" THEN (
        ${inlineProjectionSuffixSql('request.partition_no', 'i.epoch', 'i.position::bigint', 'request.link_consumer')}
      ) END AS suffix,
      (${capturePublicStampSql('request.route', 'request.subject_id')}) AS stamp
    FROM roster CROSS JOIN LATERAL ${protectedInput} CROSS JOIN LATERAL (${bind(identity.sql, identity.params, {
      ...subject,
      partition_no: 'request.partition_no',
      link_consumer: 'request.link_consumer',
      observe_global_heads: 'true',
    })}) i
    WHERE i.visibility='visible' AND i."securityRevision"='0' AND i.revision=1
      AND i.redirect IS NULL AND (i."anchorLinksCovered" OR jsonb_array_length(roster.members)=1)
      AND NOT EXISTS (SELECT 1 FROM semantic.fact f
        WHERE (f.route,f.subject_id)=(request.route,request.subject_id) OFFSET 8)
  ), packet AS MATERIALIZED (
    ${select} FROM original request ${scope}
  ), finished AS MATERIALIZED (
    SELECT count(*) AS size,clock_timestamp()::text AS checked_at FROM packet
  )
  SELECT packet.*,original.identity,original.stamp,finished.checked_at,
    CASE WHEN finished.size=1 THEN original.suffix END AS suffix FROM packet
    JOIN original USING (ordinal) CROSS JOIN finished
  WHERE finished.size>0 ORDER BY packet.ordinal,packet.slot_id,packet.log_seq`;

  type Packet = {
    slots: { slot: string; property: string | null; candidate: Candidate | null }[];
    links: R[];
  };
  const observations = new WeakMap<SubjectReadRow[], { client: PoolClient; packet: Packet }>();
  async function load(client: PoolClient, keys: readonly { ordinal: number; subject_id: string }[]) {
    const terms = new Map<number, SubjectReadRow[]>();
    if (keys.length === 0) return terms;
    if (keys.length > 4) throw new RangeError('Too many Detail holders');
    const viewer = await statementAudience(client);
    const { rows } = await client.query<SubjectReadRow & { ordinal: number; compact: Packet | null }>({
      name: 'semantic_detail_primary_holders_v2',
      text: sql,
      values: [
        JSON.stringify(keys.map(({ ordinal, subject_id }) => ({ ordinal, subject_id, route: routeOf(subject_id) }))),
        viewer.viewer_moderator,
        viewer.viewer_account,
      ],
    });
    for (const { ordinal, compact, ...row } of rows) {
      const member = terms.get(ordinal) ?? [];
      member.push(row);
      terms.set(ordinal, member);
      if (compact) observations.set(member, { client, packet: compact });
    }
    return terms;
  }

  type Observed = { identity: SubjectDetailIdentity; checkedAt: string; terms: SubjectReadRow[] };
  async function observe(client: PoolClient, members: readonly { subject: string; linkConsumer: string }[]) {
    if (readsPrivateStatements() || currentSemanticRecordSourceSet(client)) return;
    if (!members.length || members.length > 4) throw new RangeError('Invalid Detail roster');
    const keys = members.map(({ subject, linkConsumer }, ordinal) => {
      const route = routeOf(subject);
      if (route === null) return;
      return { ordinal, subject_id: subject, route, partition_no: partitionOf(route), link_consumer: linkConsumer };
    });
    if (keys.some((key) => key === undefined)) return;
    const viewer = await statementAudience(client);
    const { rows } = await client.query<
      SubjectReadRow & {
        ordinal: number;
        compact: Packet | null;
        identity: SubjectDetailIdentity;
        stamp: PublicStamp | null;
        checked_at: string;
        suffix: InlineProjectionSuffix | null;
      }
    >({
      name: 'semantic_detail_observed_holders_v2',
      text: singleSql,
      values: [JSON.stringify(keys), viewer.viewer_moderator, viewer.viewer_account],
    });
    const packets = new Map<number, Observed>();
    for (const { ordinal, compact, identity, stamp, checked_at, suffix, ...row } of rows) {
      if (
        row.id !== members[ordinal]?.subject ||
        row.type !== 'schema:Book' ||
        row.has_members ||
        row.security_revision !== '0' ||
        row.revision !== 1
      )
        return;
      // The same complete local Link interval can admit a single-label
      // original even before the worker advances. Never persist this proof.
      if (!identity.anchorLinksCovered) {
        if (
          !inlineProjectionUnaffected(
            suffix,
            identity.partitionNo,
            identity.epoch,
            BigInt(identity.position),
            (envelopes) => detailLinksUnaffected(row.id, envelopes),
          )
        )
          return;
      }
      let observed = packets.get(ordinal);
      if (!observed) {
        if (row.has_global_properties && !compact) return;
        observed = { identity: { ...identity, anchorLinksCovered: true }, checkedAt: checked_at, terms: [] };
        packets.set(ordinal, observed);
        if (compact) observations.set(observed.terms, { client, packet: compact });
        if (
          identity.globalReleaseDigest === row.release &&
          identity.globalReleaseHead != null &&
          identity.globalExtensionDigest == null &&
          identity.globalExtensionHead == null
        )
          rememberNativeBook(observed.terms, stamp, identity.globalReleaseHead, compact?.slots.length ?? 1);
      }
      observed.terms.push(row);
    }
    return packets;
  }
  async function single(client: PoolClient, subject: string, linkConsumer: string) {
    return (await observe(client, [{ subject, linkConsumer }]))?.get(0);
  }

  function properties(
    client: PoolClient,
    rows: SubjectReadRow[],
    id: string,
    scalars: readonly string[],
    relations: readonly string[],
  ) {
    const held = observations.get(rows);
    if (
      !held ||
      held.client !== client ||
      rows[0]?.id !== id ||
      readsPrivateStatements() ||
      currentSemanticRecordSourceSet(client) ||
      relations.length * 13 > 500
    )
      return;
    const { slots, links } = held.packet;
    if (links.some((link) => !relations.includes(link.property))) return;
    const bySlot = new Map(slots.map((s) => [s.slot, s]));
    if (slots.length !== bySlot.size) return;
    // With one assertion per slot the normal compact fold yields that sole
    // candidate. Every term and relation slot is present for collision checks.
    const views: Awaited<ReturnType<GlobalPropertySlotReader>> = new Map();
    for (const property of scalars) {
      const entry = bySlot.get(detailSlotId(id, property));
      if (!entry) views.set(property, { facts: [] });
      else if (entry.property === property && entry.candidate)
        views.set(property, { facts: [candidateFact(property, entry.candidate)] });
      else return;
    }
    return { views, previews: expose(client, id, links) };
  }
  return { sql, load, properties, singleSql, single, observe };
}
