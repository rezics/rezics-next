import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import {
  SEARCH_INDEX_PROVENANCE_BYTES,
  SEARCH_INDEX_SMALL_WINDOW,
  SEARCH_INDEX_STATEMENT_KEYS,
} from './contract/identity-values.ts';

// The complete active window includes one lookahead key. Overflow must yield before assembly.
const countSql = (limit: number) => `SELECT count(*)::integer AS count
 FROM (SELECT 1 FROM semantic.search_selected
  WHERE (route,subject_id)=($1,$2) AND active LIMIT ${limit + 1}) selected`;
export const readCanonicalStatementCountSql = countSql(SEARCH_INDEX_SMALL_WINDOW);
export const readWideCanonicalStatementCountSql = countSql(SEARCH_INDEX_STATEMENT_KEYS);

export const readCanonicalStatementPresenceSql = `SELECT 1 FROM semantic.search_selected
 WHERE (route,subject_id)=($1,$2) AND active LIMIT 1`;

// Compact statements and relation facets have different ordinary disclosure predicates.
export const readCanonicalStatementsSql = `WITH raw AS MATERIALIZED (
 SELECT route,subject_id,slot_id,candidate_id,property,rank,ordinal,body,release,revision,relation,compact,source
 FROM semantic.search_selected WHERE (route,subject_id)=($1,$2) AND active
 ORDER BY property,slot_id,candidate_id LIMIT ($3::integer+1)
), selected AS MATERIALIZED (
 SELECT raw.*,row_number() OVER (ORDER BY property,slot_id,candidate_id) AS ordinal_in_window FROM raw
), admitted AS MATERIALIZED (
 SELECT * FROM selected WHERE ordinal_in_window<=$3
), evidence AS MATERIALIZED (
 SELECT s.*,
   (h IS NOT NULL OR l IS NOT NULL OR (d.disclosed IS NOT NULL AND (NOT d.disclosed OR r IS NOT NULL))) AS concealed,
   (s.property=ANY($4::text[]) AND h IS NULL AND r IS NULL AND (d.disclosed IS NULL OR d.disclosed)
     AND (s.compact OR a.verdict='accept' OR (c.origin='compact' AND a.verdict IS NULL))) IS TRUE AS eligible
 FROM admitted s
 LEFT JOIN LATERAL (SELECT 1 FROM semantic.hidden_candidate h
  WHERE (h.route,h.subject_id,h.candidate_id)=(s.route,s.subject_id,s.candidate_id) LIMIT 1) h ON true
 LEFT JOIN LATERAL (SELECT 1 FROM semantic.record_lifecycle l
  WHERE (l.route,l.subject_id,l.candidate_id)=(s.route,s.subject_id,s.candidate_id)
  AND l.state IN ('deleted','purging','purged') LIMIT 1) l ON true
 LEFT JOIN LATERAL (SELECT disclosed FROM semantic.statement_disclosure d
  WHERE (d.route,d.subject_id,d.candidate_id)=(s.route,s.subject_id,s.candidate_id) LIMIT 1) d ON true
 LEFT JOIN LATERAL (SELECT 1 FROM semantic.retraction r
  WHERE (r.route,r.subject_id,r.candidate_id)=(s.route,s.subject_id,s.candidate_id) LIMIT 1) r ON true
 LEFT JOIN LATERAL (SELECT origin FROM semantic.candidate c WHERE s.property=ANY($4::text[])
  AND (c.route,c.subject_id,c.slot_id,c.candidate_id)=(s.route,s.subject_id,s.slot_id,s.candidate_id) LIMIT 1) c ON true
 LEFT JOIN LATERAL (SELECT verdict FROM semantic.acceptance_current a WHERE s.property=ANY($4::text[])
  AND (a.route,a.subject_id,a.context_id,a.candidate_id)=(s.route,s.subject_id,'${GLOBAL_CONTEXT}'::uuid,s.candidate_id)
  LIMIT 1) a ON true
)
SELECT route,subject_id::text,slot_id::text,candidate_id::text,property,rank,ordinal,release,revision,relation,compact,ordinal_in_window,
 concealed,eligible,
 CASE WHEN ((NOT relation AND NOT concealed) OR eligible) AND octet_length(body::text)<=$5::integer
  THEN body END AS body,
 CASE WHEN eligible AND octet_length(source::text)<=${SEARCH_INDEX_PROVENANCE_BYTES} THEN source END AS source,
 (eligible AND COALESCE(octet_length(source::text),0)>${SEARCH_INDEX_PROVENANCE_BYTES}) AS oversized_source
FROM evidence
UNION ALL
SELECT route,subject_id::text,slot_id::text,candidate_id::text,property,rank,ordinal,release,revision,relation,compact,ordinal_in_window,
 true,false,NULL::jsonb,NULL::jsonb,false
FROM selected WHERE ordinal_in_window>$3
ORDER BY ordinal_in_window`;
