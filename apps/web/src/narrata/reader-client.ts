import type { BookLanguagePreference } from '../books/reader/languages';
import { isSavePage } from '@rezics/narrata';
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
export function narrataReaderClient(
  { catalogueId, release, locale }: ReaderScope,
  viewer: Viewer | undefined,
  signal: AbortSignal,
): GamebookSource {
  const base = narrataApiPrefix + catalogueId + '/' + release + '/';
  async function request(
    action: string,
    params: Record<string, string>,
    command?: SaveRequest,
    reading = signal,
  ): Promise<unknown> {
    if (!viewer && (action === 'progress' || action === 'hints')) throw new ReaderFailure('denied');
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
      if ([401, 403, 404].includes(response.status)) throw new ReaderFailure('denied');
      if (response.status === 400) throw new ReaderFailure('unavailable');
      if (!response.ok) throw new ReaderFailure(command ? 'uncertain' : 'unavailable');
      return await response.json();
    } catch (error) {
      if (error instanceof ReaderFailure) throw error;
      throw new ReaderFailure(command ? 'uncertain' : 'unavailable');
    }
  }
  async function load(action: 'chapter' | 'program', occurrence: string, preference?: BookLanguagePreference) {
    const data = await request(action, {
      occurrence,
      ...(preference?.language && { language: preference.language }),
      ...(preference?.preferredLanguages.length && { preferred: preference.preferredLanguages.join(',') }),
    });
    const resource = v.parse(v.object({ occurrenceId: v.string(), href: v.string() }), data);
    if (
      resource.occurrenceId !== occurrence ||
      !resource.href.startsWith('/' + locale + '/books/' + catalogueId + '/read?')
    )
      throw new ReaderFailure('unavailable');
    return data;
  }
  return {
    anchorKey: ['rezics.story', viewer?.subject ?? 'trial', catalogueId, release].join('/'),
    async chapter(occurrence, preference) {
      return v.parse(chapterData, await load('chapter', occurrence, preference));
    },
    async program(occurrence, preference) {
      return v.parse(chapterProgram, await load('program', occurrence, preference));
    },
    async languages(occurrence, cursor) {
      return v.parse(languagePage, await request('languages', { occurrence, ...(cursor && { cursor }) }));
    },
    async read(step) {
      const data = await request('progress', step === undefined ? {} : { step: String(step) });
      if (!isSavePage(data, step)) throw new ReaderFailure('unavailable');
      return data;
    },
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
