import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useAdmittedWindow } from '../../../search/use-admitted-page-trail';
import { ActivityTime } from '@rezics/ui/relative-time';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../../../kernel/exposure';
import { personalRead } from '../../../kernel/query';
import { m } from '../../../paraglide/messages.js';
import { isLocale, type Locale } from '../../../paraglide/runtime.js';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { PublicResultWindow } from '../../../search/public-result-window';
import { searchSessionOwner } from '../../../search/search-session-owner';
import { browserSessionOwner } from '../../../session/browser-state';
import { useSession } from '../../../session/query';
import { accountHref } from '../../../subject/subject-href';
import type { ContributionSearchInput } from '../../../features/pages/account-profile-port';
import { ContributionLink } from '../contribution-windows/author-navigation';
import { useContributionWindowRoute } from '../contribution-windows/route';
import { rememberRoutedContribution } from '../contributions/navigation';
import { ContributionReturnRecovery } from '../contributions/row';
import {
  profileActivityAddress,
  profileActivityDestination,
  profileActivityHref,
  type ProfileActivitySearchResult,
  type ProfileActivitySelection,
} from './model';
import { ProfileSearchField } from './field';
import { readProfileActivitySearch } from './server';

const actionClass = 'inline-flex ui-control items-center font-medium text-primary underline underline-offset-4';

export function ProfileActivitySearch(input: ContributionSearchInput) {
  const route = useContributionWindowRoute();
  return route?.activitySearch ? (
    <ProfileActivitySearchVisit {...input} search={route.search} hash={route.hash} />
  ) : (
    input.children
  );
}

