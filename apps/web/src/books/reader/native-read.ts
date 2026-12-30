import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { documentPhotoAlts } from '@rezics/document';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import {
  DOCUMENT_MEDIA_LIMIT,
  loadDocumentMedia,
  loadManuscriptDocumentMedia,
  type DocumentImagePresentation,
} from '../../threads/document-media';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { createHostedCatalogueApi, hostedBodySchema, hostedId } from './native-api';
import type { ChapterOrder } from './chapter-number';
import { bookLanguagePreferenceSchema } from './address';
import { bookLanguagePreferenceWithinBounds } from './languages';
import { nativeBookRequestWithinBounds, readHostedBook } from './native-mapper';
import {
  BOOK_ANCESTOR_LIMIT,
  BOOK_CONTENTS_LIMIT,
  type BookChapterPage,
  type BookContentsPage,
  type BookDocument,
  type BookReadRequest,
  type BookReadResult,
} from './source';

const selection = v.strictObject({
  occurrenceId: hostedId,
  bodyLanguage: v.exactOptional(
    v.pipe(
      v.string(),
      v.check((value) => bookLanguagePreferenceWithinBounds({ language: value, preferredLanguages: [] })),
    ),
  ),
  body: hostedBodySchema,
});
const publication = v.strictObject({ id: hostedId, structureRevisionId: hostedId, releaseRevisionId: hostedId });
export const nativeBookChapterAddressSchema = v.pipe(
  v.strictObject({
    kind: v.literal('chapter'),
    publication,
    selection,
    languagePreference: v.exactOptional(bookLanguagePreferenceSchema),
  }),
  v.check(
    ({ publication, selection }) => !('documentId' in selection.body) || selection.body.documentId !== publication.id,
  ),
);
const request = v.strictObject({
  around: v.exactOptional(hostedId),
  outlineWindow: v.exactOptional(v.union([v.literal(true), v.literal('last')])),
  address: v.variant('kind', [
    nativeBookChapterAddressSchema,
    v.strictObject({
      kind: v.literal('contents'),
      publication,
      selection: v.nullable(selection),
      languagePreference: v.exactOptional(bookLanguagePreferenceSchema),
      parentOccurrenceId: v.nullable(hostedId),
      cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
    }),
  ]),
  locale: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  limit: v.literal(BOOK_CONTENTS_LIMIT),
  ancestorLimit: v.literal(BOOK_ANCESTOR_LIMIT),
});
const viewer = v.variant('kind', [
  v.strictObject({ kind: v.literal('anonymous') }),
  v.strictObject({ kind: v.literal('session'), subject: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)) }),
]);
export const hostedBookViewerSchema = viewer;
export type HostedBookViewer = v.InferOutput<typeof viewer>;
const input = v.strictObject({
  request,
  viewer,
  publicationTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
  currentReleaseRevisionId: hostedId,
  currentStructureRevisionId: hostedId,
});
type HostedBookReadInput = {
  request: BookReadRequest;
  viewer: HostedBookViewer;
  publicationTitle: string;
  currentReleaseRevisionId: string;
  currentStructureRevisionId: string;
};
/** Renderer callbacks stay in the mounted reader. The wire carries the exact document and admitted image facts. */
type HostedBookWireResult =
  | Exclude<BookReadResult, { state: 'ready' }>
  | {
      state: 'ready';
      page:
        | BookContentsPage
        | (Omit<BookChapterPage, 'body'> &
            ChapterOrder & {
              body: Pick<BookDocument, 'document'> & { images?: readonly DocumentImagePresentation[] };
            });
    };

/** A private BFF observation. Expected browser identity can only narrow the actually prepared viewer. */
export const readNativeHostedBook = createServerFn({ method: 'GET' })
  .validator((value: unknown): HostedBookReadInput => v.parse(input, value))
  .handler(async ({ data }): Promise<HostedBookWireResult> => {
    const incoming = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(incoming, 'private, no-store');
    try {
      if (!nativeBookRequestWithinBounds(data.request)) return { state: 'unavailable' };
      if (await prepareSession(incoming, env as Partial<SessionEnv>)) return { state: 'denied' };
      const authorization = viewerCredential(incoming);
      const subject = sessionSubject(incoming);
      if (carriesSession(incoming) && !authorization) return { state: 'unavailable' };
      if (data.viewer.kind === 'session') {
        if (!authorization || subject !== data.viewer.subject) return { state: 'denied' };
      } else if (authorization || subject !== undefined) return { state: 'denied' };
      // Hosted reading never enters kernelClient's development fixture transport.
      if (!hasKernelOrigin()) return { state: 'unavailable' };
      const client = kernelClient(data.request.locale, authorization ?? undefined);
      let chapterImages: readonly DocumentImagePresentation[] = [];
      const result = await readHostedBook(
        createHostedCatalogueApi(client, authorization, incoming.signal),
        data.request,
        data.publicationTitle,
        incoming.signal,
        () => !incoming.signal.aborted,
        {
          releaseRevisionId: data.currentReleaseRevisionId,
          structureRevisionId: data.currentStructureRevisionId,
        },
        async (document, target) => {
          // The validated Text profile excludes images and extensions with uploads.
          if (document.profile === 'text') return;
          const ids = [...documentPhotoAlts(document.doc, true).keys()]
            .filter((id) => v.is(hostedId, id))
            .slice(0, DOCUMENT_MEDIA_LIMIT);
          if (!ids.length) return;
          const media =
            'documentId' in target
              ? await loadManuscriptDocumentMedia(client, ids, target, authorization, incoming.signal)
              : await loadDocumentMedia(client, ids, authorization, incoming.signal);
          const containerId = 'documentId' in target ? target.catalogueId : target.threadId;
          if (media.kind === 'ready')
            chapterImages = [...media.images.values()].filter((image) => image.containerId === containerId);
        },
      );
      if (
        result.state === 'ready' &&
        (result.page.currentReleaseRevisionId !== data.currentReleaseRevisionId ||
          result.page.currentStructureRevisionId !== data.currentStructureRevisionId)
      )
        return { state: 'changed' };
      if (result.state === 'ready') {
        if (result.page.kind === 'chapter')
          return {
            state: 'ready',
            page: {
              ...result.page,
              body: {
                document: result.page.body.document,
                ...(chapterImages.length ? { images: chapterImages } : {}),
              },
            },
          };
        return { state: 'ready', page: result.page };
      }
      return result;
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });
