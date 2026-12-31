import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader } from '../../session/expected-reader';
import { readVisualNovelGenre } from '../../subject/game-genre';
import { gameWork } from '../playlog';
import { PERSONAL_SHELF_PAGE_LIMIT, presentShelfEntries, readEntryPage } from '../shelf/entries-read';
import { nameLibraryPage } from '../shelf/shelf-page-labels';
import { SHELF_CURSOR_MAX_LENGTH } from '../shelf/shelf-params';

const selection = v.strictObject({
  viewer: v.pipe(v.string(), v.uuid()),
  cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(SHELF_CURSOR_MAX_LENGTH))),
});

/** Resolve the reviewed target on every visit. A retired genre or stale cursor never opens all games. */
export const loadVisualNovelShelf = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(selection, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
      expectedReader: data.viewer,
      expectedCredential: request.headers.get('x-csrf-token') ?? '',
    });
    if (!authorization) throw new Error('Library reader changed');
    const locale = requestLocale(request) ?? 'en';
    const client = kernelClient(locale);
    const genre = await readVisualNovelGenre(client);
    if (!genre) throw new Error('Visual novel genre is unavailable');
    const page = await readEntryPage(
      client,
      authorization,
      data.cursor,
      undefined,
      PERSONAL_SHELF_PAGE_LIMIT,
      { orderBy: 'lastActivity', direction: 'desc' },
      gameWork,
      { genre: genre.id },
    );
    const entries = presentShelfEntries(page.libraryEntries);
    if (
      page.next === data.cursor ||
      entries.length > PERSONAL_SHELF_PAGE_LIMIT ||
      entries.some(
        (entry) =>
          entry.subject?.id !== entry.subjectId ||
          entry.subject?.type !== gameWork ||
          !entry.facts?.['schema:genre']?.some((fact) => fact.kind === 'item' && fact.id === genre.id),
      )
    )
      throw new Error('Unexpected game shelf');
    const view = await nameLibraryPage({ signedIn: true, type: gameWork, entries, next: page.next }, locale);
    if (!view.signedIn || !view.gameScope) throw new Error('Game profile unavailable');
    return { entries: view.entries, scope: view.gameScope, next: view.next };
  });
