import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';

export type ReleaseKey = Readonly<{
  occurrenceId: string;
  language: string;
  chapterRole?: import('./hosted-chapters-model.ts').HostedChapterRole;
}>;
type Selection =
  | Readonly<{ publicationId: string }>
  | Readonly<{ stageId: string; candidate?: { generationId: string; sequence: bigint } }>;

/** The empty language key denotes the canonical selection, never a guessed language.
 * Prepared sets use their stage ID. Point releases keep the activated set's identity. */
export async function recordHostedChapterReleases(
  client: AccessClient,
  catalogueId: string,
  selection: Selection,
  keys: readonly ReleaseKey[],
): Promise<void> {
  if (!keys.length) return;
  const candidate = 'stageId' in selection ? selection.candidate : undefined;
  await client.query(
    `WITH selected AS (
       SELECT coalesce(candidate.stage_id,revision.generation_id) AS set_id,
              revision.revision_id,publication.created_at
       FROM content.hosted_version_revision revision
       JOIN content.hosted_structure_revision publication USING (route,catalogue_id,revision_id)
       LEFT JOIN content.hosted_version_release_candidate candidate USING (route,catalogue_id,generation_id)
       WHERE revision.route=$1 AND revision.catalogue_id=$2 AND revision.revision_id=$3
         AND revision.revision_kind='publication'
       UNION ALL
       SELECT $4::uuid,NULL::uuid,NULL::timestamptz WHERE $4::uuid IS NOT NULL
     )
     INSERT INTO content.hosted_chapter_release
       (route,catalogue_id,set_id,occurrence_id,language,first_publication_id,released_at,
        candidate_generation_id,candidate_sequence,namespace_id)
     SELECT $1,$2,selected.set_id,entry.occurrence_id,entry.language,
            coalesce(prior.publication_id,selected.revision_id),coalesce(prior.released_at,selected.created_at),
            $6::uuid,$7::bigint,CASE WHEN entry.language<>'' THEN $4::uuid END
     FROM selected CROSS JOIN jsonb_to_recordset($5::jsonb) AS entry(occurrence_id uuid,language text)
     LEFT JOIN LATERAL (
       SELECT coalesce(previous.first_publication_id,activated.publication_id) AS publication_id,
              coalesce(previous.released_at,origin.created_at) AS released_at
       FROM content.hosted_chapter_release previous
       LEFT JOIN content.hosted_publication_activation activated
         ON activated.route=previous.route AND activated.catalogue_id=previous.catalogue_id
         AND activated.stage_id=previous.set_id AND activated.state='activated'
       LEFT JOIN content.hosted_structure_revision origin
         ON origin.route=activated.route AND origin.catalogue_id=activated.catalogue_id
         AND origin.revision_id=activated.publication_id
       WHERE previous.route=$1 AND previous.catalogue_id=$2 AND previous.occurrence_id=entry.occurrence_id
         AND previous.language=entry.language
         AND (previous.released_at IS NOT NULL OR origin.created_at IS NOT NULL)
       ORDER BY previous.released_at LIMIT 1
     ) prior ON true
     ON CONFLICT (route,catalogue_id,set_id,language,occurrence_id) DO NOTHING`,
    [
      routeOf(catalogueId),
      catalogueId,
      'publicationId' in selection ? selection.publicationId : null,
      'stageId' in selection ? selection.stageId : null,
      JSON.stringify(keys.map(({ occurrenceId, language }) => ({ occurrence_id: occurrenceId, language }))),
      candidate?.generationId ?? null,
      candidate?.sequence.toString() ?? null,
    ],
  );
  const main = keys.filter((entry) => entry.chapterRole === 'main');
  if (!main.length) return;

  // A pointer CAS serializes direct publications and rejects a stale prepared set.
  // One first main witness survives withdrawal, including across point corrections.
  await client.query(
    `WITH selected AS (
       SELECT coalesce(candidate.stage_id,revision.generation_id) AS set_id
       FROM content.hosted_version_revision revision
       LEFT JOIN content.hosted_version_release_candidate candidate USING (route,catalogue_id,generation_id)
       WHERE revision.route=$1 AND revision.catalogue_id=$2 AND revision.revision_id=$3
         AND revision.revision_kind='publication'
       UNION ALL SELECT $4::uuid WHERE $4::uuid IS NOT NULL
     )
     INSERT INTO content.hosted_serial_start(route,catalogue_id,language,set_id,occurrence_id,publication_id)
     SELECT DISTINCT ON (entry.language) $1::integer,$2::uuid,entry.language,selected.set_id,entry.occurrence_id,$3::uuid
     FROM selected CROSS JOIN jsonb_to_recordset($5::jsonb) AS entry(occurrence_id uuid,language text)
     WHERE NOT EXISTS (
       SELECT 1 FROM content.hosted_serial_start prior
       LEFT JOIN content.hosted_publication_activation activated
         ON activated.route=prior.route AND activated.catalogue_id=prior.catalogue_id
         AND activated.stage_id=prior.set_id AND activated.state='activated'
       WHERE prior.route=$1 AND prior.catalogue_id=$2 AND prior.language=entry.language
         AND (prior.publication_id IS NOT NULL OR activated.publication_id IS NOT NULL)
     )
     ORDER BY entry.language,entry.occurrence_id
     ON CONFLICT (route,catalogue_id,language,set_id) DO NOTHING`,
    [
      routeOf(catalogueId),
      catalogueId,
      'publicationId' in selection ? selection.publicationId : null,
      'stageId' in selection ? selection.stageId : null,
      JSON.stringify(main.map(({ occurrenceId, language }) => ({ occurrence_id: occurrenceId, language }))),
    ],
  );
}

