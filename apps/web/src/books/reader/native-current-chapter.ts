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
import { nativeBookPreference } from './languages';
import { createHostedCatalogueApi, hostedId, type HostedFailure } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative, mapHostedBookNavigation } from './native-mapper';
import { hostedBookViewerSchema } from './native-read';
import { samePublication, type BookChapterAddress } from './source';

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

export type CurrentPlacement = { address: BookChapterAddress; parentOccurrenceId: string | null };
export type CurrentSuccessor =
  | { state: 'end' | 'unavailable' }
  | (CurrentPlacement & { state: 'available'; title: string });
type CurrentChapterResult = HostedFailure | (CurrentPlacement & { state: 'ready'; next: CurrentSuccessor | null });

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
      const { catalogueId, occurrenceId, preference } = data;
      const result = await api.metadata(catalogueId, occurrenceId, {
        kind: 'publication',
        ...nativeBookPreference(preference),
      });
      if (result.state !== 'ready') return result;
      const publication = bookPublicationFromNative(result.value);
      const row = result.value.occurrence;
      if (
        publication?.id !== catalogueId ||
        publication.releaseRevisionId !== data.currentReleaseRevisionId ||
        publication.structureRevisionId !== data.currentStructureRevisionId ||
        row.occurrenceId !== occurrenceId ||
        row.parentId === occurrenceId ||
        row.kind !== 'chapter'
      )
        return { state: 'changed' };
      if (row.availability !== 'available') return { state: 'denied' };
      const selection = bookSelectionFromNative(row, catalogueId);
      if (!selection) return { state: 'changed' };

      let next: CurrentSuccessor | null = null;
      if (data.includeNext) {
        const following = await api.navigate(catalogueId, occurrenceId, {
          kind: 'publication',
          revisionId: data.currentReleaseRevisionId,
          ...nativeBookPreference(preference),
          direction: 'next',
          limit: '1',
        });
        if (following.state !== 'ready') return following;
        const revision = bookPublicationFromNative(following.value);
        if (!revision || !samePublication(revision, publication)) return { state: 'changed' };
        // A concealed first slot stays unavailable. Never skip ahead or infer an end from a sparse page.
        const step = mapHostedBookNavigation(following.value, publication, occurrenceId, preference);
        if (step.state === 'available') {
          const item = following.value.items[0];
          if (
            !item ||
            item.parentId === item.occurrenceId ||
            item.parentId === occurrenceId ||
            item.occurrenceId === row.parentId
          )
            return { state: 'changed' };
          next = { ...step, parentOccurrenceId: item.parentId };
        } else next = step;
      }

      // A previous publication can remain readable after withdrawal. Check the live pointer after resolution.
      const head = await api.catalogue(catalogueId, { kind: 'publication' });
      if (head.state !== 'ready') return head;
      const current = bookPublicationFromNative(head.value);
      if (!current || !samePublication(current, publication)) return { state: 'changed' };
      return {
        state: 'ready',
        address: { kind: 'chapter', publication, selection, ...(preference ? { languagePreference: preference } : {}) },
        parentOccurrenceId: row.parentId,
        next,
      };
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });
