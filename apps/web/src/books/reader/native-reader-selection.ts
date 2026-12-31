import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { createHostedCatalogueApi, hostedId } from './native-api';
import { hostedBookViewerSchema } from './native-read';
import { passageBookmarkChapter } from './passage-bookmarks';
import { checkPassageChapter } from './passage-admission';

const input = v.strictObject({
  chapter: passageBookmarkChapter,
  structureRevisionId: hostedId,
  viewer: hostedBookViewerSchema,
  locale: v.picklist(locales),
});

export type ReaderAccess = 'ready' | 'withheld' | 'unavailable';

// Recheck only the exact published placement. No reading position, selected prose or draft travels to Content.
export const checkReaderSelection = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<ReaderAccess> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return 'withheld';
      const authorization = viewerCredential(request);
      const subject = sessionSubject(request);
      if (carriesSession(request) && !authorization) return 'withheld';
      if (
        data.viewer.kind === 'session'
          ? !authorization || subject !== data.viewer.subject
          : authorization || subject !== undefined
      )
        return 'withheld';
      if (!hasKernelOrigin()) return 'unavailable';
      const api = createHostedCatalogueApi(
        kernelClient(data.locale, authorization ?? undefined),
        authorization,
        request.signal,
      );
      const result = await checkPassageChapter(data.chapter, api);
      if (request.signal.aborted || viewerCredential(request) !== authorization || sessionSubject(request) !== subject)
        return 'withheld';
      if (result.state !== 'ready') return result.state;
      return result.publication.structureRevisionId === data.structureRevisionId ? 'ready' : 'withheld';
    } catch (error) {
      return isPlatformClosedError(error) ? 'withheld' : 'unavailable';
    }
  });