function ProfileActivitySearchVisit({
  accountId,
  handle,
  view,
  locale,
  search,
  hash,
  children,
}: ContributionSearchInput & { search: string; hash: string }) {
  const router = useRouter({ warn: false });
  const pathname = accountHref(locale, handle, view);
  const { active, valid, selection } = profileActivityAddress(view, search);
  const options = { locale: isLocale(locale) ? locale : 'en' };
  const admission = useOperationAdmission('search.profile_contributions');
  const session = useSession();
  const owner = searchSessionOwner(session);
  const { revision } = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const rows = useQuery({
    ...personalRead,
    queryKey: ['profile-activity-search', accountId, handle, locale, owner, revision, admission, selection],
    enabled: personalRead.enabled && active && valid && admission === 'available' && owner !== null,
    queryFn: async ({ signal }): Promise<ProfileActivitySearchResult> => {
      if (owner === null) return { state: 'unavailable' } satisfies ProfileActivitySearchResult;
      const read = () =>
        readProfileActivitySearch({ data: { accountId, handle, locale, owner, ...selection }, signal });
      const first = await read();
      if (first.state !== 'restart' || selection.cursor) return first;
      // A changed first page can be read once without moving the reader.
      await nextVisibleRead(signal, Math.max(0, (first.retryAt ?? 0) - Date.now()));
      if (browserSessionOwner.getSnapshot().revision !== revision) return { state: 'unavailable' };
      return read();
    },
    retry: false,
    gcTime: 0,
  });
  const href = (next?: ProfileActivitySelection) => profileActivityHref(pathname, search, hash, next);

  const filter = (kind: 'posts' | 'comments') => (
    <ContributionLink
      href={href({ view: kind, text: selection.text })}
      aria-current={selection.view === kind ? 'page' : undefined}
      className={buttonVariants({ variant: selection.view === kind ? 'secondary' : 'ghost', className: 'ui-control' })}
    >
      {kind === 'comments'
        ? m.profile_activity_comments({}, options)
        : selection.text
          ? m.board_discussion_search_scope({}, options)
          : m.subject_posts({}, options)}
    </ContributionLink>
  );

  let state: ProfileActivitySearchResult | undefined;
  if (admission === 'denied') state = { state: 'closed' };
  else if (admission === 'unavailable' || session.state === 'unavailable') state = { state: 'unavailable' };
  else if (admission === 'available') {
    if (!valid) state = { state: 'invalid' };
    else if (rows.isError) state = { state: 'unavailable' };
    else if (owner !== null) state = rows.data;
  }

  const scope = JSON.stringify([accountId, handle, locale, owner, revision, view, selection.view, selection.text]);
  const page = (cursor?: string) => href({ view: selection.view, text: selection.text, ...(cursor && { cursor }) });
  const { trail, pending, cycle } = useAdmittedWindow(
    scope,
    selection.cursor,
    state?.state === 'ready' ? state.next : null,
    !active || !valid || admission !== 'available' || owner === null
      ? 'reset'
      : !state
        ? 'pending'
        : state.state === 'ready'
          ? 'ready'
          : 'reset',
    'profile-activity',
    router && state?.state === 'ready' && !state.hits.length && !rows.isFetching
      ? (target) => {
          if (browserSessionOwner.getSnapshot().revision === revision) router.history.replace(page(target));
        }
      : undefined,
  );
  const waiting = useRetryWait(state && state.state !== 'ready' ? state.retryAt : undefined);
  if (!active && admission !== 'available') return children;
  if (cycle) state = { state: 'restart' };
  return (
    <div className="min-w-0 space-y-4">
      {admission === 'available' && (
        <div className="grid gap-3">
          {view === 'posts' && (
            <nav aria-label={m.profile_activity_kind({}, options)} className="flex flex-wrap gap-2">
              {filter('posts')}
              {filter('comments')}
            </nav>
          )}
          <ProfileSearchField handle={handle} locale={locale} selection={selection} search={search} hash={hash} />
        </div>
      )}
      {active ? (
        <section data-slot="account-activity-search" aria-label={m.search_results({}, options)} className="space-y-4">
          {admission !== 'available' || !valid || selection.text || selection.cursor ? (
            <ContributionLink
              href={href(
                admission === 'available' && selection.view === 'comments'
                  ? { view: selection.view, text: '' }
                  : undefined,
              )}
              className={actionClass}
            >
              {m.profile_activity_search_clear({}, options)}
            </ContributionLink>
          ) : null}
          {!state || pending ? (
            <p role="status">{m.candidate_loading({}, options)}</p>
          ) : state.state === 'ready' ? (
            <>
              <ContributionReturnRecovery rows={state.hits} locale={locale} />
              <PublicResultWindow
                locale={locale}
                state={
                  state.hits.length
                    ? {
                        kind: 'results',
                        rows: <ProfileActivityRows state={state} locale={options.locale} />,
                      }
                    : { kind: state.next ? 'sparse' : 'empty' }
                }
                navigation={
                  <VisitedPageNavigation
                    current={selection.cursor}
                    trail={trail}
                    offered={state.next}
                    locale={locale}
                    section={m.search_results({}, options)}
                    href={page}
                    onMove={({ href }) => {
                      if (!router) return false;
                      router.history.push(href);
                    }}
                  />
                }
              />
            </>
          ) : (
            <div role="status" className="space-y-2">
              <p>
                {state.state === 'restart'
                  ? m.search_recovery_cursor({}, options)
                  : state.state === 'invalid'
                    ? m.profile_activity_search_invalid({}, options)
                    : state.state === 'closed' || state.state === 'denied'
                      ? m.public_account_denied({}, options)
                      : m.search_reader_results_unavailable({}, options)}
              </p>
              {state.state === 'restart' && (
                <ContributionLink href={href({ view: selection.view, text: selection.text })} className={actionClass}>
                  {m.discovery_restart_action({}, options)}
                </ContributionLink>
              )}
              {state.state === 'unavailable' && admission === 'available' && owner !== null && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={waiting || rows.isFetching}
                  onClick={() => void rows.refetch()}
                >
                  {m.public_account_retry({}, options)}
                </Button>
              )}
            </div>
          )}
        </section>
      ) : (
        children
      )}
    </div>
  );
}

function ProfileActivityRows({
  state,
  locale,
}: {
  state: Extract<ProfileActivitySearchResult, { state: 'ready' }>;
  locale: Locale;
}) {
  const router = useRouter();
  return (
    <ul className="divide-y border-y">
      {state.hits.map((hit) => {
        const href = profileActivityDestination(hit, locale);
        const occurrence = JSON.stringify([hit.placeId, hit.kind, hit.threadId, hit.postId, hit.revisionId]);
        return (
          <li key={hit.id} className="grid min-w-0 gap-y-1 py-3">
            <ContributionLink
              href={href}
              data-profile-contribution-id={hit.id}
              data-profile-contribution-occurrence={occurrence}
              className="ui-control inline-flex items-center font-medium text-primary underline underline-offset-4"
              onClick={(event) => {
                rememberRoutedContribution(router, event, event.currentTarget, {
                  item: hit.id,
                  destination: href,
                  occurrence,
                });
              }}
            >
              {hit.title || m.threads_untitled({}, { locale })}
            </ContributionLink>
            <ActivityTime value={hit.createdAt} locale={locale} className="text-sm text-muted-foreground" inspect />
          </li>
        );
      })}
    </ul>
  );
}
