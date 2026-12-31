import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { routedIdSchema } from '../kernel/routed-id';
import { sameBookSource, type BookDocument, type StudioResult } from './contract';

// Runtime response validation for the generated hosted-catalogue client routes.
export const hostedId = routedIdSchema();
const nullableId = v.nullable(hostedId);
export const hostedDepthLimit = 16;
const title = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(512),
  v.check((value) => [...value].length <= 256),
);
const exactRevision = {
  revisionId: hostedId,
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
};
export const hostedPostTarget = v.strictObject({ threadId: hostedId, postId: hostedId, ...exactRevision });
export const hostedDocumentTarget = v.strictObject({ catalogueId: hostedId, documentId: hostedId, ...exactRevision });
export type HostedPostTarget = v.InferOutput<typeof hostedPostTarget>;
export type HostedDocumentTarget = v.InferOutput<typeof hostedDocumentTarget>;
export type HostedTarget = HostedPostTarget | HostedDocumentTarget;

export function hostedTargetId(target: HostedTarget): string {
  return 'documentId' in target ? target.documentId : target.postId;
}

export function sameHostedSource(left: HostedTarget, right: HostedTarget): boolean {
  return (
    sameBookSource(left, right) && ('documentId' in left || ('threadId' in right && left.threadId === right.threadId))
  );
}

export function sameHostedTarget(left: HostedTarget, right: HostedTarget): boolean {
  return sameHostedSource(left, right) && left.revisionId === right.revisionId && left.sha256 === right.sha256;
}

export function hostedBookDocument(target: HostedTarget): BookDocument {
  return 'documentId' in target
    ? {
        catalogueId: target.catalogueId,
        documentId: target.documentId,
        revisionId: target.revisionId,
        sha256: target.sha256,
      }
    : { postId: target.postId, revisionId: target.revisionId, sha256: target.sha256 };
}

/** Route bytes are part of each native identity. Reused Posts may come from a different home. */
const routeBytes = (id: string) => id.slice(24, 28);

export function hostedRoute(id: string): string {
  return routeBytes(v.parse(hostedId, id));
}

export const hostedTarget = v.pipe(
  v.union([hostedPostTarget, hostedDocumentTarget]),
  v.check((target) => {
    const home = routeBytes('documentId' in target ? target.catalogueId : target.threadId);
    return routeBytes(hostedTargetId(target)) === home && routeBytes(target.revisionId) === home;
  }),
);

/** An opening is a valid manuscript document, but can never occupy a chapter slot. */
export function hostedChapterFor(catalogueId: string, target: HostedTarget): boolean {
  return 'postId' in target || (target.catalogueId === catalogueId && target.documentId !== catalogueId);
}

