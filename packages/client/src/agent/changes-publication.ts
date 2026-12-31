import { canonicalLanguageKey } from '@rezics/definitions/language';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { invalidCheckpoint, invalidPage, previous, quiet, review, type ChangeScope } from './changes-checkpoint.ts';
import { checkSource, hostedChapterSource, hostedSource, sameSource } from './hosted-chapters.ts';
import { AgentError, closed, result } from './runtime.ts';
import { chapterFor, hostedId, sameRoute } from './studio-contract.ts';

type Publication = Extract<ChangeScope, { kind: 'publication' }>;
type Chapter = NonNullable<Publication['chapter']>;
type Source = Static<typeof hostedSource>;
const position = t.Object({ publicationRevisionId: hostedId, source: t.Optional(hostedSource) }, closed);
export type PublicationHead = Static<typeof position>;

// Copy the nested selector in a stable order before binding it to the private checkpoint.
export function publicationScope({ kind, catalogueId, chapter }: Publication): Publication {
  if (!chapter) return { kind, catalogueId };
  const { occurrenceId, bodyLanguage } = chapter;
  if (
    !sameRoute(catalogueId, occurrenceId) ||
    (bodyLanguage !== undefined && canonicalLanguageKey(bodyLanguage) !== bodyLanguage)
  )
    throw new AgentError('Choose an occurrence in this Book and a canonical body language.', {
      code: 'invalid_arguments',
      next: 'inspect_schema',
    });
  return { kind, catalogueId, chapter: { occurrenceId, ...(bodyLanguage && { bodyLanguage }) } };
}

function unavailable(): never {
  throw new AgentError('Check access to the published Book and the exact selection. Keep the last accepted position.', {
    code: 'publication_unavailable',
    next: 'check_access',
  });
}

function moved(): never {
  throw new AgentError('The current published head changed during this check. Retry from the same position.', {
    code: 'publication_changed',
    next: 'retry_same_request',
    retryable: true,
  });
}

function compareChapter(earlier: Source, current: Source) {
  const sameTarget =
    'targetDocumentId' in earlier
      ? 'targetDocumentId' in current && earlier.targetDocumentId === current.targetDocumentId
      : 'targetPostId' in current && earlier.targetPostId === current.targetPostId;
  const sameBytes = earlier.targetSha256 === current.targetSha256;
  const sameRevision = earlier.targetRevisionId === current.targetRevisionId;
  if (sameTarget && sameRevision && !sameBytes) invalidPage();
  if (earlier.bodyLanguage !== current.bodyLanguage) return 'language_changed';
  if (!sameTarget) return 'source_changed';
  if (!sameRevision) return sameBytes ? 'revision_changed' : 'body_changed';
  return 'same_target';
}

/** The published pointer can change while an immutable historical release remains readable. */
export async function publicationChanges(client: KernelClient, scope: Publication, saved: unknown) {
  const { catalogueId, chapter } = scope;
  const prior = previous(position, saved);
  if (prior) {
    const { publicationRevisionId, source } = prior;
    if (!sameRoute(catalogueId, publicationRevisionId) || Boolean(chapter) !== Boolean(source)) invalidCheckpoint();
    if (
      chapter &&
      source &&
      (!checkSource(source) ||
        source.catalogueId !== catalogueId ||
        source.publicationRevisionId !== publicationRevisionId ||
        source.occurrenceId !== chapter.occurrenceId ||
        (chapter.bodyLanguage !== undefined && source.bodyLanguage !== chapter.bodyLanguage))
    )
      invalidCheckpoint();
  }

  const book = client.hostedCatalogues({ id: catalogueId });
  const kind = 'publication' as const;

  async function describe(exact?: string) {
    const response = await book.get({ query: { kind, includeTitle: '1', ...(exact && { revisionId: exact }) } });
    if (!exact && response.status === 412) moved();
    const data = result(response);
    const { revisionId, sourceRevisionId, title } = data;
    const opening = response.response.headers.get('rezics-manuscript-opening');
    if (
      data.kind !== kind ||
      data.catalogueId !== catalogueId ||
      !sourceRevisionId ||
      !sameRoute(catalogueId, revisionId, sourceRevisionId) ||
      revisionId === sourceRevisionId ||
      (opening !== null && !sameRoute(catalogueId, opening)) ||
      (exact && revisionId !== exact)
    )
      invalidPage();
    // Kernel withholds the title on replies and non-public openings, including authorized private Posts.
    if (typeof title !== 'string' || !title.trim() || title.length > 512) unavailable();
    return { revisionId, sourceRevisionId, opening };
  }

  async function point(selection: Chapter, revisionId: string, structure?: string, pin?: Source) {
    const { occurrenceId, bodyLanguage } = selection;
    const target =
      pin &&
      ('targetDocumentId' in pin
        ? {
            targetDocumentId: pin.targetDocumentId,
            targetRevisionId: pin.targetRevisionId,
            targetSha256: pin.targetSha256,
          }
        : { targetPostId: pin.targetPostId, targetRevisionId: pin.targetRevisionId, targetSha256: pin.targetSha256 });
    const page = result(
      await book.occurrences({ occurrenceId }).metadata.get({
        query: { kind, revisionId, ...(bodyLanguage && { language: bodyLanguage }), ...target },
      }),
    );
    const { occurrence, sourceRevisionId } = page;
    if (
      page.kind !== kind ||
      page.catalogueId !== catalogueId ||
      page.revisionId !== revisionId ||
      !sourceRevisionId ||
      !sameRoute(catalogueId, sourceRevisionId) ||
      sourceRevisionId === revisionId ||
      (structure && structure !== sourceRevisionId) ||
      occurrence.occurrenceId !== occurrenceId
    )
      invalidPage();
    if (occurrence.availability !== 'available' || occurrence.kind !== 'chapter') unavailable();
    const language = occurrence.selectedLanguage ?? null;
    if (
      !chapterFor(catalogueId, occurrence.target) ||
      (page.selectedLanguage !== undefined && page.selectedLanguage !== language)
    )
      invalidPage();
    // An unpinned language query is a native preference. Never adopt a fallback into this selection.
    if (bodyLanguage !== undefined && language !== bodyLanguage) unavailable();
    const source = hostedChapterSource(
      { catalogueId, publicationRevisionId: revisionId },
      occurrenceId,
      occurrence.target,
      language,
    );
    if (pin && !sameSource(pin, source)) invalidPage();
    return source;
  }

  const head = await describe();
  const publicationRevisionId = head.revisionId;
  const old = prior?.publicationRevisionId === publicationRevisionId ? undefined : prior;
  // Reauthorize both sides before reporting either. A pin alone grants no access to a withdrawn chapter.
  const earlier = old && chapter ? await point(chapter, old.publicationRevisionId, undefined, old.source) : undefined;
  if (old && !chapter) await describe(old.publicationRevisionId);
  const source = chapter
    ? await point(chapter, publicationRevisionId, head.sourceRevisionId, old ? undefined : prior?.source)
    : undefined;
  if ((chapter || old) && !Value.Equal(head, await describe())) moved();

  const publicationHead: PublicationHead = { publicationRevisionId, ...(source && { source }) };
  if (!old) return { ...quiet(publicationHead, !prior, 'head'), publicationHead };
  const item = {
    kind: 'publication' as const,
    operation: 'release_changed' as const,
    priorPublicationRevisionId: old.publicationRevisionId,
    publicationRevisionId,
    ...(earlier && source && { chapter: { change: compareChapter(earlier, source), earlier, current: source } }),
  };
  return { ...review(publicationHead, 'head_changed', [item]), publicationHead };
}
