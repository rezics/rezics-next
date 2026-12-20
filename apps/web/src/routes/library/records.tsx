import { createFileRoute, notFound } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { accountHref } from '../../subject/subject-href';
import { accountPattern, loadRecordOwner } from '../../library/record-entries-server';
import { RecordEntries } from '../../library/record-entries';
import {
  recordHref,
  recordKinds,
  RecordKinds,
  RecordAudienceLinks,
  type RecordSelection,
} from '../../library/record-links';
import { LibrarySignInLink } from '../../library/page-status';
import { libraryEntryStateWrite } from '../../library/shelf-params';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserObservation } from '../../session/observation';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';

const LikeRecords = lazy(async () => ({ default: (await import('../../threads/like-records')).LikeRecords }));
const RatingRecords = lazy(async () => ({ default: (await import('../../ratings/records')).RatingRecords }));
const SavedRecords = lazy(async () => ({ default: (await import('../../library/saved-records')).SavedRecords }));

export const Route = createFileRoute('/library/records')({
  validateSearch(search: Record<string, unknown>): RecordSelection {
    const kind = recordKinds.find((value) => value === (search.kind ?? 'tracked'));
    const { accountId, state, profileId } = search;
    const audience = search.audience ?? (accountId === undefined ? 'all' : 'public');
    if (
      !kind ||
      (audience !== 'public' && audience !== 'private' && audience !== 'all') ||
      (accountId !== undefined &&
        (typeof accountId !== 'string' || !accountPattern.test(accountId) || audience !== 'public')) ||
      (state !== undefined && (kind !== 'tracked' || typeof state !== 'string' || !libraryEntryStateWrite(state))) ||
      (profileId !== undefined && (!state || typeof profileId !== 'string' || !profileId || profileId.length > 256))
    )
      throw notFound();
    return {
      kind,
      audience,
      ...(accountId ? { accountId } : {}),
      ...(state ? { state } : {}),
      ...(profileId ? { profileId } : {}),
    };
  },
  head: ({ match }) =>
    pageHead({ title: m.library_records(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: RecordsPage,
});

function ProfileLink({ accountId }: { accountId: string }) {
  const handle = useQuery({
    queryKey: ['library-record-owner', accountId],
    queryFn: ({ signal }) => loadRecordOwner({ data: { accountId }, signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  if (!handle.isSuccess || handle.isFetching || !handle.data) return null;
  return (
    <a
      className="ui-control inline-flex items-center text-sm font-medium text-primary hover:underline"
      href={accountHref(getLocale(), handle.data)}
    >
      @{handle.data}
    </a>
  );
}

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
    <section className="mx-auto w-full min-w-0 max-w-4xl space-y-4">
      <PageHeading>{accountId ? m.library_public_records() : m.library_records()}</PageHeading>
      {accountId && kind !== 'ratings' && <ProfileLink accountId={accountId} />}
      {!accountId && <p className="text-sm text-muted-foreground">{m.library_records_help()}</p>}
      <RecordKinds selection={selection} />
      <RecordAudienceLinks selection={selection} />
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