export async function hostedSerialStart(client: AccessClient, catalogueId: string, language: string | null) {
  const result = await client.query<{ occurrenceId: string; revisionId: string; startedAt: string }>(
    `SELECT evidence.occurrence_id AS "occurrenceId",origin.revision_id AS "revisionId",
            to_char(origin.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "startedAt"
     FROM content.hosted_serial_start evidence
     LEFT JOIN content.hosted_publication_activation activated
       ON activated.route=evidence.route AND activated.catalogue_id=evidence.catalogue_id
       AND activated.stage_id=evidence.set_id AND activated.state='activated'
     JOIN content.hosted_structure_revision origin
       ON origin.route=evidence.route AND origin.catalogue_id=evidence.catalogue_id
       AND origin.revision_id=coalesce(evidence.publication_id,activated.publication_id)
     WHERE evidence.route=$1 AND evidence.catalogue_id=$2 AND evidence.language=$3
       AND origin.kind='publication' LIMIT 2`,
    [routeOf(catalogueId), catalogueId, language ?? ''],
  );
  return result.rows.length === 1 ? result.rows[0]! : null;
}

export type ChapterReleasePosition = Readonly<{ releasedAt: string; occurrenceId: string; workId: string }>;

/** Seek both indexes independently. New prepared occurrences all share the
 * activation timestamp. Neither branch walks a withdrawn generation. */
export async function hostedChapterReleasePage(
  client: AccessClient,
  stream: Readonly<{ catalogueId: string; revisionId: string; language: string | null; workId: string }>,
  before: ChapterReleasePosition | null,
  limit: number,
) {
  return (
    await client.query<{ occurrenceId: string; releasedAt: string }>(
      `WITH current_set AS MATERIALIZED (
       SELECT coalesce(candidate.stage_id,revision.generation_id) AS set_id,origin.created_at
       FROM content.hosted_version_revision revision
       JOIN content.hosted_catalogue catalogue USING (route,catalogue_id)
       LEFT JOIN content.hosted_version_release_candidate candidate USING (route,catalogue_id,generation_id)
       LEFT JOIN content.hosted_publication_activation activated
         ON activated.route=candidate.route AND activated.catalogue_id=candidate.catalogue_id
         AND activated.stage_id=candidate.stage_id AND activated.state='activated'
       LEFT JOIN content.hosted_structure_revision origin
         ON origin.route=activated.route AND origin.catalogue_id=activated.catalogue_id
         AND origin.revision_id=activated.publication_id
       WHERE revision.route=$1 AND revision.catalogue_id=$2 AND revision.revision_id=$3
         AND catalogue.publication_id=revision.revision_id AND revision.revision_kind='publication'
     )
     SELECT page.occurrence_id AS "occurrenceId",
       to_char(page.released_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "releasedAt"
     FROM current_set s CROSS JOIN LATERAL (
       (SELECT occurrence_id,released_at FROM content.hosted_chapter_release
        WHERE route=$1 AND catalogue_id=$2 AND set_id=s.set_id AND language=$4
          AND released_at IS NOT NULL
          AND (released_at,occurrence_id,$5::uuid)<($6::timestamptz,$7::uuid,$8::uuid)
        ORDER BY released_at DESC,occurrence_id DESC LIMIT $9)
       UNION ALL
       (SELECT occurrence_id,s.created_at FROM content.hosted_chapter_release
        WHERE route=$1 AND catalogue_id=$2 AND set_id=s.set_id AND language=$4
          AND released_at IS NULL AND s.created_at IS NOT NULL
          AND s.created_at<=$6::timestamptz
          AND occurrence_id <= CASE WHEN s.created_at=$6::timestamptz THEN $7::uuid
                                  ELSE 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid END
          AND (s.created_at,occurrence_id,$5::uuid)<($6::timestamptz,$7::uuid,$8::uuid)
        ORDER BY occurrence_id DESC LIMIT $9)
     ) page
     ORDER BY page.released_at DESC,page.occurrence_id DESC LIMIT $9`,
      [
        routeOf(stream.catalogueId),
        stream.catalogueId,
        stream.revisionId,
        stream.language ?? '',
        stream.workId,
        before?.releasedAt ?? 'infinity',
        before?.occurrenceId ?? null,
        before?.workId ?? null,
        limit,
      ],
    )
  ).rows;
}
