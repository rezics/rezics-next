import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';

/** Exact addresses only. Bind the complete present Global range, including
 * absence, without reading incoming links, link history or other Subjects. */
export function publicLinkInputSql(route: string, id: string) {
  return `SELECT CASE WHEN count(*) <= 8 THEN encode(sha256(convert_to(
    coalesce(jsonb_agg(to_jsonb(p) ORDER BY property COLLATE "C",filter_value,order_key COLLATE "C",target_subject_id,statement_id),
      '[]'::jsonb)::text,'UTF8')), 'hex') END
  FROM (SELECT property, filter_value, order_key, target_subject_id, statement_id, slot_id,
      relation, suppressed, value, external, source_revision, source_security_revision, target_revision, target_type
    FROM semantic.outbound_link
    WHERE route=${route} AND subject_id=${id} AND present AND context_id='${GLOBAL_SUBJECT_CONTEXT}'::uuid
    ORDER BY property,filter_value,order_key,target_subject_id,statement_id LIMIT 9) p`;
}

/** Caller supplies trusted SQL operands, a bounded roster, the current
 * activation, restore lineage and a fresh Access decision for every ID.
 * Require covered for any use of the Subject's anchored Link projection. */
export function publicSubjectPointSql(route: string, id: string, scope: 'home' | 'verified-singleton' = 'home') {
  // This exception requires the caller to reprove an existing self mapping
  // and its one-member group, including the associated positive targets.
  const revision = scope === 'verified-singleton' ? 'coalesce(title.prior_revision,title.revision)' : 'title.revision';
  return `SELECT s.subject_id::text AS id, s.type, s.current_release AS release, home.epoch,
    home.position::text AS position, ${revision}::text AS revision,
    EXISTS (SELECT FROM core.consumer_checkpoint c
      WHERE c.partition_no=home.partition_no AND c.consumer='semantic_links'
        AND c.epoch=home.epoch AND c.position>=home.position) AS covered,
    (${publicLinkInputSql(route, id)}) AS links
  FROM core.partition home
  JOIN semantic.title_input_home_revision title USING (partition_no)
  CROSS JOIN LATERAL (
    SELECT subject_id,type,current_release FROM semantic.subject
    WHERE route=${route} AND subject_id BETWEEN ${id} AND ${id}
      AND visibility='visible' AND security_revision=0
    ORDER BY subject_id LIMIT 1
  ) s
  WHERE home.partition_no=(${route})/16 AND home.write_state='active' AND home.moved_to IS NULL
    AND NOT EXISTS (SELECT FROM semantic.merge_member m WHERE (m.route,m.subject_id)=(${route},${id}))
    AND NOT EXISTS (SELECT FROM semantic.redirect r WHERE (r.route,r.subject_id)=(${route},${id}))
    AND NOT EXISTS (SELECT FROM semantic.account_agent_subject a WHERE (a.route,a.subject_id)=(${route},${id}))
  LIMIT 1`;
}

export const publicStoreLineageSql = `SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
  FROM dbos.workflow_writer_fence_domain WHERE singleton`;
export const publicActivationSql = `SELECT digest,head FROM semantic.definition_activation
  WHERE route=0 AND NOT EXISTS (
    SELECT FROM semantic.context_extension_head(0,'${GLOBAL_SUBJECT_CONTEXT}'::uuid))
  ORDER BY head DESC LIMIT 1`;
