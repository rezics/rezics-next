import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { SourceConsentTransport } from './hosted-source-consent';
import { sameBookDocument } from './contract';
import type {
  StudioInput,
  StudioPort,
  StudioResult,
  PublicationRecord,
  PublicationReview,
  PublicationTarget,
} from './contract';
import type { StudioWorkspaceProps } from './workspace';
import {
  hostedBookDocument,
  hostedOpeningRevisionId,
  hostedOpeningVisibility,
  sameHostedViewer,
  releaseWasReplaced,
} from './hosted-contract';
import type {
  HostedOwnerBook,
  HostedBook,
  HostedBookNative,
  HostedOwnedBook,
  HostedOwnerViewer,
  HostedTargetResolver,
} from './hosted-contract';
import { HostedBookAdapter } from './hosted-adapter';
import { hostedFailure } from './hosted-native';
import { withdrawalOpening } from './hosted-withdrawal-opening';
import { bookTocIndex } from './book-toc';
import { hostedBookStructure } from './hosted-structure';
import { HostedReleaseReaderLinkProjection, type HostedReleaseReaderAdmission } from './hosted-release-reader-link';

/** These are the shared draft/document lifecycle operations, not a second authoring store. */
export type StudioDocumentPort = Pick<
  StudioPort,
  | 'isCurrent'
  | 'documents'
  | 'open'
  | 'readCurrentDraft'
  | 'createDraft'
  | 'saveDraft'
  | 'reapplyDraftBlock'
  | 'versions'
  | 'revision'
>;
export type HostedStudioInput = Omit<StudioInput, 'profile' | 'canPublish' | 'publicationUnavailableReason'>;
export type HostedStudioBinding = Readonly<{
  workspace: Pick<
    StudioWorkspaceProps,
    'input' | 'port' | 'bookPort' | 'bookHistory' | 'hostedReleaseReader' | 'chapterLanguageOwner'
  >;
  book: HostedBookAdapter;
  viewer: HostedOwnerViewer;
}>;

function publicationRecord(id: string, book: HostedBook): PublicationRecord {
  const entries = book.placements.flatMap((placement) =>
    placement.kind === 'chapter'
      ? [
          {
            occurrenceId: placement.occurrenceId,
            title: placement.title,
            ...(book.defaultLanguages?.[placement.occurrenceId]
              ? { bodyLanguage: book.defaultLanguages[placement.occurrenceId]! }
              : {}),
            document: hostedBookDocument(placement.target),
          },
        ]
      : [],
  );
  return {
    publicationId: id,
    ...(book.revision.gamebookEntryId ? { gamebookEntryId: book.revision.gamebookEntryId } : {}),
    revision: book.revision.revisionId,
    publishedAt: null,
    state: book.placements.length === 0 ? 'withdrawn' : 'published',
    entries,
  };
}

function reviewFor(
  structure: ReturnType<typeof hostedBookStructure>,
  target: PublicationTarget,
  publicationId: string | null,
): PublicationReview | null {
  if (
    target.kind !== 'book' ||
    target.catalogueId !== structure.catalogueId ||
    target.structureRevision !== structure.revision ||
    target.chapters.length === 0
  )
    return null;
  const outline = bookTocIndex(structure);
  const { rows } = outline;
  const selected = new Set<string>();
  const included = new Set<string>();
  for (const chapter of target.chapters) {
    const row = outline.byId.get(chapter.occurrenceId);
    if (
      !row ||
      row.placement.target.kind !== 'chapter' ||
      selected.has(chapter.occurrenceId) ||
      !sameBookDocument(row.placement.target.document, chapter.document)
    )
      return null;
    selected.add(chapter.occurrenceId);
    included.add(chapter.occurrenceId);
    row.ancestors.forEach((id) => included.add(id));
  }
  if (target.gamebookEntryId && !selected.has(target.gamebookEntryId)) return null;
  const placements = rows.filter((row) => included.has(row.placement.occurrenceId)).map((row) => row.placement);
  const entries = rows.flatMap((row) =>
    selected.has(row.placement.occurrenceId) && row.placement.target.kind === 'chapter'
      ? [
          {
            occurrenceId: row.placement.occurrenceId,
            title: row.placement.title,
            document: row.placement.target.document,
          },
        ]
      : [],
  );
  return {
    reviewId: crypto.randomUUID(),
    target: structuredClone(target),
    expectedPublicationRevision: publicationId,
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    bookOutline: {
      catalogueId: structure.catalogueId,
      revision: structure.revision,
      placements,
      limits: structure.limits,
    },
    entries,
    notices: [],
  };
}