const address = {
  occurrenceId: hostedId,
  parentId: nullableId,
  position: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(511)),
};
const chapterRole = v.exactOptional(v.picklist(['main', 'bonus']));
export const hostedPlacement = v.variant('kind', [
  v.strictObject({ ...address, title, kind: v.literal('part') }),
  v.strictObject({ ...address, title, kind: v.literal('chapter'), target: hostedTarget, chapterRole }),
]);
const placements = v.pipe(v.array(hostedPlacement), v.maxLength(512));
export const hostedCreate = v.pipe(
  v.strictObject({ postId: hostedId, threadId: hostedId, placements }),
  v.check(({ placements }) => placements.every((entry) => entry.kind === 'part' || 'postId' in entry.target)),
);
export const hostedBindLanguage = v.strictObject({
  expectedRevisionId: hostedId,
  language: v.pipe(
    v.string(),
    v.check((value) => canonicalLanguageKey(value) === value),
  ),
  title,
  target: v.nullable(hostedTarget),
  makeDefault: v.optional(v.boolean()),
});
export type HostedBindLanguage = v.InferOutput<typeof hostedBindLanguage>;
export const hostedRevise = v.strictObject({ expectedRevisionId: hostedId, placements });
export const hostedPublish = v.strictObject({
  expectedRevisionId: hostedId,
  expectedPublicationId: nullableId,
  gamebookEntryId: v.exactOptional(hostedId),
  occurrenceIds: v.pipe(
    v.array(hostedId),
    v.maxLength(512),
    v.check((ids) => new Set(ids).size === ids.length),
  ),
});
export const hostedGamebookReview = v.strictObject({ ...hostedPublish.entries, gamebookEntryId: hostedId });
export const hostedCommand = v.strictObject({ catalogueId: hostedId, revisionId: hostedId });
export const hostedRootAppend = v.strictObject({
  expectedRevisionId: hostedId,
  occurrenceId: hostedId,
  title,
  target: hostedTarget,
});
export type HostedRootAppend = v.InferOutput<typeof hostedRootAppend>;
export type HostedCommandReceipt = v.InferOutput<typeof hostedCommand>;
const revision = {
  catalogueId: hostedId,
  revisionId: hostedId,
  kind: v.picklist(['structure', 'publication']),
  sourceRevisionId: nullableId,
};
export const hostedRevision = v.pipe(
  v.strictObject({ ...revision, gamebookEntryId: v.exactOptional(hostedId) }),
  v.check(
    ({ catalogueId, kind, gamebookEntryId }) =>
      !gamebookEntryId || (kind === 'publication' && routeBytes(catalogueId) === routeBytes(gamebookEntryId)),
  ),
);
/** Shared body-free occurrence wire for children and the private author preorder stream. */
function outlinePage(maxPosition: number) {
  const slot = { ...address, position: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(maxPosition)) };
  return v.pipe(
    v.strictObject({
      ...revision,
      items: v.pipe(
        v.array(
          v.union([
            v.strictObject({ ...slot, kind: v.picklist(['part', 'chapter']), availability: v.literal('unavailable') }),
            v.strictObject({
              ...slot,
              kind: v.literal('part'),
              availability: v.literal('available'),
              title,
              target: v.null(),
            }),
            v.strictObject({
              ...slot,
              kind: v.literal('chapter'),
              availability: v.literal('available'),
              title,
              target: hostedTarget,
              chapterRole,
              selectedLanguage: v.exactOptional(
                v.nullable(
                  v.pipe(
                    v.string(),
                    v.check((value) => canonicalLanguageKey(value) === value),
                  ),
                ),
              ),
            }),
          ]),
        ),
        v.maxLength(20),
      ),
      nextCursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
    }),
    v.check(({ catalogueId, items }) =>
      items.every(
        (item) =>
          item.availability === 'unavailable' || item.kind === 'part' || hostedChapterFor(catalogueId, item.target),
      ),
    ),
  );
}

export const hostedPage = outlinePage(511);
/** A single author page is not a complete replacement tree. Native sibling addresses are safe integers. */
export const hostedOutlineWindowPage = outlinePage(Number.MAX_SAFE_INTEGER);
export const hostedOutlineWindowRequest = v.pipe(
  v.strictObject({
    revision: hostedRevision,
    cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
  }),
  v.check(({ revision }) =>
    revision.kind === 'structure' ? revision.sourceRevisionId === null : revision.sourceRevisionId !== null,
  ),
);
export type HostedOutlineWindowRequest = v.InferOutput<typeof hostedOutlineWindowRequest>;
export type HostedOutlineWindowPage = v.InferOutput<typeof hostedOutlineWindowPage>;
/** Separate capability: no append command or conversion to HostedBook. */
export interface HostedOutlineWindowNative {
  readOutlineWindow(
    input: HostedOutlineWindowRequest,
    signal: AbortSignal,
  ): Promise<StudioResult<HostedOutlineWindowPage>>;
}
/** Author-only metadata: list rendering never needs chapter or document reads. */
export const hostedHistoryRequest = v.strictObject({
  catalogueId: hostedId,
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});
export const hostedHistoryEntry = v.strictObject({
  ...revision,
  createdAt: v.pipe(
    v.string(),
    v.check((value) => Number.isFinite(Date.parse(value))),
  ),
  isCurrentDraft: v.boolean(),
  isCurrentRelease: v.boolean(),
});
export const hostedHistoryPage = v.strictObject({
  catalogueId: hostedId,
  items: v.pipe(v.array(hostedHistoryEntry), v.maxLength(20)),
  nextCursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});
