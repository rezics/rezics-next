import type { ChapterQuery, ExactChapterReading } from '@rezics/composition/chapter-discovery';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { InvalidHostedStructureError, type HostedDependencies } from './hosted-chapters-model.ts';
import { resolveHostedOccurrenceMetadata } from './hosted-chapters-reads.ts';
import { readHostedReadingSubjectAssociation } from './hosted-reading-association.ts';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './reads.ts';

type Publication = Extract<ChapterQuery['scope'], { kind: 'hosted' }>;
type Reader = HostedDependencies & ReadContext & { subject: string; record: (component: SessionComponent) => void };

/** The exact public reader link is the only identity bridge. No title, ordinal,
 * latest-revision fallback or URL fetch participates in this operation. */
export function chapterSelection(href: string, publication: Publication): ExactChapterReading | undefined {
  if (href.length > 1024) return;
  const path = /^\/([A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*)\/books\/([^/]+)\/read\?(.+)$/.exec(href);
  if (!path || path[2] !== publication.catalogueId) return;
  const query = new URLSearchParams(path[3]);
  const occurrence = query.get('occurrence');
  const post = query.get('bodyPost');
  const document = query.get('bodyDocument');
  const revision = query.get('bodyRevision');
  const digest = query.get('bodySha256');
  const language = query.get('bodyLanguage');
  if (
    !occurrence ||
    !revision ||
    !digest ||
    !!post === !!document ||
    routeOf(occurrence) === null ||
    routeOf(revision) === null ||
    routeOf((post ?? document)!) === null ||
    document === publication.catalogueId ||
    !/^[a-f0-9]{64}$/.test(digest) ||
    (language !== null && canonicalLanguageKey(language) !== language)
  )
    return;
  const canonical = new URLSearchParams({
    view: 'chapter',
    release: publication.revisionId,
    occurrence,
    ...(post ? { bodyPost: post } : { bodyDocument: document! }),
    bodyRevision: revision,
    bodySha256: digest,
    ...(language ? { bodyLanguage: language } : {}),
  });
  if (canonical.toString() !== path[3]) return;
  return {
    occurrenceId: occurrence,
    ...(post ? { targetPostId: post } : { targetDocumentId: document! }),
    targetRevisionId: revision,
    targetSha256: digest,
    ...(language ? { language } : {}),
  };
}

export async function prepareChapterPublication(reader: Reader, scope: Publication, exact?: ExactChapterReading) {
  const current = await readHostedReadingSubjectAssociation(
    reader,
    reader.actor,
    reader.subject,
    scope.catalogueId,
    reader.deadline,
  );
  if (!current) return null;
  // Discovery lists the current publication. A reader can already be on an
  // older release. Admit that exact selection under today's disclosure rules.
  if (exact) {
    if (!(await publishedChapter(reader, scope, exact))) return null;
  } else if (current.publicationId !== scope.revisionId || current.sourceRevisionId !== scope.sourceRevisionId)
    return null;
  return { verify: current.verify };
}

export async function publishedChapter(reader: Reader, scope: Publication, selection: ExactChapterReading) {
  const { occurrenceId, ...body } = selection;
  try {
    const { value, anchors } = await resolveHostedOccurrenceMetadata(
      reader,
      scope.catalogueId,
      occurrenceId,
      { kind: 'publication', revisionId: scope.revisionId, ...body },
      reader,
    );
    const item = value.occurrence;
    if (
      value.catalogueId !== scope.catalogueId ||
      value.kind !== 'publication' ||
      value.revisionId !== scope.revisionId ||
      value.sourceRevisionId !== scope.sourceRevisionId ||
      item.availability !== 'available' ||
      item.kind !== 'chapter' ||
      item.occurrenceId !== occurrenceId ||
      (item.selectedLanguage ?? null) !== (body.language ?? null)
    )
      return;
    const { target } = item;
    if (
      target.revisionId !== body.targetRevisionId ||
      target.sha256 !== body.targetSha256 ||
      ('postId' in target
        ? !('targetPostId' in body) || target.postId !== body.targetPostId
        : !('targetDocumentId' in body) || target.documentId !== body.targetDocumentId)
    )
      return;
    for (const a of anchors)
      reader.record({ partition: a.partition.partitionNo, epoch: a.epoch, position: a.position });
    return { title: item.title, language: body.language };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return;
    throw error;
  }
}
