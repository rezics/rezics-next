import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { loadSubject, subjectUrlForView } from '../../subject/load-subject';
import { threadLocation } from '../../threads/thread-href';
import { readHostedDiscovery } from './discovery';
import { createHostedCatalogueApi, hostedId } from './native-api';
import { nativeBookSelection } from './languages';
import { bookPublicationFromNative, bookSelectionFromNative } from './native-mapper';
import { hostedBookViewerSchema, nativeBookChapterAddressSchema } from './native-read';
import { samePublication, sameSelection } from './source';

const cursor = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096)));
const input = v.pipe(
  v.strictObject({
    address: nativeBookChapterAddressSchema,
    subjectId: v.nullable(hostedId),
    cursor,
    locale: v.picklist(locales),
    viewer: hostedBookViewerSchema,
  }),
  v.check((data) => data.subjectId !== null || (data.cursor === null && 'postId' in data.address.selection.body)),
);
const postLocation = v.strictObject({ cursor });
const literaryTypes = new Set<string>(BOOK_CATALOGUE_TYPES);
const unavailable = { state: 'unavailable' } as const;
type DiscussionResult = typeof unavailable | { state: 'ready'; href: string };

/** Resolve navigation on explicit activation using current native disclosure of the selected body. */
export const resolveNativeHostedBookDiscussion = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<DiscussionResult> => {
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
      const client = kernelClient(data.locale, authorization ?? undefined);
      const { signal } = request;
      const { publication, selection } = data.address;
      let workHref: string | undefined;
      if (data.subjectId !== null) {
        const discovery = await readHostedDiscovery(
          client,
          authorization,
          data.subjectId,
          data.cursor ?? undefined,
          signal,
        );
        if (
          discovery.state !== 'ready' ||
          !discovery.value.items.some(
            (item) =>
              item.catalogueId === publication.id &&
              item.revisionId === publication.releaseRevisionId &&
              item.sourceRevisionId === publication.structureRevisionId,
          )
        )
          return unavailable;
        signal.throwIfAborted();
        const subject = await loadSubject(client, data.subjectId, data.locale, signal);
        if (
          subject.kind !== 'subject' ||
          subject.value.id !== data.subjectId ||
          !(
            literaryTypes.has(subject.value.subject.type) ||
            subject.value.read.summary?.types.some((type) => literaryTypes.has(type))
          )
        )
          return unavailable;
        workHref = subjectUrlForView(subject.value, 'discussion');
      }
      const api = createHostedCatalogueApi(client, authorization, signal);
      // Omitting revisionId reads the still-current publication. The exact target selectors check fresh Content Access.
      const current = await api.metadata(publication.id, selection.occurrenceId, {
        kind: 'publication',
        ...nativeBookSelection(selection),
      });
      if (current.state !== 'ready' || current.value.occurrence.availability !== 'available') return unavailable;
      const admittedPublication = bookPublicationFromNative(current.value);
      if (
        !admittedPublication ||
        !samePublication(publication, admittedPublication) ||
        !sameSelection(selection, bookSelectionFromNative(current.value.occurrence, publication.id))
      )
        return unavailable;
      signal.throwIfAborted();
      if (workHref) return { state: 'ready', href: workHref };

      const row = current.value.occurrence;
      if (row.kind !== 'chapter' || !('postId' in row.target)) return unavailable;
      // Book consent can disclose the pinned revision while the source conversation stays private.
      const { threadId, postId } = row.target;
      const location = await client
        .threads({ id: threadId })
        .posts({ postId })
        .location.get({
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { signal, cache: 'no-store', redirect: 'manual' },
        });
      signal.throwIfAborted();
      if (location.status !== 200 || location.error || !v.is(postLocation, location.data)) return unavailable;
      // The Thread reader resolves its own viewer-bound cursor on arrival.
      return { state: 'ready', href: threadLocation(data.locale, { id: threadId }, undefined, postId) };
    } catch {
      return unavailable;
    }
  });