export type HostedHistoryEntry = v.InferOutput<typeof hostedHistoryEntry>;
export type HostedHistoryPage = v.InferOutput<typeof hostedHistoryPage>;

export const hostedSelection = v.strictObject({
  catalogueId: hostedId,
  kind: v.picklist(['structure', 'publication']),
  revisionId: v.optional(hostedId),
});
export const hostedKey = v.pipe(v.string(), v.uuid());
const ownerMetadata = {
  catalogueId: hostedId,
  createdAt: v.pipe(
    v.string(),
    v.check((value) => Number.isFinite(Date.parse(value))),
  ),
  headRevisionId: hostedId,
  publicationId: nullableId,
};
export const openingPublication = {
  publishedRevisionId: v.exactOptional(hostedId),
  openingChanged: v.exactOptional(v.boolean()),
};

export function validOpeningSelection(
  value: { visibility: 'draft' | 'published'; publishedRevisionId?: string; openingChanged?: boolean },
  head: string,
) {
  if (value.visibility === 'draft')
    return value.publishedRevisionId === undefined && value.openingChanged === undefined;
  return (
    value.publishedRevisionId !== undefined &&
    value.openingChanged !== undefined &&
    routeBytes(value.publishedRevisionId) === routeBytes(head) &&
    (!value.openingChanged || value.publishedRevisionId !== head)
  );
}

const hostedOwnerBook = v.union([
  v.strictObject({
    ...ownerMetadata,
    threadId: hostedId,
    // Native Post metadata is bounded in UTF-16 units, independently of outline titles.
    title: v.optional(v.pipe(v.string(), v.maxLength(512))),
    postRevisionId: hostedId,
    postVisibility: v.picklist(['draft', 'protected', 'published']),
  }),
  v.strictObject({
    ...ownerMetadata,
    threadId: v.null(),
    title: v.union([title, v.literal('')]),
    documentRevisionId: hostedId,
    ...openingPublication,
    visibility: v.picklist(['draft', 'published']),
  }),
]);

/** Missing data or a read of the pre-command pointer may still need reconciliation. */
export function releaseWasReplaced(previous: string | null, receipt: string, observed: string | null) {
  return observed !== null && observed !== previous && observed !== receipt && receipt !== previous;
}

export function hostedOpeningVisibility(item: HostedOwnerBook) {
  return item.threadId === null ? item.visibility : item.postVisibility;
}

export function hostedOpeningRevisionId(item: HostedOwnerBook): string {
  // Chapter release and withdrawal bind the visible opening. Private
  // manuscript work (including erasure) still uses documentRevisionId.
  return item.threadId === null ? (item.publishedRevisionId ?? item.documentRevisionId) : item.postRevisionId;
}

// Coverage belongs to the native census, never to the number of visible rows.
export const hostedOwnerScope = v.variant('kind', [
  v.strictObject({
    kind: v.literal('same-home'),
    route: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535)),
    crossHome: v.literal('unavailable'),
  }),
  v.strictObject({
    kind: v.literal('all-homes'),
    route: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535)),
    crossHome: v.picklist(['partial', 'complete']),
  }),
]);
export const hostedOwnerViewer = v.strictObject({
  accountId: hostedId,
  authnEpoch: v.pipe(v.number(), v.integer(), v.minValue(0)),
});
export const hostedOwnerBinding = v.strictObject({ scope: hostedOwnerScope, viewer: hostedOwnerViewer });
/** A manuscript lives on its author's home. An explicitly reused Post may be on another route. */
function ownerHome(viewer: HostedOwnerViewer, item: HostedOwnerBook): boolean {
  if (item.threadId !== null) return true;
  const route = routeBytes(viewer.accountId);
  return (
    validOpeningSelection(item, item.documentRevisionId) &&
    [item.catalogueId, item.documentRevisionId, item.headRevisionId, item.publicationId].every(
      (id) => id === null || routeBytes(id) === route,
    )
  );
}
export const hostedOwnerInventoryResponse = v.pipe(
  v.strictObject({
    scope: hostedOwnerScope,
    viewer: hostedOwnerViewer,
    items: v.pipe(v.array(hostedOwnerBook), v.maxLength(20)),
    nextCursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
  }),
  v.check(({ viewer, items }) => items.every((item) => ownerHome(viewer, item))),
);
export const hostedOwnerBookResponse = v.pipe(
  v.strictObject({
    scope: hostedOwnerScope,
    viewer: hostedOwnerViewer,
    item: hostedOwnerBook,
  }),
  v.check(({ viewer, item }) => ownerHome(viewer, item)),
);
export type HostedPlacement = v.InferOutput<typeof hostedPlacement>;
export type HostedRevision = v.InferOutput<typeof hostedRevision>;
export type HostedSelection = v.InferOutput<typeof hostedSelection>;
export type HostedCreate = v.InferOutput<typeof hostedCreate>;
export type HostedRevise = v.InferOutput<typeof hostedRevise>;
export type HostedPublish = v.InferOutput<typeof hostedPublish>;
export type HostedBook = Readonly<{
  revision: HostedRevision;
  placements: readonly HostedPlacement[];
  defaultLanguages?: Readonly<Record<string, string | null>>;
}>;
export type HostedOwnerBook = v.InferOutput<typeof hostedOwnerBook>;
export type HostedOwnerScope = v.InferOutput<typeof hostedOwnerScope>;
export type HostedOwnerViewer = v.InferOutput<typeof hostedOwnerViewer>;
export type HostedOwnerBinding = v.InferOutput<typeof hostedOwnerBinding>;
export type HostedOwnerInventory = v.InferOutput<typeof hostedOwnerInventoryResponse>;
export type HostedOwnedBook = v.InferOutput<typeof hostedOwnerBookResponse>;

const language = hostedBindLanguage.entries.language;
const chapterOffset = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const chapterNumber = v.pipe(chapterOffset, v.minValue(1));
const chapterSearch = v.exactOptional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512)));
export const hostedChapterWindowRequest = v.strictObject({
  catalogueId: hostedId,
  revisionId: hostedId,
  expectedViewer: hostedOwnerViewer,
  query: v.union([
    v.strictObject({ around: hostedId }),
    v.strictObject({ fromChapter: chapterNumber, search: chapterSearch }),
    v.strictObject({ throughChapter: chapterNumber, search: chapterSearch }),
  ]),
});
export const hostedChapterWindowPage = v.pipe(
  v.strictObject({
    catalogueId: hostedId,
    revisionId: hostedId,
    chapterCount: chapterOffset,
    firstChapter: chapterOffset,
    lastChapter: chapterOffset,
    items: v.pipe(
      v.array(
        v.strictObject({
          number: chapterNumber,
          occurrenceId: hostedId,
          title,
          parts: v.pipe(v.array(title), v.maxLength(hostedDepthLimit)),
          target: hostedTarget,
          selectedLanguage: v.exactOptional(v.nullable(language)),
        }),
      ),
      v.maxLength(20),
    ),
  }),
  v.check(({ catalogueId, chapterCount, firstChapter, lastChapter, items }) => {
    if (!chapterCount) return !firstChapter && !lastChapter && !items.length;
    return (
      firstChapter > 0 &&
      firstChapter <= lastChapter &&
      lastChapter <= chapterCount &&
      new Set(items.map((row) => row.occurrenceId)).size === items.length &&
      items.every(
        (row, i) =>
          row.number >= firstChapter &&
          row.number <= lastChapter &&
          (!i || row.number > items[i - 1]!.number) &&
          hostedChapterFor(catalogueId, row.target),
      )
    );
  }),
);
export type HostedChapterWindowRequest = v.InferOutput<typeof hostedChapterWindowRequest>;
export type HostedChapterWindowPage = v.InferOutput<typeof hostedChapterWindowPage>;

const languageCursor = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096)));
export const hostedDraftLanguageRequest = v.strictObject({
  catalogueId: hostedId,
  revisionId: hostedId,
  occurrenceId: hostedId,
  expectedViewer: hostedOwnerViewer,
  /** Review and editing follow the head. An author trial may pin an older accessible outline. */
  frozen: v.exactOptional(v.literal(true)),
  query: v.union([v.strictObject({ cursor: languageCursor }), v.strictObject({ language: v.nullable(language) })]),
});
export const hostedDraftBodyRequest = v.strictObject({
  catalogueId: hostedId,
  revisionId: hostedId,
  occurrenceId: hostedId,
  expectedViewer: hostedOwnerViewer,
  language: v.nullable(language),
  target: hostedTarget,
});
export type HostedDraftBodyRequest = v.InferOutput<typeof hostedDraftBodyRequest>;
const draftRevision = { ...revision, kind: v.literal('structure'), sourceRevisionId: v.null() };
export const hostedDraftLanguagePage = v.strictObject({
  ...draftRevision,
  occurrenceId: hostedId,
  items: v.pipe(
    v.array(v.strictObject({ language, title, target: hostedTarget, isDefault: v.boolean() })),
    v.maxLength(20),
  ),
  nextCursor: languageCursor,
});
export const hostedDraftLanguageMetadata = v.strictObject({
  ...draftRevision,
  occurrence: v.strictObject({
    ...address,
    position: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
    kind: v.literal('chapter'),
    availability: v.literal('available'),
    title,
    target: hostedTarget,
    chapterRole,
    selectedLanguage: v.exactOptional(v.nullable(language)),
  }),
});
export type HostedDraftLanguageRequest = v.InferOutput<typeof hostedDraftLanguageRequest>;
export type HostedDraftLanguages =
  | v.InferOutput<typeof hostedDraftLanguagePage>
  | v.InferOutput<typeof hostedDraftLanguageMetadata>;

export const hostedRootAppendRequest = v.pipe(
  v.strictObject({
    catalogueId: hostedId,
    body: hostedRootAppend,
    idempotencyKey: hostedKey,
    expectedViewer: hostedOwnerViewer,
  }),
  v.check(({ catalogueId, body }) => hostedChapterFor(catalogueId, body.target)),
);
export type HostedRootAppendRequest = v.InferOutput<typeof hostedRootAppendRequest>;
/** Receipt-only command: never drains an outline or converts a window into an editable tree. */
export interface HostedRootAppendNative {
  appendRootChapter(
    input: HostedRootAppendRequest,
    signal: AbortSignal,
    csrfToken?: string,
  ): Promise<StudioResult<HostedCommandReceipt>>;
}

export const hostedDraftPointInsert = v.strictObject({
  expectedRevisionId: hostedId,
  occurrenceId: hostedId,
  parentId: nullableId,
  beforeOccurrenceId: nullableId,
  title,
  placement: v.variant('kind', [
    v.strictObject({ kind: v.literal('part') }),
    v.strictObject({ kind: v.literal('chapter'), target: hostedTarget }),
  ]),
});
export const hostedDraftPointUpdate = v.strictObject({
  expectedRevisionId: hostedId,
  occurrenceId: hostedId,
  title,
  target: v.nullable(hostedTarget),
});
export const hostedDraftPointRemove = v.strictObject({ expectedRevisionId: hostedId, occurrenceId: hostedId });
export const hostedDraftPointMove = v.strictObject({
  expectedRevisionId: hostedId,
  occurrenceId: hostedId,
  parentId: nullableId,
  beforeOccurrenceId: nullableId,
});
const pointEnvelope = { catalogueId: hostedId, idempotencyKey: hostedKey, expectedViewer: hostedOwnerViewer };
export const hostedDraftPointRequest = v.pipe(
  v.variant('kind', [
    v.strictObject({ ...pointEnvelope, kind: v.literal('insert'), body: hostedDraftPointInsert }),
    v.strictObject({ ...pointEnvelope, kind: v.literal('remove'), body: hostedDraftPointRemove }),
    v.strictObject({ ...pointEnvelope, kind: v.literal('update'), body: hostedDraftPointUpdate }),
    v.strictObject({ ...pointEnvelope, kind: v.literal('move'), body: hostedDraftPointMove }),
  ]),
  v.check((input) => {
    if (input.kind === 'insert' && input.body.placement.kind === 'chapter')
      return hostedChapterFor(input.catalogueId, input.body.placement.target);
    if (input.kind === 'update' && input.body.target) return hostedChapterFor(input.catalogueId, input.body.target);
    return true;
  }),
);
export type HostedDraftPointRequest = v.InferOutput<typeof hostedDraftPointRequest>;
export interface HostedDraftPointNative {
  writeDraftPoint(
    input: HostedDraftPointRequest,
    signal: AbortSignal,
    csrfToken?: string,
  ): Promise<StudioResult<HostedCommandReceipt>>;
}

