import type { PoolClient } from 'pg';
import { bookIndexRatingAbsenceSql } from '../rating/public-rating-source.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { BOOK_INDEX_COHORT_WIDTH } from '../search/contract/indexing.ts';
import { routeZeroReleasePointer, verifiedBaseRelease } from './definition-release-read.ts';
import type { WorkHeader } from './credit-search-cut.ts';
import type { SelectedStatement } from './search-relations.ts';
import { currentTerms } from './search-source-terms.ts';
import subjects from './search-source-subjects.sql';

type Opening = WorkHeader & {
  visibility: 'visible';
  epoch: number;
  position: string;
  head: number;
  terms: Parameters<typeof currentTerms>[0];
  selected: Omit<SelectedStatement, 'eligible'>[];
};

// Read the entire short original, not a prefix of disclosed statements.
// Counts compare both live projections with the assertions of the creating
// revision. Every mismatch, expansion or extra slot declines the short read.
function statement() {
  const header = subjects.sql.trim().replace(/;$/, '');
  const pointer = routeZeroReleasePointer().trim().replace(/;$/, '');
  return `WITH holders AS MATERIALIZED (${header}), runtime AS MATERIALIZED (${pointer})
    SELECT h.*,p.epoch,p.position::text AS position,runtime.head,body.terms,body.selected
    FROM holders h JOIN runtime ON runtime.digest=h."currentRelease"
    CROSS JOIN LATERAL (SELECT epoch,position FROM core.partition
      WHERE partition_no=h.route/16 AND write_state='active' LIMIT 1) p
    CROSS JOIN LATERAL (SELECT recorded_transaction_id,kind,source FROM semantic.revision
      WHERE (route,subject_id,revision)=(h.route,h.id::uuid,1) LIMIT 1) r
    CROSS JOIN LATERAL (
      WITH facts AS MATERIALIZED (
        SELECT f.slot_id,f.kind,f.log_seq,f.language,f.operation,f.body,f.property,
               f.relation,f.statement_id,f.release,f.recorded_transaction_id
        FROM semantic.fact f WHERE (f.route,f.subject_id)=(h.route,h.id::uuid)
        ORDER BY f.slot_id,f.log_seq LIMIT 9
      ), terms AS MATERIALIZED (
        SELECT f.slot_id,f.kind,f.language,f.operation,f.body
        FROM semantic.read_current_subject_terms(h.route,h.id::uuid) f
        WHERE (f.route,f.subject_id)=(h.route,h.id::uuid) AND f.kind<>'statement' LIMIT 9
      ), current_keys AS MATERIALIZED (
        SELECT s.* FROM semantic.search_selected s
        WHERE (s.route,s.subject_id)=(h.route,h.id::uuid) AND s.active
        ORDER BY s.property,s.slot_id,s.candidate_id LIMIT 9
      )
      SELECT (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.slot_id) FROM terms t) AS terms,
        coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.property,s.slot_id,s.candidate_id)
                  FROM current_keys s),'[]'::jsonb) AS selected
      WHERE (SELECT count(*) FROM facts) BETWEEN 1 AND 8
        AND NOT EXISTS (SELECT FROM facts f WHERE f.log_seq<>1 OR f.operation<>'assert'
          OR f.recorded_transaction_id<>r.recorded_transaction_id OR octet_length(f.body::text)>8192)
        AND (SELECT count(*) FROM terms)>0
        AND (SELECT count(*) FROM terms)=(SELECT count(*) FROM facts WHERE kind<>'statement')
        AND (SELECT count(*) FROM current_keys)=(SELECT count(*) FROM facts WHERE kind='statement')
        AND NOT EXISTS (
          SELECT FROM current_keys s WHERE NOT s.compact OR s.revision<>1 OR s.log_seq<>1 OR s.ordinal<>1
            OR s.release<>runtime.digest OR nullif(s.source,'null'::jsonb) IS NOT NULL
            OR NOT EXISTS (SELECT FROM facts f WHERE f.kind='statement' AND f.body->>'rank'=s.rank
                AND (f.slot_id,f.statement_id,f.property,f.relation,f.body,f.release)=
                    (s.slot_id,s.candidate_id,s.property,s.relation,s.body,s.release))
            OR NOT EXISTS (SELECT FROM semantic.selected_candidate_provenance(
                s.route,s.subject_id,s.candidate_id,s.slot_id) q WHERE q.revision=1 AND q.source IS NULL)
            OR (SELECT 1 FROM semantic.hidden_candidate x
                WHERE (x.route,x.subject_id,x.candidate_id)=(s.route,s.subject_id,s.candidate_id) LIMIT 1) IS NOT NULL
            OR (SELECT 1 FROM semantic.record_lifecycle x
                WHERE (x.route,x.subject_id,x.candidate_id)=(s.route,s.subject_id,s.candidate_id)
                  AND x.state IN ('deleted','purging','purged') LIMIT 1) IS NOT NULL
            OR (SELECT 1 FROM semantic.statement_disclosure x
                WHERE (x.route,x.subject_id,x.candidate_id)=(s.route,s.subject_id,s.candidate_id)
                  AND x.disclosed IS NOT TRUE LIMIT 1) IS NOT NULL
            OR (SELECT 1 FROM semantic.retraction x
                WHERE (x.route,x.subject_id,x.candidate_id)=(s.route,s.subject_id,s.candidate_id) LIMIT 1) IS NOT NULL
        )
    ) body
    WHERE h.type='schema:Book' AND h.visibility='visible' AND h.redirect IS NULL
      AND h."securityRevision"='0' AND h.current_revision=1 AND h.selection_ready
      AND r.kind='create' AND nullif(r.source,'null'::jsonb) IS NULL
      AND EXISTS (SELECT FROM semantic.definition_release WHERE (route,digest)=(0,runtime.digest))
      AND ${bookIndexRatingAbsenceSql('h.route', 'h.id::uuid')}`;
}

let text: string | undefined;
export async function readBookIndexOpening(client: PoolClient, ids: readonly string[]) {
  if (!ids.length || ids.length > BOOK_INDEX_COHORT_WIDTH) return;
  const routes = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('An index cohort requires a routed Book id');
    return route;
  });
  if (new Set(routes.map(partitionOf)).size !== ids.length)
    throw new TypeError('An index cohort requires distinct homes');
  const operands = subjects['~standard'].query.encode({ partition_no: null, routes, subject_ids: [...ids] });
  if (operands.length !== 3) throw new TypeError('Unexpected Book header operands');
  const { rows } = await client.query<Opening>({
    name: 'semantic_initial_book_opening_v1',
    text: (text ??= statement()),
    values: [...operands],
  });
  if (!rows.length || rows.length > ids.length) return;
  const { currentRelease: digest, head } = rows[0]!;
  if (!digest || !Number.isSafeInteger(head)) return;
  const release = verifiedBaseRelease(digest);
  if (!release) return;
  const seen = new Set<string>();
  for (const row of rows) {
    if (
      row.currentRelease !== digest ||
      row.head !== head ||
      !ids.includes(row.id) ||
      routeOf(row.id) !== row.route ||
      seen.has(row.id)
    )
      return;
    seen.add(row.id);
  }
  return { rows, runtime: { digest, head, release } };
}
