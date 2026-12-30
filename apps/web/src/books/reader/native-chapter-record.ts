import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { findReaderChapter, type ChapterRecordInput, type ChapterRecordResult } from './chapter-record';
import { nativeBookSelection } from './languages';
import { createHostedCatalogueApi, hostedId } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative } from './native-mapper';
import { hostedBookViewerSchema, nativeBookChapterAddressSchema, type HostedBookViewer } from './native-read';
import { samePublication, sameSelection } from './source';

const input = v.strictObject({
  address: nativeBookChapterAddressSchema,
  subjectId: v.nullable(hostedId),
  chapter: v.nullable(v.pipe(v.number(), v.safeInteger(), v.minValue(1))),
  workReturn: v.nullable(v.pipe(v.string(), v.maxLength(32768))),
  cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
  locale: v.picklist(locales),
  viewer: hostedBookViewerSchema,
});
const unavailable = { state: 'unavailable' } as const;

export const resolveReaderChapter = createServerFn({ method: 'POST' })
  .validator((value: unknown): ChapterRecordInput & { viewer: HostedBookViewer } => v.parse(input, value))
  .handler(async ({ data }): Promise<ChapterRecordResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return unavailable;
      const authorization = viewerCredential(request);
      const viewer = sessionSubject(request);
      if (carriesSession(request) && !authorization) return unavailable;
      if (
        data.viewer.kind === 'session'
          ? !authorization || viewer !== data.viewer.subject
          : authorization || viewer !== undefined
      )
        return unavailable;
      if (!hasKernelOrigin()) return unavailable;
      if (!data.subjectId && !data.workReturn) return { state: 'unlinked' };
      const client = kernelClient(data.locale, authorization ?? undefined);
      const { signal } = request;
      const { publication, selection } = data.address;
      if (!publication.releaseRevisionId) return unavailable;

      // Accepted readings may cite a historical release. Check the exact body under today's access rules.
      const current = await createHostedCatalogueApi(client, authorization, signal).metadata(
        publication.id,
        selection.occurrenceId,
        { kind: 'publication', revisionId: publication.releaseRevisionId, ...nativeBookSelection(selection) },
      );
      if (current.state !== 'ready') return unavailable;
      const admitted = bookPublicationFromNative(current.value);
      if (
        !admitted ||
        !samePublication(publication, admitted) ||
        !sameSelection(selection, bookSelectionFromNative(current.value.occurrence, publication.id))
      )
        return unavailable;
      signal.throwIfAborted();
      return await findReaderChapter(client, data, signal);
    } catch {
      return unavailable;
    }
  });
