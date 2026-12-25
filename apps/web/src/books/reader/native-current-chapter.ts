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
import { bookLanguagePreferenceSchema } from './address';
import { createHostedCatalogueApi, hostedId } from './native-api';
import { hostedBookViewerSchema } from './native-read';
import { readCurrentPlacement, type CurrentChapterResult } from './current-placement';
export type { CurrentPlacement, CurrentSuccessor } from './current-placement';

const input = v.strictObject({
  catalogueId: hostedId,
  occurrenceId: hostedId,
  currentReleaseRevisionId: hostedId,
  currentStructureRevisionId: hostedId,
  includeNext: v.boolean(),
  preference: v.exactOptional(bookLanguagePreferenceSchema),
  locale: v.picklist(locales),
  viewer: hostedBookViewerSchema,
});

/** Resolve one stable placement at the public head. The old chapter's body and location are never inputs. */
export const resolveCurrentChapter = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<CurrentChapterResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
      const authorization = viewerCredential(request);
      const subject = sessionSubject(request);
      if (carriesSession(request) && !authorization) return { state: 'unavailable' };
      if (
        data.viewer.kind === 'session'
          ? !authorization || subject !== data.viewer.subject
          : authorization || subject !== undefined
      )
        return { state: 'denied' };
      if (!hasKernelOrigin()) return { state: 'unavailable' };
      const api = createHostedCatalogueApi(
        kernelClient(data.locale, authorization ?? undefined),
        authorization,
        request.signal,
      );
      return await readCurrentPlacement(api, {
        ...data,
        expected: { release: data.currentReleaseRevisionId, structure: data.currentStructureRevisionId },
      });
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });
