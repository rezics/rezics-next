import type { Locale } from '../paraglide/runtime';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { savedEditions, saveStatus, type SavesTransport } from './saved-editions';
import { readingAnchors } from './reading-anchors';
import { freeReadingHref } from './reading-address';
import type { BookLanguagePreference } from '../books/reader/languages';
import { isSavePage, isSaveReceipt } from '@rezics/narrata';
import * as v from 'valibot';
import {
  chapterProgram,
  chapterData,
  languagePage,
  narrataApiPrefix,
  ReaderFailure,
  type GamebookSource,
  type ReaderScope,
  type SaveRequest,
} from './contract';

export type Viewer = { subject: string; csrfToken: string };
function storyAnchor(subject: string, catalogueId: string, releaseId: string) {
  return ['rezics.story', subject, catalogueId, releaseId].join('/');
}
function transport(
  base: string,
  locale: Locale,
  viewer: Viewer | undefined,
  signal: AbortSignal,
  onDenied?: () => void,
) {
  return async function request(
    action: string,
    params: Record<string, string>,
    command?: SaveRequest,
    reading = signal,
  ): Promise<unknown> {
    if (
      !viewer &&
      (action === 'progress' || action === 'hints' || action === 'saves' || action === 'progress-state' || command)
    )
      throw new ReaderFailure('denied');
    try {
      const response = await fetch(base + action + '?' + new URLSearchParams({ locale, ...params }), {
        method: command ? 'PUT' : 'GET',
        headers: {
          ...(viewer && { 'x-rezics-reader': viewer.subject }),
          ...(viewer && command && { 'x-csrf-token': viewer.csrfToken, 'content-type': 'application/json' }),
        },
        ...(command && { body: JSON.stringify(command) }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([signal, reading, AbortSignal.timeout(20000)]),
      });
      if (response.status === 409) {
        const replay: unknown = await response.json().catch(() => null);
        throw new ReaderFailure('conflict', v.is(v.object({ applied: v.literal(true) }), replay));
      }
      if (response.status === 410 || response.status === 422) throw new ReaderFailure('conflict');
      if (response.status === 413) throw new ReaderFailure('limit');
      if ([401, 403, 404].includes(response.status)) {
        if (response.status !== 404 || action === 'progress' || action === 'progress-state' || action === 'hints')
          onDenied?.();
        throw new ReaderFailure('denied');
      }
      if (response.status === 400) throw new ReaderFailure('unavailable');
      if (!response.ok)
        throw new ReaderFailure(
          command ? 'uncertain' : 'unavailable',
          false,
          parseRetryAfterDeadline(response.headers.get('retry-after'), Date.now()) ??
            (response.status === 429 ? Date.now() + 30_000 : undefined),
        );
      return await response.json();
    } catch (error) {
      if (error instanceof ReaderFailure) throw error;
      throw new ReaderFailure(command ? 'uncertain' : 'unavailable');
    }
  };
}
export function savedStories(viewer: Viewer, locale: Locale, preview: boolean): SavesTransport {
  return {
    async list(before, signal) {
      const request = transport(narrataApiPrefix, locale, viewer, signal);
      return v.parse(
        savedEditions,
        await request('saves', { ...(before && { before }), ...(preview && { preview: '1' }) }),
      );
    },
    async status({ catalogueId, releaseId }, signal) {
      const request = transport(narrataApiPrefix + catalogueId + '/' + releaseId + '/', locale, viewer, signal);
      return v.parse(saveStatus, await request('progress-state', {}));
    },
    async trash({ catalogueId, releaseId, generation, revision }, key, signal) {
      const request = transport(narrataApiPrefix + catalogueId + '/' + releaseId + '/', locale, viewer, signal);
      const result = await request(
        'trash',
        {},
        { key, input: { generation, expectedRevision: revision, change: { kind: 'trash' } } },
      );
      if (!isSaveReceipt(result) || result.revision !== 0 || result.generation <= generation)
        throw new ReaderFailure('uncertain');
      try {
        readingAnchors(window.localStorage, storyAnchor(viewer.subject, catalogueId, releaseId), generation).erase();
      } catch {
        // An unavailable local reading anchor cannot match the new generation.
      }
    },
  };
}
export function narrataReaderClient(
  scope: ReaderScope,
  viewer: Viewer | undefined,
  signal: AbortSignal,
  onDenied?: () => void,
): GamebookSource {
  const { catalogueId, release, locale } = scope;
  const base = narrataApiPrefix + catalogueId + '/' + release + '/';
  const request = transport(base, locale, viewer, signal, onDenied);
  function load(
    action: 'chapter' | 'program',
    occurrence: string,
    preference?: BookLanguagePreference,
    reading?: AbortSignal,
  ) {
    return request(
      action,
      {
        occurrence,
        ...(preference?.language && { language: preference.language }),
        ...(preference?.preferredLanguages.length && { preferred: preference.preferredLanguages.join(',') }),
      },
      undefined,
      reading,
    );
  }
  function admitted<T extends { occurrenceId: string; href: string }>(occurrence: string, resource: T) {
    if (
      resource.occurrenceId !== occurrence ||
      !resource.href.startsWith('/' + locale + '/books/' + catalogueId + '/read?')
    )
      throw new ReaderFailure('unavailable');
    return { ...resource, href: freeReadingHref(scope, resource.href) };
  }
  return {
    anchorKey: storyAnchor(viewer?.subject ?? 'trial', catalogueId, release),
    async chapter(occurrence, preference) {
      return admitted(occurrence, v.parse(chapterData, await load('chapter', occurrence, preference)));
    },
    async program(occurrence, preference, reading) {
      return admitted(occurrence, v.parse(chapterProgram, await load('program', occurrence, preference, reading)));
    },
    async languages(occurrence, cursor) {
      return v.parse(languagePage, await request('languages', { occurrence, ...(cursor && { cursor }) }));
    },
    async read(step, reading) {
      const data = await request('progress', step === undefined ? {} : { step: String(step) }, undefined, reading);
      if (!isSavePage(data, step)) throw new ReaderFailure('unavailable');
      return data;
    },
    ...(viewer && {
      async status(reading: AbortSignal) {
        return v.parse(saveStatus, await request('progress-state', {}, undefined, reading));
      },
    }),
    async hints(keys, generation, revision, reading) {
      const response = await request(
        'hints',
        { keys: keys.join(','), generation: String(generation), revision: String(revision) },
        undefined,
        reading,
      );
      return v.parse(v.object({ chosen: v.pipe(v.array(v.string()), v.maxLength(keys.length)) }), response).chosen;
    },
    async save(command) {
      const data = await request('progress', {}, command);
      if (!isSavePage(data)) throw new ReaderFailure('uncertain');
      return data;
    },
  };
}
