import type { PassageBookmarkTransport } from '../../../books/reader/account-passage-bookmarks';
import {
  passageBookmarkList,
  readEditionPassageBookmarks,
  samePassageChapter,
  type PassageBookmark,
  type PassageBookmarkChapter,
} from '../../../books/reader/passage-bookmarks';
import { fromPlainText } from '@rezics/document';
import {
  createIllustrativeBookBody,
  type createIllustrativeHostedBook,
} from '../../../books/reader/illustrative-source';
import { readHostedBook } from '../../../books/reader/native-mapper';
import type { HostedBookSource } from '../../../books/reader/source';

export const storyReader = 'ac000000-0000-7000-8000-000000000011';

export function storyPassageBookmarks(unavailable: boolean, interrupt = false): PassageBookmarkTransport {
  let rows: PassageBookmark[] = [];
  let next = 0;
  let waiting: string | null = null;
  const observe = (chapter: PassageBookmarkChapter) => ({
    state: 'ready' as const,
    ...passageBookmarkList(readEditionPassageBookmarks({ state: 'ready', rows }, chapter)!, chapter),
    csrfToken: 'story-csrf-token',
  });
  return {
    async resolve({ data: { chapter, id }, signal }) {
      signal.throwIfAborted();
      const row = readEditionPassageBookmarks({ state: 'ready', rows }, chapter)?.find((row) => row.id === id);
      return row && !unavailable ? { state: 'ready', address: row.address } : { state: 'withheld' };
    },
    async read({ data: { chapter }, signal }) {
      signal?.throwIfAborted();
      return unavailable ? { state: 'unavailable' } : observe(chapter);
    },
    async write({ data: { command, chapter, key }, signal }) {
      signal?.throwIfAborted();
      if (unavailable) return { state: 'rejected' };
      if (waiting) {
        if (waiting !== JSON.stringify([key, command, chapter])) return { state: 'rejected' };
        waiting = null;
        return { state: 'ready', observation: observe(chapter) };
      }
      if (command.kind === 'save') {
        if (
          rows.some(
            ({ address }) =>
              samePassageChapter(chapter, address) && address.documentPosition.blockId === command.position.blockId,
          )
        )
          return { state: 'ready', observation: observe(chapter) };
        if (rows.length === 32) return { state: 'limit', observation: observe(chapter) };
        rows = [
          {
            id: 'ac000000-0000-7000-8000-' + String(++next).padStart(12, '0'),
            name: command.name,
            address: { ...chapter, documentPosition: command.position },
          },
          ...rows,
        ];
        if (interrupt) {
          interrupt = false;
          waiting = JSON.stringify([key, command, chapter]);
          return { state: 'uncertain' };
        }
      } else {
        rows = rows.filter((row) => row.id !== command.id);
      }
      return { state: 'ready', observation: observe(chapter) };
    },
  };
}

export function translatedChapterSource(
  book: ReturnType<typeof createIllustrativeHostedBook>,
  mode: 'complete' | 'recover' | 'paged' | 'interrupted',
): HostedBookSource {
  const language = 'fr';
  const title = 'Les volets de l’observatoire';
  const translated = Promise.all([book.chapter(), book.ready]).then(async ([first, { api }]) => {
    const text = 'Mireille a ouvert les volets de l’observatoire. Un trait de lumière a traversé le carnet.';
    const { exact, exactDocument } = await createIllustrativeBookBody(
      fromPlainText(text),
      'ac000000-0000-7000-8000-000000000012',
      'ac000000-0000-7000-8000-000000000013',
    );
    const address = { ...first, selection: { ...first.selection, body: exact, bodyLanguage: language } };
    return { api, first, address, exactDocument };
  });
  let fail = mode === 'recover' || mode === 'paged';
  return {
    ...book.source,
    async read(request, signal) {
      if (request.address.kind !== 'chapter' || request.address.selection.bodyLanguage !== language)
        return book.source.read(request, signal);
      const observed = book.source.getSnapshot();
      const { api, address, exactDocument } = await translated;
      const translatedApi = {
        ...api,
        body: async (id: string, occurrence: string, query: Parameters<typeof api.resolve>[2]) => {
          if (query.targetDocumentId !== undefined) return { state: 'not-found' as const };
          const original = await api.resolve(id, occurrence, query);
          if (original.state !== 'ready') return original;
          const selected = address.selection.body;
          if (
            id !== address.publication.id ||
            query.revisionId !== address.publication.releaseRevisionId ||
            occurrence !== address.selection.occurrenceId ||
            query.language !== language ||
            query.targetPostId !== selected.postId ||
            query.targetRevisionId !== selected.revisionId ||
            query.targetSha256 !== selected.sha256 ||
            original.value.occurrence.availability !== 'available' ||
            original.value.occurrence.kind !== 'chapter' ||
            !('threadId' in original.value.occurrence.target)
          )
            return { state: 'not-found' as const };
          return {
            state: 'ready' as const,
            value: {
              ...original.value,
              selectedLanguage: language,
              occurrence: {
                ...original.value.occurrence,
                title,
                selectedLanguage: language,
                target: { ...selected, threadId: original.value.occurrence.target.threadId },
              },
              document: exactDocument,
            },
          };
        },
      };
      return readHostedBook(
        translatedApi,
        request,
        'The keeper of the eastern sky',
        signal,
        () => observed === book.source.getSnapshot(),
      );
    },
    languages: {
      async list(chapter, cursor, signal) {
        const { first, address } = await translated;
        signal.throwIfAborted();
        if (mode === 'paged') {
          const nextCursor = 'illustrative:translations/+page=2';
          if (cursor === null) return { state: 'ready', value: { choices: [], nextCursor } };
          if (cursor !== nextCursor) return { state: 'unavailable' };
        }
        if (fail) {
          fail = false;
          return { state: 'unavailable' };
        }
        const choices =
          chapter.selection.occurrenceId === first.selection.occurrenceId
            ? [{ language, title, selection: address.selection }]
            : [];
        return { state: 'ready', value: { choices, nextCursor: null } };
      },
      async select(chapter, preference, signal) {
        const { first, address } = await translated;
        signal.throwIfAborted();
        if (chapter.selection.occurrenceId !== first.selection.occurrenceId) return { state: 'not-found' };
        if (preference.language === language) return { state: 'ready', value: { address, language, title } };
        return { state: 'ready', value: { address: first, language: null, title: 'Dawn / 黎明' } };
      },
    },
  };
}
