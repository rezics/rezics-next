import { publicActivationSql, publicStoreLineageSql, publicSubjectPointSql } from './book-detail-proof.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';

/** This bounded shape can depend only on each holder and the one direct keyword.
 * The home revision includes term heads, statements, hidden facts, disclosure,
 * retractions, adoptions, revisions and identity. Search-selected rows and the
 * anchored Global link range are separate inputs, including negative evidence.
 * All keys must remain visible self identities with one original. No missing
 * target can gain a value through a different Subject's first installation.
 * Rank membership is checked independently, including new matching Books.
 * A new property family must pay for its complete dependency set first. */
export function publicBookInputs(ids: readonly string[], positions: readonly string[], keyword: string) {
  if (positions.length !== ids.length) return;
  const keys = [...ids, keyword].map((id, i) => ({ id, route: routeOf(id), position: positions[i] }));
  if (
    ids.length < 2 ||
    ids.length > 32 ||
    keys.some(({ route }) => route === null) ||
    new Set(keys.map(({ id }) => id)).size !== keys.length
  )
    return;
  return {
    values: [JSON.stringify(keys), keyword],
    text: `WITH required AS MATERIALIZED (
      SELECT k.*,k.id=$2::uuid AS tag
      FROM jsonb_to_recordset($1::jsonb) AS k(route integer,id uuid,position bigint)
    ), activation AS MATERIALIZED (${publicActivationSql}),
    inputs AS MATERIALIZED (
      -- A List has no Detail session anchor. Compare the current link range,
      -- title revision and the List owner's latest editorial write. Unrelated
      -- maintenance can advance this home between two page disclosures.
      SELECT k.id,k.tag,to_jsonb(point)-'position'-'covered' AS point,selection.witness,identity_guard,latest
      FROM required k CROSS JOIN LATERAL (${publicSubjectPointSql('k.route', 'k.id', 'verified-singleton')}) point
      CROSS JOIN LATERAL (
        SELECT g.generation,g.closure_incarnation,o.closure_state,n.transaction_id,
               m.epoch,m.source_revision,d.revision AS source_dirty,d.captured_revision
        FROM semantic.identity_epoch_mapping m
        LEFT JOIN semantic.identity_epoch_dirty d ON (d.route,d.original)=(m.route,m.original)
        JOIN semantic.identity_epoch_group g ON (g.partition_no,g.terminal)=(m.control_partition,m.control_group)
        JOIN semantic.identity_epoch_original o ON (o.partition_no,o.generation,o.original)=(g.partition_no,g.generation,k.id)
        LEFT JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(o.partition_no,o.closure_registration_transaction)
          AND n.xmin::text=o.closure_registration_xid
        WHERE (m.route,m.original,m.terminal,m.control_partition,m.control_group)=(k.route,k.id,k.id,k.route/16,k.id)
          AND g.ready AND g.observed_count=1 AND g.closure_state='open' AND g.pending_job IS NULL
          AND g.pending_epoch IS NULL AND g.published_epoch=m.epoch AND g.owner_epoch=point.epoch
          AND m.epoch>0 AND m.owner_epoch=point.epoch AND o.present AND o.terminal=k.id
          AND coalesce(d.revision,0)<=coalesce(d.captured_revision,0)
          AND (m.closure_state='legacy' OR (
            m.closure_state='active' AND m.closure_immediate=k.id AND m.source_revision=coalesce(d.revision,0)
            AND o.closure_state='installed' AND g.generation=m.closure_generation
            AND g.closure_incarnation=m.closure_incarnation AND o.closure_incarnation=m.closure_incarnation
            AND o.closure_enrollment=m.closure_enrollment AND o.closure_install_transaction=m.closure_install_transaction
            AND o.closure_export_transaction=m.closure_export_transaction AND n.transaction_id=m.closure_registration_transaction
            AND o.closure_source_epoch=m.owner_epoch AND o.closure_source_revision=m.source_revision))
          AND (o.closure_registration_transaction IS NULL OR n.transaction_id IS NOT NULL)
        LIMIT 1
      ) identity_guard
      CROSS JOIN LATERAL (
        SELECT r.revision,b.epoch,b.position FROM (
          SELECT revision,recorded_transaction_id FROM semantic.revision
          WHERE route=k.route AND subject_id=k.id ORDER BY revision DESC LIMIT 1
        ) r JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(k.route/16,r.recorded_transaction_id)
        LIMIT 1
      ) latest
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_array(f,b.principal_kind,b.principal_id,a.state,a.authn_fenced,a.minimum_authn_epoch)
                         ORDER BY f.property,f.slot_id,f.candidate_id) AS witness
        FROM (
          SELECT * FROM semantic.search_selected
          WHERE (route,subject_id)=(k.route,k.id) AND active AND NOT k.tag
          ORDER BY property,slot_id,candidate_id LIMIT 3
        ) f
        LEFT JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(f.route,f.subject_id,f.revision)
        LEFT JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(f.route/16,r.recorded_transaction_id)
        LEFT JOIN LATERAL (
          SELECT state,authn_fenced,minimum_authn_epoch FROM access.account
          WHERE route=get_byte(uuid_send(b.principal_id),10)*256+get_byte(uuid_send(b.principal_id),11)
            AND account_id=b.principal_id AND b.principal_kind='account'
            AND EXISTS (SELECT FROM core.partition WHERE partition_no=route/16 AND write_state='active' AND moved_to IS NULL)
          LIMIT 1
        ) a ON true
        HAVING count(*)=2
          AND bool_and((r.revision IS NOT NULL AND NOT coalesce(r.source ? 'field_group',false)
            AND b.principal_kind IS NOT NULL AND (b.principal_kind<>'account' OR (a.state IS NOT NULL AND a.state<>'deleted'))
            AND NOT EXISTS (SELECT FROM semantic.statement_disclosure d
              WHERE (d.route,d.subject_id,d.candidate_id)=(f.route,f.subject_id,f.candidate_id)
                AND (d.account_id IS NOT NULL OR NOT d.disclosed))) IS TRUE)
          AND count(*) FILTER (WHERE f.property='schema:wordCount' AND NOT f.relation)=1
          AND count(*) FILTER (WHERE f.property='schema:keywords' AND f.relation
            AND f.body#>>'{value,content}'=$2::uuid::text)=1
      ) selection ON true
      WHERE point.links IS NOT NULL AND point.release=(SELECT digest FROM activation)
        AND NOT EXISTS (SELECT FROM semantic.acceptance_current v
            WHERE (v.route,v.subject_id,v.context_id)=(k.route,k.id,'${GLOBAL_SUBJECT_CONTEXT}'::uuid) AND verdict='reject')
        AND (k.tag OR (
          point.type='schema:Book' AND selection.witness IS NOT NULL
          AND latest.epoch=point.epoch AND latest.position<=k.position AND latest.position<=point.position::bigint
          AND EXISTS (
            SELECT FROM core.consumer_checkpoint c
            WHERE (c.partition_no,c.consumer,c.epoch)=(k.route/16,'semantic_links',latest.epoch)
              AND c.position>=latest.position
          )
          AND NOT EXISTS (
            SELECT FROM (
              SELECT relation,target_subject_id,property FROM semantic.outbound_link
              WHERE (route,subject_id)=(k.route,k.id) AND present AND context_id='${GLOBAL_SUBJECT_CONTEXT}'::uuid
              ORDER BY property,filter_value,order_key,target_subject_id,statement_id LIMIT 9
            ) l WHERE property NOT IN ('schema:keywords','schema:wordCount')
                 OR (relation AND (target_subject_id<>$2::uuid OR property<>'schema:keywords'))
          )
          AND NOT EXISTS (
            SELECT FROM (
              SELECT kind,property,operation FROM semantic.fact
              WHERE route=k.route AND subject_id=k.id
              ORDER BY slot_id,log_seq LIMIT 65
            ) facts WHERE kind='statement' AND (property NOT IN ('schema:keywords','schema:wordCount') OR operation<>'assert')
          )
          AND NOT EXISTS (
            SELECT FROM semantic.fact WHERE route=k.route AND subject_id=k.id ORDER BY slot_id,log_seq OFFSET 64 LIMIT 1
          )
        ))
    )
    SELECT encode(sha256(convert_to(jsonb_build_array(
      lineage.value, global.epoch,global.revision,(SELECT to_jsonb(activation) FROM activation),
      (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM inputs i)
    )::text,'UTF8')),'hex') AS digest
    FROM (SELECT (${publicStoreLineageSql}) AS value) lineage
    CROSS JOIN (SELECT epoch,revision FROM core.partition LEFT JOIN semantic.title_input_home_revision USING (partition_no)
      WHERE partition_no=0 AND write_state='active' AND moved_to IS NULL) global
    WHERE lineage.value IS NOT NULL AND (SELECT count(*) FROM inputs)=jsonb_array_length($1::jsonb)`,
  };
}