/** Point publication changes one exact chapter; a first release remains with the release owner. */
const publicationPoint = {
  expectedRevisionId: hostedId,
  expectedPublicationId: hostedId,
  occurrenceId: hostedId,
  target: hostedTarget,
};
export const hostedPublicationPointRequest = v.pipe(
  v.variant('kind', [
    v.strictObject({
      ...pointEnvelope,
      kind: v.literal('publish'),
      body: v.strictObject({
        ...publicationPoint,
        parentId: nullableId,
        beforeOccurrenceId: nullableId,
        selectedAncestors: v.pipe(
          v.array(v.strictObject({ occurrenceId: hostedId, beforeOccurrenceId: nullableId })),
          v.maxLength(15),
        ),
      }),
    }),
    v.strictObject({ ...pointEnvelope, kind: v.literal('replace'), body: v.strictObject(publicationPoint) }),
  ]),
  v.check(({ catalogueId, body }) => hostedChapterFor(catalogueId, body.target)),
);
export type HostedPublicationPointRequest = v.InferOutput<typeof hostedPublicationPointRequest>;
export interface HostedPublicationPointNative extends HostedOutlineWindowNative {
  readMetadata(input: HostedSelection, signal: AbortSignal): Promise<StudioResult<HostedRevision>>;
  writePublicationPoint(
    input: HostedPublicationPointRequest,
    signal: AbortSignal,
    csrfToken?: string,
  ): Promise<StudioResult<HostedCommandReceipt>>;
}

/** Expected viewer metadata is a comparison operand, never an authorization credential. */
export function sameHostedViewer(left: HostedOwnerViewer, right: HostedOwnerViewer): boolean {
  return left.accountId === right.accountId && left.authnEpoch === right.authnEpoch;
}

/** Reads admit the complete bounded tree or fail; redacted slots never become editable empty chapters. */
export interface HostedBookNative {
  reviewGamebook?(
    catalogueId: string,
    selection: v.InferOutput<typeof hostedGamebookReview>,
    signal: AbortSignal,
    expectedViewer: HostedOwnerViewer,
  ): Promise<StudioResult<true>>;
  bindLanguage?(
    catalogueId: string,
    occurrenceId: string,
    input: HostedBindLanguage,
    key: string,
    signal: AbortSignal,
    expectedViewer?: HostedOwnerViewer,
  ): Promise<StudioResult<HostedBook>>;
  listHistory(
    catalogueId: string,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<StudioResult<HostedHistoryPage>>;
  listOwn(
    accountId: string,
    cursor: string | null,
    signal: AbortSignal,
    expected?: HostedOwnerBinding,
  ): Promise<StudioResult<HostedOwnerInventory>>;
  readOwn(
    accountId: string,
    catalogueId: string,
    signal: AbortSignal,
    expectedViewer?: HostedOwnerViewer,
  ): Promise<StudioResult<HostedOwnedBook>>;
  read(input: HostedSelection, signal: AbortSignal): Promise<StudioResult<HostedBook>>;
  create(input: HostedCreate, key: string, signal: AbortSignal): Promise<StudioResult<HostedBook>>;
  revise(
    catalogueId: string,
    input: HostedRevise,
    key: string,
    signal: AbortSignal,
    expectedViewer?: HostedOwnerViewer,
  ): Promise<StudioResult<HostedBook>>;
  publish(
    catalogueId: string,
    input: HostedPublish,
    key: string,
    signal: AbortSignal,
    expectedViewer?: HostedOwnerViewer,
  ): Promise<StudioResult<HostedBook>>;
}

/** Resolve a saved version through its owning source. Only an explicit Post has a Thread. */
export type HostedTargetResolver = (document: BookDocument, signal: AbortSignal) => Promise<StudioResult<HostedTarget>>;
