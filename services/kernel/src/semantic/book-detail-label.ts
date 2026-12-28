import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import type { Release } from '@rezics/definitions';
import type { AnonymousSubjectRead, AnonymousSubjectReadObservation } from '../access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from './anonymous-subject-observation.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { chooseLabel } from './language.ts';
import { withBookDetailObservation } from './read.ts';
import { statementSlotId } from './item.ts';
import { summaryLanguageProofKeys } from './summary-language-proof.ts';
import type { SubjectSummary } from './subject-reading-application.ts';

/** Exact subset of the native Summary selection. Any image head, edition
 * link, description or unresolved original language requires the full projection. */
export function bookDetailLabelSql(route: string, subject: string, image: string, original: string, languages: string) {
  return `WITH bounded AS MATERIALIZED (
    SELECT slot_id,kind FROM semantic.fact WHERE (route,subject_id)=(${route},${subject}) LIMIT 9
  ), labels AS MATERIALIZED (
    SELECT coalesce(jsonb_object_agg(language,body),'{}'::jsonb) AS body,count(*) AS size
    FROM semantic.current_label_fact
    WHERE (route,subject_id)=(${route},${subject}) AND (SELECT count(*) FROM bounded)<=8
  )
  SELECT labels.body FROM labels
  WHERE (SELECT count(*) FROM bounded)<=8
    AND NOT EXISTS (SELECT FROM bounded WHERE slot_id=${image} OR kind='description')
    AND (labels.size<=1 OR labels.body ?| ${languages}::text[]
      OR NOT EXISTS (SELECT FROM bounded WHERE slot_id=${original}))
    AND NOT EXISTS (
      SELECT FROM semantic.outbound_link
      WHERE (route,subject_id)=(${route},${subject}) AND present
        AND context_id='${GLOBAL_SUBJECT_CONTEXT}'::uuid AND property='rezics:representativeEdition'
    )`;
}

export function bookDetailLabelKeys(id: string, languages: readonly string[]) {
  return [
    statementSlotId(id, 'schema:image'),
    statementSlotId(id, 'schema:inLanguage'),
    summaryLanguageProofKeys(languages),
  ];
}

function currentLabelSql() {
  return memoizedValue(
    currentLabelSql,
    () => `WITH selected AS MATERIALIZED (
  SELECT subject.subject_id::text AS id,subject.type,(
    ${bookDetailLabelSql('$1::integer', '$2::uuid', '$3::uuid', '$4::uuid', '$5')}
  ) AS labels
  FROM semantic.subject subject JOIN core.partition p ON p.partition_no=subject.route/16
  WHERE (subject.route,subject.subject_id)=($1::integer,$2::uuid)
    AND subject.visibility='visible' AND subject.type='schema:Book' AND p.write_state='active'
)
SELECT selected.*, ${anonymousSubjectObservationSql('ARRAY[selected.id]', '$6')} AS "accessObservation"
FROM selected WHERE labels IS NOT NULL`,
  );
}

type Label = {
  id: string;
  type: string;
  labels: Record<string, string>;
  accessObservation: AnonymousSubjectReadObservation;
};

/** A Book awaiting publication still has a current independently authorized Summary. */
export function readBookDetailLabel(
  pool: Pool,
  deadline: number,
  route: number,
  id: string,
  languages: readonly string[],
  release: Release,
  permission: AnonymousSubjectRead,
): Promise<SubjectSummary | undefined> {
  return withBookDetailObservation(
    pool,
    (client) =>
      permission.read(
        client,
        async (bounded, databaseDeadline) => {
          const {
            rows: [row],
          } = await bounded.query<Label>({
            name: 'semantic_book_detail_live_label_v1',
            text: currentLabelSql(),
            values: [route, id, ...bookDetailLabelKeys(id, languages), databaseDeadline],
          });
          return { row, ...(row && { observation: row.accessObservation }) };
        },
        async (row, decide) => {
          if (row?.id !== id || !decide?.([id], new Set([id]))?.get(id)) return;
          const type = row.type;
          const types = [...new Set([type, ...(release.types[type]?.bases ?? [])])];
          const label = chooseLabel(row.labels, languages);
          return { id, type, types, label, creativeWork: types.includes('schema:CreativeWork'), cover: null };
        },
      ),
    deadline,
  );
}
