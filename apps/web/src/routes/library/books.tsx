import { createFileRoute, notFound } from '@tanstack/react-router';
import { prepareExposure } from '../../kernel/exposure';
import { useLibraryApplication, useLibraryWorkspaceAdmission, useSession } from '../../library/application';
import { LibraryPageStatus, LibrarySignInLink } from '../../library/page-status';
import { ReadingShelf } from '../../library/reading-shelf/view';
import { shelfBooksHref, type ShelfChoice, type ShelfPort } from '../../library/reading-shelf/contract';
import { loadBookWindow, saveBookChoice } from '../../library/reading-shelf/server';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/books')({
  beforeLoad: async ({ context }) => {
    await prepareExposure(context.queryClient);
  },
  validateSearch({ view, subjectId }: Record<string, unknown>): ShelfChoice {
    if (view === 'next' && subjectId === undefined) return { view };
    if (
      (view !== undefined && view !== 'books') ||
      (subjectId !== undefined &&
        (typeof subjectId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(subjectId)))
    )
      throw notFound();
    return { view: 'books', ...(subjectId && { subjectId }) };
  },
  head: ({ match }) =>
    pageHead({ title: m.library_books_books(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: BookLibrary,
});

const operations = [
  'library_entry.list',
  'library_entry.get',
  'library_entry.put',
  'library_entry.delete',
  'copy.list',
  'progress_session.list',
  'collection.list',
  'collection.create',
  'collection_member.list',
  'collection_member.create',
  'collection_member.move',
  'collection_member.delete',
] as const;

function BookLibrary() {
  const choice = Route.useSearch();
  const locale = getLocale();
  const session = useSession();
  const location = useLibraryApplication().useReaderAddress(null, undefined, locale);
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const viewer = value.subject;
  const credential = session.csrfToken;
  const address = shelfBooksHref(locale, choice);
  const permitted =
    choice.view === 'next'
      ? store.allowed('collection.list') && store.allowed('collection_member.list')
      : store.allowed('library_entry.list') &&
        (choice.subjectId ? store.allowed('library_entry.get') : store.allowed('collection.list'));
  if (!viewer || !credential || session.state !== 'signed-in' || viewer !== session.subject || !permitted)
    return (
      <LibraryPageStatus title={m.library_books_books()} locale={locale}>
        {session.state === 'signed-out' ? (
          <LibrarySignInLink pathname={address} />
        ) : (
          <p role="status">
            {session.state === 'unknown' ? m.library_dynamic_retry_pending() : m.library_dynamic_unavailable()}
          </p>
        )}
      </LibraryPageStatus>
    );
  const current = () =>
    location.isCurrent() && store.read() === value && store.headers(viewer)?.['x-csrf-token'] === credential;
  const headers = { 'X-CSRF-Token': credential };
  const port: ShelfPort = {
    current,
    can: (action) =>
      current() &&
      (action !== 'add' || store.allowed('collection.list')) &&
      store.allowed(
        (
          {
            plan: 'library_entry.put',
            clear: 'library_entry.delete',
            add: 'collection_member.create',
            move: 'collection_member.move',
            remove: 'collection_member.delete',
          } as const
        )[action],
      ),
    load: async (cursor, signal) => {
      if (!current()) throw new Error('Library reader changed');
      const page = await loadBookWindow({
        headers,
        signal,
        data: { viewer, selection: { ...choice, ...(cursor && { cursor }) } },
      });
      if (!current()) throw new Error('Library reader changed');
      if (page.view === 'books' && page.queueRevision === 0 && !store.allowed('collection.create'))
        page.queueRevision = null;
      return page;
    },
    send: async (change) =>
      current() &&
      port.can(change.action) &&
      (change.action !== 'add' || change.revision !== 0 || store.allowed('collection.create'))
        ? saveBookChoice({ headers, data: { viewer, change } })
        : 'changed',
  };
  return (
    <ReadingShelf
      key={JSON.stringify([address, location.key, value.viewer, value.observation?.id, value.dispatch])}
      choice={choice}
      port={port}
    />
  );
}
