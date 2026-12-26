import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import type { CommandAttempt } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { prepareManuscriptPublic } from './manuscript-authority.ts';
import { prepareManuscriptOpening, prepareManuscriptTarget } from './manuscript-disclosure.ts';
import { ContentNotFoundError } from './reads.ts';
import type { ReportDependencies, ReportReadContext } from './reports.ts';

export type ReportManuscriptSelection = Readonly<{
  catalogueId: string;
  sha256: string;
  publicationId?: string;
  occurrenceId?: string;
  language?: string;
}>;

/** A chapter needs exact frozen membership even for the author. No report path
 * requests working text or stores a title, body or author's identity. */
export async function prepareManuscriptReport(
  deps: ReportDependencies,
  documentId: string,
  revisionId: string | null,
  selection: ReportManuscriptSelection | undefined,
  context: ReportReadContext,
  attempt?: CommandAttempt,
) {
  const route = routeOf(documentId);
  if (route === null || !selection || !revisionId || routeOf(revisionId) !== route) return null;
  const { catalogueId, sha256, publicationId, occurrenceId, language } = selection;
  if (routeOf(catalogueId) !== route || !/^[a-f0-9]{64}$/.test(sha256)) return null;
  if (
    language !== undefined &&
    (typeof language !== 'string' || !language.length || language.length > MAX_LANGUAGE_KEY_LENGTH)
  )
    return null;
  const opening = documentId === catalogueId;
  // The release, occurrence and language bindings are immutable. Retain the
  // mutable source versions from that very same membership observation.
  const versions = async (client: AccessClient) => {
    const result = await client.query<{ fingerprint: string }>(
      `SELECT jsonb_build_array(b.security_revision,d.security_revision)::text AS fingerprint
       FROM content.manuscript d JOIN content.manuscript b USING (route,catalogue_id,author_account_id)
       JOIN content.manuscript_revision r ON (r.route,r.catalogue_id,r.document_id)=(d.route,d.catalogue_id,d.document_id)
       WHERE d.route=$1 AND d.catalogue_id=$2 AND d.document_id=$3 AND b.document_id=$2
         AND b.visibility='published' AND d.visibility<>'taken_down'
         AND b.availability='available' AND NOT b.author_erased
         AND d.availability='available' AND NOT d.author_erased
         AND r.revision_id=$4 AND r.availability='available' AND r.body_sha256=decode($5,'hex')
         AND (d.document_id<>b.document_id OR b.published_revision_id=r.revision_id)
         AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction x
           WHERE x.route=$1 AND x.lifted_at IS NULL
             AND x.revision_id IN (b.published_revision_id,r.revision_id,CASE WHEN d.document_id<>b.document_id THEN d.head_revision_id END))`,
      [route, catalogueId, documentId, revisionId, sha256],
    );
    return result.rows[0]?.fingerprint;
  };
  let fingerprint: string | undefined;
  const observe = async (client: AccessClient) => {
    fingerprint = await versions(client);
  };
  try {
    if (opening) {
      if (publicationId !== undefined || occurrenceId !== undefined || language !== undefined) return null;
      const retained = await prepareManuscriptOpening(deps, catalogueId, context);
      if (retained.value.revisionId !== revisionId || retained.value.sha256 !== sha256) return null;
      await retained.current(observe);
    } else {
      if (!publicationId || !occurrenceId || routeOf(publicationId) !== route || routeOf(occurrenceId) !== route)
        return null;
      const retained = await prepareManuscriptTarget(
        deps,
        { catalogueId, documentId, revisionId, sha256 },
        context,
        false,
        {
          membership: { catalogueId, publicationId, occurrenceId, sourceRevisionId: revisionId },
          language: language ?? null,
        },
      );
      if (!(await retained?.final(observe))) return null;
    }
    if (!fingerprint) return null;
    const allowed = await prepareManuscriptPublic(deps, catalogueId, context, attempt);
    return {
      fingerprint,
      async verify(client: AccessClient) {
        try {
          return (await allowed(client)) && (await versions(client)) === fingerprint;
        } catch (error) {
          if (error instanceof ContentNotFoundError) return false;
          throw error;
        }
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}
