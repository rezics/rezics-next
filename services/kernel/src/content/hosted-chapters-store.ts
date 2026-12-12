import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { validateHostedTarget } from './hosted-target.ts';
import {
  HOSTED_PAGE_LIMIT,
  InvalidHostedStructureError,
  type OrderedHostedPlacement,
} from './hosted-chapters-model.ts';

export type HostedCatalogueRow = {
  route: number;
  catalogue_id: string;
  thread_id: string | null;
  head_revision_id: string;
  publication_id: string | null;
};
export type HostedOwnedCatalogueRow = HostedCatalogueRow & { created_at: string };

// Ownership and the immutable ordering key belong to the native opening.
// Keep the timestamp as timestamptz through the merge and preserve microseconds.
const OWNED_POST = `
  SELECT c.route,c.catalogue_id,c.thread_id,c.head_revision_id,c.publication_id,p.created_at
  FROM content.hosted_catalogue c
  JOIN content.post p ON p.route=c.route AND p.thread_id=c.thread_id AND p.post_id=c.catalogue_id
  WHERE c.route=$1 AND p.author_account_id=$2
    AND p.availability='available' AND NOT p.author_erased
    AND p.visibility IN ('draft','published','protected')`;
const OWNED_MANUSCRIPT = `
  SELECT c.route,c.catalogue_id,c.thread_id,c.head_revision_id,c.publication_id,m.created_at
  FROM content.hosted_catalogue c
  JOIN content.manuscript m ON m.route=c.route AND m.catalogue_id=c.catalogue_id AND m.document_id=c.manuscript_id
  WHERE c.route=$1 AND m.author_account_id=$2 AND m.document_id=m.catalogue_id
    AND m.availability='available' AND NOT m.author_erased AND m.visibility IN ('draft','published')`;
const OWNED_FIELDS = `route,catalogue_id,thread_id,head_revision_id,publication_id,
  to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at`;

// Each branch seeks ties and older keys separately. A foreign cursor is a
// position in the common order, never a request to open another partition.
const OWNED_PAGE = `SELECT ${OWNED_FIELDS} FROM (
  (${OWNED_POST} AND p.hosted_locator_pending IS NOT NULL
    AND p.created_at=$3 AND p.post_id>$4 ORDER BY p.post_id LIMIT $5)
  UNION ALL
  (${OWNED_POST} AND p.hosted_locator_pending IS NOT NULL
    AND p.created_at<$3 ORDER BY p.created_at DESC,p.post_id LIMIT $5)
  UNION ALL
  (${OWNED_MANUSCRIPT} AND m.created_at=$3 AND m.catalogue_id>$4 ORDER BY m.catalogue_id LIMIT $5)
  UNION ALL
  (${OWNED_MANUSCRIPT} AND m.created_at<$3 ORDER BY m.created_at DESC,m.catalogue_id LIMIT $5)
) page ORDER BY page.created_at DESC,page.catalogue_id LIMIT $5`;

export async function hostedOwnedCataloguePage(
  client: AccessClient,
  route: number,
  accountId: string,
  after: Readonly<{ createdAt: string; itemId: string }> | null,
  limit: number,
) {
  if (routeOf(accountId) !== route || !Number.isInteger(limit) || limit < 1 || limit > HOSTED_PAGE_LIMIT + 1)
    throw new InvalidHostedStructureError();
  return (
    await client.query<HostedOwnedCatalogueRow>(OWNED_PAGE, [
      route,
      accountId,
      after?.createdAt ?? 'infinity',
      after?.itemId ?? '00000000-0000-0000-0000-000000000000',
      limit,
    ])
  ).rows;
}

export async function hostedOwnedCatalogue(client: AccessClient, route: number, accountId: string, id: string) {
  if (routeOf(id) !== route) throw new InvalidHostedStructureError();
  const result = await client.query<HostedOwnedCatalogueRow>(
    `SELECT ${OWNED_FIELDS} FROM (
       ${OWNED_POST} AND c.catalogue_id=$3
       UNION ALL
       ${OWNED_MANUSCRIPT} AND c.catalogue_id=$3
     ) owned`,
    [route, accountId, id],
  );
  return result.rows[0] ?? null;
}
export type HostedRevisionRow = {
  revision_id: string;
  kind: 'structure' | 'publication';
  source_revision_id: string | null;
};
export async function hostedCatalogue(client: AccessClient, id: string, lock = false) {
  return (
    (
      await client.query<HostedCatalogueRow>(
        `SELECT route,catalogue_id,thread_id,head_revision_id,publication_id
     FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2${lock ? ' FOR UPDATE' : ''}`,
        [routeOf(id), id],
      )
    ).rows[0] ?? null
  );
}
export async function hostedRevision(client: AccessClient, id: string, revisionId: string) {
  return (
    (
      await client.query<HostedRevisionRow>(
        `SELECT revision_id,kind,source_revision_id FROM content.hosted_structure_revision
     WHERE route=$1 AND catalogue_id=$2 AND revision_id=$3`,
        [routeOf(id), id, revisionId],
      )
    ).rows[0] ?? null
  );
}
/** Permanent occurrence identity is independent of its selected outline, title and exact body revision. */
export async function ensureHostedOccurrenceIdentities(
  client: AccessClient,
  id: string,
  placements: readonly OrderedHostedPlacement[],
): Promise<void> {
  if (!placements.length) return;
  const route = routeOf(id);
  const input = JSON.stringify(
    placements.map(({ occurrenceId, kind, target }) => {
      if (target) validateHostedTarget(target, id);
      return {
        occurrence_id: occurrenceId,
        kind,
        thread_id: target && 'threadId' in target ? target.threadId : null,
        post_id: target && 'postId' in target ? target.postId : null,
        document_id: target && 'documentId' in target ? target.documentId : null,
      };
    }),
  );
  await client.query(
    `INSERT INTO content.hosted_occurrence(route,catalogue_id,occurrence_id,kind,thread_id,post_id,document_id)
     SELECT $1,$2,x.occurrence_id,x.kind,x.thread_id,x.post_id,x.document_id
     FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id uuid,kind text,thread_id uuid,post_id uuid,document_id uuid)
     ON CONFLICT (route,catalogue_id,occurrence_id) DO NOTHING`,
    [route, id, input],
  );
  const conflict = await client.query(
    `SELECT 1 FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id uuid,kind text,thread_id uuid,post_id uuid,document_id uuid)
     JOIN content.hosted_occurrence o ON o.route=$1 AND o.catalogue_id=$2 AND o.occurrence_id=x.occurrence_id
     WHERE ROW(o.kind,o.thread_id,o.post_id,o.document_id)
       IS DISTINCT FROM ROW(x.kind,x.thread_id,x.post_id,x.document_id) LIMIT 1`,
    [route, id, input],
  );
  if (conflict.rows.length) throw new InvalidHostedStructureError('Occurrence identity cannot be reused');
}