function sameOpening(left: HostedOwnerBook, right: HostedOwnerBook): boolean {
  return (
    left.catalogueId === right.catalogueId &&
    left.threadId === right.threadId &&
    hostedOpeningRevisionId(left) === hostedOpeningRevisionId(right) &&
    hostedOpeningVisibility(left) === hostedOpeningVisibility(right)
  );
}

function sameBookHeads(left: HostedOwnerBook, right: HostedOwnerBook): boolean {
  return (
    sameOpening(left, right) &&
    left.headRevisionId === right.headRevisionId &&
    left.publicationId === right.publicationId
  );
}

/** Bind only after the current book and its owner metadata have both been admitted. */
export async function openHostedStudio(
  options: {
    catalogueId: string;
    accountId: string;
    input: HostedStudioInput;
    documents: StudioDocumentPort;
    resolveTarget: HostedTargetResolver;
    isCurrent: () => boolean;
    native?: HostedBookNative;
    owner?: HostedOwnedBook;
    sourceConsent?: { source: HistoricalReaderSource; csrfToken: string; native?: SourceConsentTransport };
    /** Defaults to the anonymous native catalogue metadata reader, never the owner-only reader. */
    admitPublicRelease?: HostedReleaseReaderAdmission;
  },
  signal: AbortSignal,
): Promise<StudioResult<HostedStudioBinding>> {
  const { input, documents } = options;
  const native = options.native ?? (await import('./hosted-actions')).hostedBookNative;
  const current = () => options.isCurrent() && documents.isCurrent();
  const ended = () => hostedFailure('denied', 'This Studio visit has ended.');
  const releaseReader = new HostedReleaseReaderLinkProjection(options.catalogueId, current, async (address, signal) =>
    options.admitPublicRelease
      ? options.admitPublicRelease(address, signal)
      : (await import('./hosted-release-reader-link-public')).admitPublicHostedRelease(address, signal),
  );
  if (!current() || signal.aborted) return ended();
  const readOwner = async (requestSignal: AbortSignal, expected?: HostedOwnerViewer) => {
    const result = await native.readOwn(options.accountId, options.catalogueId, requestSignal, expected);
    if (!current() || requestSignal.aborted) return ended();
    if (!result.ok) return result;
    if (
      result.value.viewer.accountId !== options.accountId ||
      result.value.item.catalogueId !== options.catalogueId ||
      (expected && !sameHostedViewer(expected, result.value.viewer))
    )
      return ended();
    return result;
  };
  const owner = await readOwner(signal, options.owner?.viewer);
  if (!owner.ok) return owner;
  const selected = owner.value.item;
  if (options.owner && !sameBookHeads(options.owner.item, selected))
    return hostedFailure('stale', 'The book changed while it was opening. Reopen the book.');
  const viewer = owner.value.viewer;
  const book = new HostedBookAdapter(
    native,
    current,
    options.resolveTarget,
    options.sourceConsent
      ? {
          source: options.sourceConsent.source,
          csrfToken: options.sourceConsent.csrfToken,
          viewer,
          native:
            options.sourceConsent.native ??
            (await import('./hosted-source-consent-actions')).hostedSourceConsentTransport,
        }
      : undefined,
    viewer,
  );
  const loaded = await book.load(options.catalogueId, signal, selected.headRevisionId);
  if (!loaded.ok) return loaded;
  if (!current() || signal.aborted) return ended();
  if (selected.headRevisionId !== loaded.value.revision)
    return hostedFailure('stale', 'The book changed while it was opening. Reload the workspace.');
  let publicationId = selected.publicationId;
  let currentPublication: PublicationRecord | null = null;
  // A withdrawn manuscript keeps the release pointer, but its public manifest is no longer readable.
  if (publicationId && (selected.threadId !== null || selected.visibility === 'published')) {
    const publication = await book.readPublication(options.catalogueId, signal, publicationId);
    if (!current() || signal.aborted) return ended();
    if (!publication.ok) return publication;
    currentPublication = publicationRecord(publicationId, publication.value);
  }
  const confirmed = await readOwner(signal, viewer);
  if (!current() || signal.aborted) return ended();
  if (!confirmed.ok) return confirmed;
  if (!sameBookHeads(confirmed.value.item, selected))
    return hostedFailure('stale', 'The book changed while it was opening. Reopen the book.');

  await releaseReader.confirm(confirmed.value.item, currentPublication, signal);
  if (!current() || signal.aborted) return ended();

  async function documentOperation<T>(
    projectId: string,
    requestSignal: AbortSignal,
    run: () => Promise<StudioResult<T>>,
  ): Promise<StudioResult<T>> {
    if (!current() || requestSignal.aborted || projectId !== input.projectId)
      return hostedFailure('denied', 'This document operation belongs to a different Studio visit.');
    const result = await run();
    return current() && !requestSignal.aborted ? result : hostedFailure('denied', 'This Studio visit has ended.');
  }
  const unsupported = async () =>
    hostedFailure('unavailable', 'Article publication is not available in this workspace.');
  let pendingPublication: { key: string; reviewId: string } | null = null;
  const readCurrentDraft = documents.readCurrentDraft?.bind(documents);
  const reapplyDraftBlock = documents.reapplyDraftBlock?.bind(documents);
  const port: StudioPort = {
    isCurrent: current,
    // Native owner metadata only gives the Thread title to its opening Post.
    canEditBookCatalogueSubjects: (postId) =>
      current() &&
      selected.threadId !== null &&
      postId === options.catalogueId &&
      selected.title !== undefined &&
      selected.postVisibility === 'draft' &&
      publicationId === null,
    draftDeviceAccount: () => (current() ? viewer.accountId : null),
    documents: (request, requestSignal) =>
      documentOperation(request.projectId, requestSignal, () => documents.documents(request, requestSignal)),
    open: (request, requestSignal) =>
      documentOperation(request.projectId, requestSignal, () => documents.open(request, requestSignal)),
    ...(readCurrentDraft
      ? {
          readCurrentDraft: (request, requestSignal) =>
            documentOperation(request.projectId, requestSignal, () => readCurrentDraft(request, requestSignal)),
        }
      : {}),
    createDraft: (request, requestSignal) =>
      documentOperation(request.projectId, requestSignal, () => documents.createDraft(request, requestSignal)),
    saveDraft: (request, requestSignal) =>
      documentOperation(request.projectId, requestSignal, () => documents.saveDraft(request, requestSignal)),
    ...(reapplyDraftBlock
      ? {
          reapplyDraftBlock: (request, requestSignal) =>
            documentOperation(request.projectId, requestSignal, () => reapplyDraftBlock(request, requestSignal)),
        }
      : {}),
    versions: (request, requestSignal) =>
      documentOperation(request.projectId, requestSignal, () => documents.versions(request, requestSignal)),
    revision: (request, requestSignal) =>
      documentOperation(request.projectId, requestSignal, () => documents.revision(request, requestSignal)),
    async reviewPublication(request, requestSignal) {
      if (!current() || requestSignal.aborted || request.projectId !== input.projectId)
        return hostedFailure('denied', 'This Studio visit has ended.');
      const structure = book.currentStructure();
      if (!structure) return hostedFailure('stale', 'Reload the book structure before reviewing publication.');
      releaseReader.clear();
      const freshOwner = await readOwner(requestSignal, viewer);
      if (!current() || requestSignal.aborted) return ended();
      if (!freshOwner.ok) return freshOwner;
      if (
        freshOwner.value.item.headRevisionId !== structure.revision ||
        (selected.threadId === null &&
          (selected.visibility !== 'published' || !sameOpening(selected, freshOwner.value.item)))
      )
        return hostedFailure('stale', 'The book changed. Reload the structure before reviewing publication.');
      const nextPublicationId = freshOwner.value.item.publicationId;
      // Publication can advance independently of the structure being reviewed.
      // Confirm the fresh pointer with its own manifest, never the previous release.
      if (nextPublicationId && currentPublication?.revision !== nextPublicationId) {
        const publication = await book.readPublication(options.catalogueId, requestSignal, nextPublicationId);
        if (!current() || requestSignal.aborted) return ended();
        if (!publication.ok) return publication;
        currentPublication = publicationRecord(nextPublicationId, publication.value);
      } else if (!nextPublicationId) {
        currentPublication = null;
      }
      publicationId = nextPublicationId;
      await releaseReader.confirm(freshOwner.value.item, currentPublication, requestSignal);
      if (!current() || requestSignal.aborted) return ended();
      const review = reviewFor(structure, request.target, publicationId);
      if (!review) return hostedFailure('invalid', 'Select saved chapter versions from the current book structure.');
      if (review.target.kind === 'book' && review.target.gamebookEntryId) {
        if (!native.reviewGamebook || !review.bookOutline)
          return hostedFailure('unavailable', 'Reopen this Book to check the story.');
        const checked = await native.reviewGamebook(
          options.catalogueId,
          {
            expectedRevisionId: review.target.structureRevision,
            expectedPublicationId: publicationId,
            gamebookEntryId: review.target.gamebookEntryId,
            occurrenceIds: review.bookOutline.placements.map(({ occurrenceId }) => occurrenceId),
          },
          requestSignal,
          viewer,
        );
        if (!current() || requestSignal.aborted) return ended();
        if (!checked.ok) return checked;
      }
      return { ok: true, value: { ...review, currentRelease: currentPublication } };
    },
    async reviewWithdrawal(request, requestSignal) {
      if (!current() || requestSignal.aborted || request.projectId !== input.projectId) return ended();
      const structure = book.currentStructure();
      if (!structure || request.catalogueId !== options.catalogueId || request.structureRevision !== structure.revision)
        return hostedFailure('stale', 'Reload the current book before reviewing withdrawal.');
      releaseReader.clear();
      const freshOwner = await readOwner(requestSignal, viewer);
      if (!current() || requestSignal.aborted) return ended();
      if (!freshOwner.ok) return freshOwner;
      const item = freshOwner.value.item;
      if (
        hostedOpeningVisibility(item) !== 'published' ||
        (selected.threadId === null && !sameOpening(item, selected)) ||
        item.headRevisionId !== structure.revision ||
        !item.publicationId ||
        item.publicationId !== request.expectedPublicationId
      )
        return hostedFailure('stale', 'The current published book changed. Reopen it before reviewing withdrawal.');
      // This immutable release was already observed as nonempty. Chapter disclosure can change independently.
      if (
        currentPublication?.state !== 'published' ||
        currentPublication.publicationId !== item.publicationId ||
        currentPublication.revision !== item.publicationId
      )
        return hostedFailure('stale', 'Reopen the book to review the current release.');
      const opening = await withdrawalOpening(item, requestSignal);
      if (!current() || requestSignal.aborted) return ended();
      if (opening === 'stale') return hostedFailure('stale', 'The published opening or release changed.');
      publicationId = item.publicationId;
      // The anonymous title read already verified this exact release. A missing title grants no reader link.
      await releaseReader.confirm(
        item,
        currentPublication,
        requestSignal,
        opening && !options.admitPublicRelease
          ? async (address) =>
              opening.publishedTitle !== null &&
              address.catalogueId === item.catalogueId &&
              address.releaseRevisionId === item.publicationId
          : undefined,
      );
      if (!current() || requestSignal.aborted) return ended();
      return {
        ok: true,
        value: {
          reviewId: crypto.randomUUID(),
          authority: 'hosted',
          target: {
            kind: 'book',
            catalogueId: options.catalogueId,
            structureRevision: structure.revision,
            chapters: [],
          },
          withdrawal: { publicationId, revision: publicationId, ...(opening ? { opening } : {}) },
          expectedPublicationRevision: publicationId,
          expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
          bookOutline: { ...structure, placements: [] },
          entries: [],
          notices: [],
        },
      };
    },
    async publish(request, requestSignal) {
      const review = request.review;
      const recovering =
        pendingPublication?.key === request.idempotencyKey && pendingPublication.reviewId === review.reviewId;
      if (
        !current() ||
        requestSignal.aborted ||
        request.projectId !== input.projectId ||
        review.target.kind !== 'book' ||
        (!recovering && Date.parse(review.expiresAt) <= Date.now()) ||
        review.expectedPublicationRevision !== publicationId
      )
        return hostedFailure('stale', 'Review the current book and publication again before publishing.');
      if (
        review.withdrawal
          ? review.target.chapters.length !== 0 ||
            review.entries.length !== 0 ||
            review.withdrawal.publicationId !== publicationId ||
            review.withdrawal.revision !== publicationId
          : review.target.chapters.length === 0
      )
        return hostedFailure('invalid', 'Use the explicit withdrawal review to remove the current publication.');
      pendingPublication = { key: request.idempotencyKey, reviewId: review.reviewId };
      releaseReader.clear();
      const result = await book.publish(
        {
          target: review.target,
          expectedPublicationId: publicationId,
          withdrawal: Boolean(review.withdrawal),
          idempotencyKey: request.idempotencyKey,
        },
        requestSignal,
      );
      if (!result.ok) {
        if (result.error.kind !== 'uncertain' && result.error.kind !== 'unavailable') pendingPublication = null;
        if (result.error.gamebook && currentPublication && current() && !requestSignal.aborted) {
          // A rejected edit leaves the previous release intact, but another device
          // may have changed it. Recheck the pointer before restoring its links.
          const known = await readOwner(requestSignal, viewer);
          if (!current() || requestSignal.aborted) return ended();
          if (known.ok && known.value.item.publicationId === currentPublication.revision)
            await releaseReader.confirm(known.value.item, currentPublication, requestSignal);
          if (!current() || requestSignal.aborted) return ended();
        }
        return result;
      }
      const freshOwner = await readOwner(requestSignal, viewer);
      if (!current() || requestSignal.aborted) return ended();
      if (!freshOwner.ok)
        return hostedFailure(
          'uncertain',
          'The release was accepted but its current publication could not be refreshed. Retry to recover it.',
        );
      const nextPublicationId = result.value.revision.revisionId;
      if (releaseWasReplaced(publicationId, nextPublicationId, freshOwner.value.item.publicationId)) {
        pendingPublication = null;
        return { ok: false, error: { kind: 'stale', message: '', replacedPublicationId: nextPublicationId } };
      }
      if (freshOwner.value.item.publicationId !== nextPublicationId)
        return hostedFailure(
          'uncertain',
          'The release was accepted but the owner read did not expose its publication. Retry to recover it.',
        );
      if (review.withdrawal) {
        // The current native release selects discovery. An exact historical receipt alone cannot confirm removal.
        const visible = await book.readPublication(options.catalogueId, requestSignal);
        if (!current() || requestSignal.aborted) return ended();
        if (
          result.value.placements.length !== 0 ||
          !visible.ok ||
          visible.value.revision.revisionId !== nextPublicationId ||
          visible.value.revision.sourceRevisionId !== review.target.structureRevision ||
          visible.value.placements.length !== 0
        )
          return hostedFailure(
            'uncertain',
            'The withdrawal was accepted but the current empty release could not be confirmed. Retry to recover it.',
          );
      }
      const record = publicationRecord(nextPublicationId, result.value);
      if (
        record.entries.length !== review.entries.length ||
        !record.entries.every((entry, index) => {
          const reviewed = review.entries[index];
          return (
            reviewed?.occurrenceId === entry.occurrenceId &&
            reviewed.title === entry.title &&
            sameBookDocument(reviewed.document, entry.document)
          );
        })
      )
        return hostedFailure('uncertain', 'The published snapshot did not match the reviewed chapter selection.');
      await releaseReader.confirm(freshOwner.value.item, record, requestSignal);
      if (!current() || requestSignal.aborted) return ended();
      publicationId = nextPublicationId;
      currentPublication = record;
      pendingPublication = null;
      return { ok: true, value: record };
    },
    publications: async () => ({ ok: true, value: { items: [], nextCursor: null } }),
  };
  return {
    ok: true,
    value: {
      book,
      viewer,
      workspace: {
        input: {
          ...input,
          profile: {
            kind: 'book',
            structure: loaded.value,
            ...(selected.threadId === null ? { manuscript: selected.visibility } : {}),
          },
          canPublish: true,
          currentBookPublication: currentPublication,
          canWithdrawBook: hostedOpeningVisibility(selected) === 'published',
          publications: currentPublication
            ? { items: [currentPublication], nextCursor: null }
            : { items: [], nextCursor: null },
        },
        port,
        bookPort: book,
        chapterLanguageOwner: confirmed.value,
        bookHistory: { native, accountId: options.accountId, catalogueId: options.catalogueId, isCurrent: current },
        hostedReleaseReader: releaseReader,
      },
    },
  };
}
