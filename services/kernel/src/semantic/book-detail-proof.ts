import type { inlineProjectionSuffixSql } from '../events/log.ts';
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
export function publicSubjectPointSql(
  route: string,
  id: string,
  scope: 'home' | { verifiedSingletonKeyword: string } = 'home',
) {
  // This exception requires the caller to reprove an existing self mapping
  // and its one-member group, including the associated positive targets.
  const revision = scope === 'home' ? 'title.revision' : 'coalesce(title.prior_revision,title.revision)';
  // Search checks the Book's links on the same rows that supply the digest.
  // The keyword itself needs its full digest without the Book predicate.
  const eligible =
    scope === 'home'
      ? ''
      : `
    HAVING ${id}=${scope.verifiedSingletonKeyword} OR count(*) FILTER (
      WHERE property NOT IN ('schema:keywords','schema:wordCount')
         OR (relation AND (target_subject_id<>${scope.verifiedSingletonKeyword} OR property<>'schema:keywords'))
    )=0`;
  return `SELECT s.subject_id::text AS id, s.type, s.current_release AS release, home.epoch,
    home.position::text AS position, ${revision}::text AS revision,
    EXISTS (SELECT FROM core.consumer_checkpoint c
      WHERE c.partition_no=home.partition_no AND c.consumer='semantic_links'
        AND c.epoch=home.epoch AND c.position>=home.position) AS covered,
    (${publicLinkInputSql(route, id)}${eligible}) AS links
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

/** The title revision covers assertions and adoptions. Detail additionally
 * exposes rejected alternatives, including on an otherwise empty property. */
export function noRejectedAlternativeSql(route: string, id: string) {
  return `NOT EXISTS (SELECT FROM semantic.acceptance_current rejected
    WHERE (rejected.route,rejected.subject_id,rejected.context_id)=
      (${route},${id},'${GLOBAL_SUBJECT_CONTEXT}'::uuid) AND rejected.verdict='reject')`;
}

// Keep the array lengths inside the statement. Exposing a one- or two-ID
// call to the planner can keep the connection replanning every visit and
// selecting a full scan of other Subjects' rejected alternatives.
export function publicBookObservationSql(suffix?: typeof inlineProjectionSuffixSql) {
  const includeSuffix = suffix !== undefined;
  const selection = includeSuffix ? 'points' : 'observed';
  const extra = includeSuffix
    ? `), observed AS MATERIALIZED (
  SELECT p.*, CASE WHEN p.id=(SELECT id FROM points WHERE type='schema:Book' AND NOT covered LIMIT 1)
    THEN (${suffix('p.home', 'p.epoch', 'p.position::bigint', "'semantic_links'")})
  END AS suffix FROM points p
`
    : '';
  return `WITH roster AS MATERIALIZED (
  SELECT $1::integer[] AS routes,$2::uuid[] AS ids
), ${selection} AS MATERIALIZED (
  SELECT point.*,${includeSuffix ? 'requested.route/16 AS home,' : ''}active.digest,active.head,(${publicStoreLineageSql}) AS lineage
  FROM roster CROSS JOIN LATERAL unnest(roster.routes,roster.ids) AS requested(route,id)
  CROSS JOIN LATERAL (${publicSubjectPointSql('requested.route', 'requested.id')}) point
  CROSS JOIN (${publicActivationSql}) active
  WHERE ${noRejectedAlternativeSql('requested.route', 'requested.id')}
${extra}), finished AS MATERIALIZED (
  SELECT count(*) AS n,transaction_timestamp()::text AS at,clock_timestamp()::text AS "checkedAt"
  FROM observed
)
SELECT observed.*,finished.at,finished."checkedAt" FROM observed CROSS JOIN finished WHERE finished.n>0`;
}

export const currentPublicBookSql = publicBookObservationSql();
