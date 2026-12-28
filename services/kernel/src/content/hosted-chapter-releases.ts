import { createHash } from 'node:crypto';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { boundedReadWindow } from '../database/bounded-read-window.ts';
import { routeOf } from '../route/route.ts';
import type { AccessClient } from '../request/access.ts';
import type { CursorBinding } from '../tokens/cursor.ts';
import { readHostedReleaseCursor, writeHostedReleaseCursor } from './hosted-release-cursor.ts';
import { hostedViewerKey } from './hosted-catalogue-subject-cursor.ts';
import {
  listHostedCataloguesForSubject,
  hostedSubjectPageLimit,
  type HostedSubjectCatalogueRow,
} from './hosted-catalogue-subject.ts';
import {
  hostedChapterReleasePage,
  hostedSerialStart,
  type ChapterReleasePosition,
} from './hosted-chapter-release-store.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedDependencies,
  type HostedChapterRole,
} from './hosted-chapters-model.ts';
import { readHostedOccurrenceSelection, selectHostedCatalogue } from './hosted-chapters-reads.ts';
import { selectHostedChapterBody } from './hosted-chapter-languages.ts';
import { closeHostedPostConsents, discloseHostedBookTargetMetadata } from './hosted-book-revision-disclosure.ts';
import { validateHostedTarget } from './hosted-target.ts';
import { prepareManuscriptTarget } from './manuscript-disclosure.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import { hasHostedReadingSubjectAssociation } from './hosted-reading-association.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';

/** Server-owned, already admitted Work and optional exact Edition.
 * null language selects the canonical body and never implies a locale. */
export type HostedChapterStream = Readonly<{
  workId: string;
  editionId: string | null;
  language: string | null;
  catalogueId?: string;
}>;
export type HostedChapterReleaseQuery = Readonly<{
  source: string;
  works: readonly HostedChapterStream[];
  order: 'latestChapters' | 'updated';
  limit?: number;
  cursor?: string;
}>;
export type HostedChapterRelease = Readonly<{
  workId: string;
  editionId: string | null;
  catalogueId: string;
  releaseRevisionId: string;
  occurrenceId: string;
  title: string;
  chapterRole?: HostedChapterRole;
  language: string | null;
  targetRevisionId: string;
  targetSha256: string;
  releasedAt: string;
}> &
  (Readonly<{ targetPostId: string }> | Readonly<{ targetDocumentId: string }>);
export type HostedChapterReleasePage = Readonly<{
  items: readonly HostedChapterRelease[];
  nextCursor: string | null;
}>;

function declarations(works: readonly HostedChapterStream[]) {
  if (works.length > HOSTED_PAGE_LIMIT) throw new InvalidHostedStructureError();
  const unique = new Map<string, HostedChapterStream | null>();
  for (const { workId, editionId, language, catalogueId } of works) {
    if (
      routeOf(workId) === null ||
      (editionId !== null && (routeOf(editionId) === null || editionId === workId)) ||
      (language !== null && canonicalLanguageKey(language) !== language) ||
      (catalogueId !== undefined && routeOf(catalogueId) === null)
    )
      throw new InvalidHostedStructureError();
    const previous = unique.get(workId);
    if (previous === undefined)
      unique.set(workId, { workId, editionId, language, ...(catalogueId === undefined ? {} : { catalogueId }) });
    else if (
      previous &&
      (previous.editionId !== editionId || previous.language !== language || previous.catalogueId !== catalogueId)
    )
      unique.set(workId, null);
  }
  return [...unique.values()].filter((entry) => entry !== null);
}

