import { isSavePage, isSaveReceipt } from '@rezics/narrata';
import * as v from 'valibot';
import {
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
  async function request(action: string, params: Record<string, string>, command?: SaveRequest): Promise<unknown> {
    if (!viewer && action === 'progress') throw new ReaderFailure('denied');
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
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (response.status === 409 || response.status === 410 || response.status === 422)
        throw new ReaderFailure('conflict');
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
  return {
    async chapter(occurrence, preference) {
      const chapter = v.parse(
        chapterData,
        await request('chapter', {
          occurrence,
          ...(preference?.language && { language: preference.language }),
          ...(preference?.preferredLanguages.length && { preferred: preference.preferredLanguages.join(',') }),
        }),
      );
      if (
        chapter.occurrenceId !== occurrence ||
        !chapter.href.startsWith('/' + locale + '/books/' + catalogueId + '/read?')
      )
        throw new ReaderFailure('unavailable');
      return chapter;
    },
    async languages(occurrence, cursor) {
      return v.parse(languagePage, await request('languages', { occurrence, ...(cursor && { cursor }) }));
    },
    async read(step) {
      const data = await request('progress', step === undefined ? {} : { step: String(step) });
      if (!isSavePage(data, step)) throw new ReaderFailure('unavailable');
      return data;
    },
    async save(command) {
      const data = await request('progress', {}, command);
      if (
        !isSaveReceipt(data) ||
        data.generation !== command.input.generation ||
        data.revision !== command.input.expectedRevision + 1
      )
        throw new ReaderFailure('uncertain');
      return data;
    },
  };
}
