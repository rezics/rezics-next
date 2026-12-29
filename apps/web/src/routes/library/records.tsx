import { createFileRoute } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { validateRecordSelection } from '../../library/record-selection';
import { RecordEntries, RecordOwnerLink } from '../../library/record-entries';
import { recordHref, RecordKinds, RecordFilters } from '../../library/record-links';
import { LibrarySignInLink } from '../../library/page-status';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserObservation } from '../../reader/lifetime/index';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';

const LikeRecords = lazy(async () => ({ default: (await import('../../threads/like-records')).LikeRecords }));
const RatingRecords = lazy(async () => ({ default: (await import('../../ratings/records')).RatingRecords }));
const SavedRecords = lazy(async () => ({ default: (await import('../../library/saved-records')).SavedRecords }));

export const Route = createFileRoute('/library/records')({
  validateSearch: validateRecordSelection,
  head: ({ match }) =>
    pageHead({ title: m.library_records(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: RecordsPage,
});

function RecordsPage() {
  const selection = Route.useSearch();
  const locale = getLocale();
  const session = useSession();
  const source = browserObservation(useQueryClient());
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
  const owner =
    snapshot.state === 'signed-in' && session.state === 'signed-in' && snapshot.observation.subject === session.subject
      ? snapshot.observation
      : null;
  const pending = <p role="status">{m.library_dynamic_retry_pending()}</p>;
  if (session.state === 'unavailable') return <p role="alert">{m.library_dynamic_unavailable()}</p>;
  if (!owner && session.state !== 'signed-out') return pending;
  if (!owner && !selection.accountId) return <LibrarySignInLink pathname={recordHref(locale, selection)} />;
  const { kind, audience, accountId } = selection;
  const props = { audience, ...(accountId ? { accountId } : {}) };
  return (
    <section data-record-view="" className="mx-auto w-full min-w-0 max-w-4xl scroll-mt-20 space-y-4">
      <PageHeading>{accountId ? m.library_public_records() : m.library_records()}</PageHeading>
      {accountId && kind !== 'ratings' && <RecordOwnerLink accountId={accountId} />}
      <RecordKinds selection={selection} />
      {kind !== 'tracked' && kind !== 'everything' && <RecordFilters selection={selection} />}
      <Suspense fallback={pending} key={JSON.stringify([selection, owner?.id, locale])}>
        {kind === 'likes' ? (
          <LikeRecords {...props} />
        ) : kind === 'ratings' ? (
          <RatingRecords {...props} />
        ) : kind === 'following' || kind === 'favorites' ? (
          <SavedRecords {...props} kind={kind} />
        ) : (
          <RecordEntries
            sessionId={owner?.id ?? null}
            selection={selection}
            viewer={owner?.subject ?? null}
            csrf={session.csrfToken}
            current={() => source.getSnapshot() === snapshot}
          />
        )}
      </Suspense>
    </section>
  );
}