async function selectStream(deps: HostedDependencies, work: HostedChapterStream, context: ReadContext) {
  const subject = work.editionId ?? work.workId;
  let catalogueId = work.catalogueId;
  if (catalogueId === undefined) {
    const { value } = await listHostedCataloguesForSubject(deps, subject, { limit: 2 }, context);
    if (value.nextCursor || value.items.length !== 1) return null;
    catalogueId = value.items[0]!.catalogueId;
  }
  if (!(await hasHostedReadingSubjectAssociation(deps, context.actor, subject, catalogueId, context.deadline)))
    return null;
  try {
    const selected = await selectHostedCatalogue(deps, catalogueId, { kind: 'publication' }, context);
    return {
      ...work,
      catalogueId,
      revisionId: selected.view.revisionId,
      epoch: selected.epoch,
      finish: selected.finish,
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

type Stream = NonNullable<Awaited<ReturnType<typeof selectStream>>>;
type Candidate = ChapterReleasePosition & { stream: Stream };
type Frontier = { before: ChapterReleasePosition | null; emitted: Set<string>; issuedAt: number };

function resume(deps: HostedDependencies, binding: CursorBinding, token?: string): Frontier {
  const now = deps.clock().getTime();
  if (token === undefined) return { before: null, emitted: new Set(), issuedAt: now };
  const cursor = readHostedReleaseCursor(deps.tokens, binding, token, now);
  if (cursor.after.length !== 4) throw new InvalidHostedCursorError();
  const [releasedAt, occurrenceId, workId, emitted] = cursor.after;
  if (
    typeof releasedAt !== 'string' ||
    typeof occurrenceId !== 'string' ||
    typeof workId !== 'string' ||
    typeof emitted !== 'string'
  )
    throw new InvalidHostedCursorError();
  return {
    before: { releasedAt, occurrenceId, workId },
    emitted: new Set(emitted ? emitted.split(',') : []),
    issuedAt: cursor.issuedAt,
  };
}

async function disclose(
  deps: HostedDependencies,
  { stream, occurrenceId, releasedAt }: Candidate,
  context: ReadContext,
) {
  const { catalogueId, revisionId, workId, editionId, language } = stream;
  try {
    // Keep the selected occurrence's original consent beyond this metadata read.
    const { selected, placement, anchor } = await readHostedOccurrenceSelection(
      deps,
      catalogueId,
      occurrenceId,
      { kind: 'publication', revisionId },
      context,
    );
    if (
      selected.epoch !== stream.epoch ||
      selected.view.catalogueId !== catalogueId ||
      selected.view.revisionId !== revisionId ||
      placement.occurrenceId !== occurrenceId ||
      placement.kind !== 'chapter'
    )
      return null;
    const occurrence = await selectHostedChapterBody(
      deps,
      selected.view,
      placement,
      language === null ? {} : { language },
      context,
    );
    if (!occurrence || (language !== null && occurrence.selectedLanguage !== language)) return null;
    const { target, selectedLanguage } = occurrence;
    validateHostedTarget(target, catalogueId);
    const membership = { catalogueId, publicationId: revisionId, occurrenceId, sourceRevisionId: target.revisionId };
    const guard =
      'documentId' in target
        ? await prepareManuscriptTarget(deps, target, context, false, { membership, language: selectedLanguage })
        : undefined;
    if (guard === null) return null;
    const disclosed = guard
      ? await guard.final()
      : await discloseHostedBookTargetMetadata(deps, target, membership, context, selectedLanguage, selected.consents);
    if (!disclosed) return null;
    const final = await selected.finishChapters([target]);
    if (!final.admits(target)) return null;
    const item: HostedChapterRelease = {
      workId,
      editionId,
      catalogueId,
      releaseRevisionId: revisionId,
      occurrenceId,
      releasedAt,
      title: occurrence.title,
      ...(occurrence.chapterRole !== undefined ? { chapterRole: occurrence.chapterRole } : {}),
      language: occurrence.selectedLanguage ?? null,
      ...('documentId' in occurrence.target
        ? { targetDocumentId: occurrence.target.documentId }
        : { targetPostId: occurrence.target.postId }),
      targetRevisionId: occurrence.target.revisionId,
      targetSha256: occurrence.target.sha256,
    };
    return {
      item,
      anchors: [anchor, disclosed.anchor, ...final.anchors],
      guard,
      consents: selected.consents,
      finish: selected.finish,
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

type Disclosure = NonNullable<Awaited<ReturnType<typeof disclose>>>;

async function finishDisclosure(current: Disclosure, original?: Disclosure | null) {
  const { item, finish } = current;
  const anchors = [...current.anchors];
  try {
    const requireCurrent = async (client: AccessClient) => {
      if ((await hostedCatalogue(client, item.catalogueId))?.publication_id !== item.releaseRevisionId)
        throw new ContentNotFoundError();
    };
    for (const entry of original ? [original, current] : [current]) {
      if (!entry.guard) continue;
      const closed = await entry.guard.final(requireCurrent);
      if (!closed) return null;
      anchors.push(closed.anchor);
    }
    // A correction may use a different Post. Both serial witnesses must still
    // have their own original grants in the same current catalogue snapshot.
    const consents = original ? new Map([...original.consents, ...current.consents]) : current.consents;
    if (consents.size) {
      const closed = await finish(async (client) => {
        await requireCurrent(client);
        const posts = await closeHostedPostConsents(client, item.catalogueId, consents);
        if (posts.withheld.size) throw new ContentNotFoundError();
        anchors.push(...posts.anchors);
      });
      anchors.push(closed.anchor);
    }
    return { item, anchors };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

async function finishStream(deps: HostedDependencies, stream: Stream, context: ReadContext) {
  const { catalogueId, revisionId } = stream;
  if (
    !(await hasHostedReadingSubjectAssociation(
      deps,
      context.actor,
      stream.editionId ?? stream.workId,
      catalogueId,
      context.deadline,
    ))
  )
    return null;
  try {
    const result = await stream.finish(async (client) => {
      if ((await hostedCatalogue(client, catalogueId))?.publication_id !== revisionId) throw new ContentNotFoundError();
    });
    return result.opening.visibility === 'published' ? result.anchor : null;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

async function selectStreams(deps: HostedDependencies, works: readonly HostedChapterStream[], context: ReadContext) {
  const chosen = await boundedReadWindow(works, 4, (work) => selectStream(deps, work, context));
  return chosen.filter(
    (stream): stream is Stream =>
      stream !== null && !chosen.some((other) => other !== stream && other?.catalogueId === stream.catalogueId),
  );
}

export type HostedBookSerialStart = Readonly<{
  startedAt: string;
  startChapter: HostedChapterRelease;
}>;

/** The first explicitly published main chapter is a witness, not a fallback order.
 * Both its original publication and the current occurrence must still be disclosed. */
export async function readHostedBookSerialStarts(
  deps: HostedDependencies,
  works: readonly HostedChapterStream[],
  context: ReadContext,
): Promise<ReadonlyMap<string, HostedBookSerialStart | null>> {
  const streams = await selectStreams(deps, declarations(works), context);
  const starts = new Map<string, HostedBookSerialStart | null>(works.map(({ workId }) => [workId, null]));
  const witnesses = await boundedReadWindow(streams, 4, async (stream) => {
    const origin = await snapshot(deps, stream.catalogueId, context, (client) =>
      hostedSerialStart(client, stream.catalogueId, stream.language),
    );
    if (!origin.value || origin.anchor.epoch !== stream.epoch) return;
    const { occurrenceId, revisionId, startedAt } = origin.value;
    const row = { stream, workId: stream.workId, occurrenceId, releasedAt: startedAt };
    let original: Disclosure | null = null;
    if (revisionId !== stream.revisionId) {
      original = await disclose(deps, { ...row, stream: { ...stream, revisionId } }, context);
      if (original?.item.chapterRole !== 'main') return;
    }
    const current = await disclose(deps, row, context);
    if (current?.item.chapterRole !== 'main' || !(await finishStream(deps, stream, context))) return;
    return { original, current, startedAt };
  });
  await boundedReadWindow(witnesses, 4, async (witness) => {
    if (!witness) return;
    const { original, current, startedAt } = witness;
    if (!(await finishDisclosure(current, original))) return;
    starts.set(current.item.workId, { startedAt, startChapter: current.item });
  });
  return starts;
}

function newest(a: Candidate, b: Candidate) {
  for (const key of ['releasedAt', 'occurrenceId', 'workId'] as const) {
    if (a[key] !== b[key]) return a[key] > b[key] ? -1 : 1;
  }
  return 0;
}

/** A bounded merge over a complete admitted batch. A concealed key consumes raw
 * budget, but never reserves a Work in Updated. Resume even after an empty page. */
export async function listHostedChapterReleases(
  deps: HostedDependencies,
  query: HostedChapterReleaseQuery,
  context: ReadContext,
): Promise<{ value: HostedChapterReleasePage; anchors: AnchoredPosition[] }> {
  const limit = hostedSubjectPageLimit(query.limit);
  if (limit < 0 || !query.source || (query.order !== 'latestChapters' && query.order !== 'updated'))
    throw new InvalidHostedStructureError();
  const works = declarations(query.works);
  const streams = await selectStreams(deps, works, context);
  const binding: CursorBinding = {
    operation: 'content.hosted-chapters.releases',
    parameters: {
      source: query.source,
      order: query.order,
      limit,
      viewer: hostedViewerKey(context),
      selection: createHash('sha256')
        .update(JSON.stringify([works, streams]))
        .digest('hex'),
    },
  };
  const frontier = resume(deps, binding, query.cursor);
  const anchors: AnchoredPosition[] = [];
  const active = streams.filter((stream) => !frontier.emitted.has(stream.workId));
  const pages = await boundedReadWindow(active, 4, async (stream) => {
    const page = await snapshot(deps, stream.catalogueId, context, (client) =>
      hostedChapterReleasePage(client, stream, frontier.before, HOSTED_PAGE_LIMIT + 1),
    );
    if (page.anchor.epoch !== stream.epoch) throw new InvalidHostedCursorError();
    return { anchor: page.anchor, rows: page.value.map((row) => ({ ...row, workId: stream.workId, stream })) };
  });
  for (const page of pages) anchors.push(page.anchor);
  const candidates = pages.flatMap((page) => page.rows).sort(newest);
  const pending: Disclosure[] = [];
  const skipped = new Map<string, number>();
  let index = 0;
  for (; index < Math.min(HOSTED_PAGE_LIMIT, candidates.length) && pending.length < limit; index++) {
    const row = candidates[index]!;
    if (frontier.emitted.has(row.workId)) {
      if (!skipped.has(row.workId)) skipped.set(row.workId, index);
      continue;
    }
    const result = await disclose(deps, row, context);
    if (!result) continue;
    pending.push(result);
    if (query.order === 'updated') frontier.emitted.add(row.workId);
  }
  const disclosed = new Set<string>();
  for (const stream of active) {
    if (!pending.some(({ item }) => item.workId === stream.workId)) continue;
    const final = await finishStream(deps, stream, context);
    if (!final) continue;
    anchors.push(final);
    disclosed.add(stream.workId);
  }
  const closed = await boundedReadWindow(pending, 4, async (entry) =>
    disclosed.has(entry.item.workId) ? finishDisclosure(entry) : null,
  );
  const items: HostedChapterRelease[] = [];
  for (const [position, result] of closed.entries()) {
    if (!result) {
      // Updated must resume before any older occurrence skipped for this provisional choice.
      const workId = pending[position]!.item.workId;
      if (frontier.emitted.delete(workId)) index = Math.min(index, skipped.get(workId) ?? index);
      continue;
    }
    anchors.push(...result.anchors);
    items.push(result.item);
  }
  const last = candidates[index - 1];
  const more = candidates.slice(index).some((row) => !frontier.emitted.has(row.workId));
  const nextCursor =
    last && more
      ? writeHostedReleaseCursor(deps.tokens, binding, {
          epoch: last.stream.epoch,
          after: [last.releasedAt, last.occurrenceId, last.workId, [...frontier.emitted].join(',')],
          issuedAt: frontier.issuedAt,
        })
      : null;
  return { value: { items, nextCursor }, anchors };
}

/** Use the discovered association as the stream key, including for an exact Edition.
 * A different current release cannot supply a chapter for this discovery row. */
export async function latestHostedChapter(
  deps: HostedDependencies,
  subjectId: string,
  publication: HostedSubjectCatalogueRow,
  context: ReadContext,
) {
  const { value, anchors } = await listHostedChapterReleases(
    deps,
    {
      source: 'subject-catalogue',
      works: [{ workId: subjectId, editionId: null, catalogueId: publication.catalogue_id, language: null }],
      order: 'updated',
      limit: 1,
    },
    context,
  );
  const chapter = value.items[0];
  if (!chapter || chapter.releaseRevisionId !== publication.publication_id) return null;
  const { title, releasedAt, occurrenceId, language, targetRevisionId, targetSha256 } = chapter;
  const revision = { revisionId: targetRevisionId, sha256: targetSha256 };
  const body =
    'targetPostId' in chapter
      ? { postId: chapter.targetPostId, ...revision }
      : { documentId: chapter.targetDocumentId, ...revision };
  return { value: { title, releasedAt, occurrenceId, language, body }, anchors };
}
