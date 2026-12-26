import type { ChapterQuery } from '@rezics/composition/chapter-discovery';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { InvalidHostedStructureError, type HostedDependencies } from './hosted-chapters-model.ts';
import { resolveHostedOccurrenceMetadata } from './hosted-chapters-reads.ts';
import { hasHostedReadingSubjectAssociation, hostedSubjectCandidate } from './hosted-reading-association.ts';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './reads.ts';

type Publication = Extract<ChapterQuery['scope'], { kind: 'hosted' }>;
type Reader = HostedDependencies & ReadContext & { subject: string; record: (component: SessionComponent) => void };

/** The exact public reader link is the only identity bridge. No title, ordinal,
 * latest-revision fallback or URL fetch participates in this operation. */
export function chapterSelection(href: string, publication: Publication) {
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
  return { occurrence, post, document, revision, digest, language };
}

export async function publicationAvailable(reader: Reader, scope: Publication) {
  const current = await hostedSubjectCandidate(reader, reader.subject, scope.catalogueId, reader);
  return (
    current?.publication_id === scope.revisionId &&
    current.source_revision_id === scope.sourceRevisionId &&
    hasHostedReadingSubjectAssociation(reader, reader.actor, reader.subject, scope.catalogueId, reader.deadline)
  );
}

export async function publishedChapter(reader: Reader, scope: Publication, href: string) {
  const selection = chapterSelection(href, scope);
  if (!selection) return;
  const { occurrence, post, document, revision, digest, language } = selection;
  try {
    const { value, anchors } = await resolveHostedOccurrenceMetadata(
      reader,
      scope.catalogueId,
      occurrence,
      {
        kind: 'publication',
        revisionId: scope.revisionId,
        ...(post ? { targetPostId: post } : { targetDocumentId: document! }),
        targetRevisionId: revision,
        targetSha256: digest,
        ...(language ? { language } : {}),
      },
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
      item.occurrenceId !== occurrence ||
      (item.selectedLanguage ?? null) !== language
    )
      return;
    const { target } = item;
    if (
      target.revisionId !== revision ||
      target.sha256 !== digest ||
      ('postId' in target ? target.postId !== post : target.documentId !== document)
    )
      return;
    for (const a of anchors)
      reader.record({ partition: a.partition.partitionNo, epoch: a.epoch, position: a.position });
    return { title: item.title, language, href };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return;
    throw error;
  }
}
