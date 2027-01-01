import { useLocation } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useReaderVisit } from '../../reader/lifetime/index';
import { useWorkspaceAdmission } from '../../session/reader';
import { useSession } from '../../session/query';
import { LibraryPageStatus, LibrarySignInLink } from '../page-status';
import type { ReviewPort } from './contract';
import { SeriesReviewer } from './view';

const operations = [
  'library_entry.list',
  'copy.list',
  'progress_session.list',
  'collection.list',
  'collection.create',
  'collection_member.create',
] as const;

export function SeriesReviewPage() {
  const locale = getLocale();
  const address = useLocation({ select: (location) => location.publicHref });
  const visit = useReaderVisit(address, locale, getLocale);
  const session = useSession();
  const { store, value, exposure } = useWorkspaceAdmission(operations);
  const viewer = value.subject;
  const credential = session.csrfToken;
  const permitted =
    store.allowed('library_entry.list') && store.allowed('copy.list') && store.allowed('progress_session.list');
  if (!viewer || !credential || session.state !== 'signed-in' || viewer !== session.subject || !permitted)
    return (
      <LibraryPageStatus title={m.series_review_title()}>
        {session.state === 'signed-out' ? (
          <>
            <p>{m.series_review_sign_in()}</p>
            <LibrarySignInLink pathname={'/' + locale + '/collections?view=series'} />
          </>
        ) : (
          <p role="status">
            {session.state === 'unknown' || (viewer && exposure.isPending)
              ? m.access_loading()
              : m.library_dynamic_unavailable()}
          </p>
        )}
      </LibraryPageStatus>
    );
  const headers = { 'X-CSRF-Token': credential };
  const current = () =>
    visit.current() && store.read() === value && store.headers(viewer)?.['x-csrf-token'] === credential;
  const canAdd = () => current() && store.allowed('collection.list') && store.allowed('collection_member.create');
  const port: ReviewPort = {
    current,
    async check(proposal, signal, cursor) {
      const { checkSeriesProposal } = await import('./server');
      if (!current()) throw new Error('Library reader changed');
      const review = await checkSeriesProposal({
        headers,
        signal,
        data: { viewer, proposal, includeQueue: !cursor && canAdd(), ...(cursor && { cursor }) },
      });
      if (!current()) throw new Error('Library reader changed');
      if ('kind' in review) return review;
      if (!canAdd() || (review.queue?.revision === 0 && !store.allowed('collection.create')))
        return { ...review, queue: null };
      return review;
    },
    async add(selection) {
      const { addSeriesChoice } = await import('./server');
      if (!canAdd() || (!selection.queue.revision && !store.allowed('collection.create'))) return { kind: 'changed' };
      return addSeriesChoice({ headers, data: { viewer, ...selection } });
    },
  };
  return (
    <SeriesReviewer
      key={JSON.stringify([address, locale, value.observation?.id, value.viewer, value.dispatch])}
      port={port}
    />
  );
}
