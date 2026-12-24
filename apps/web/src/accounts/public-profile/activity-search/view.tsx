import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { useMemo, useId, useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../../../kernel/exposure';
import { personalRead } from '../../../kernel/query';
import { m } from '../../../paraglide/messages.js';
import { isLocale, type Locale } from '../../../paraglide/runtime.js';
import { useConditionComposition } from '../../../search/condition-composition';
import { PublicResultWindow } from '../../../search/public-result-window';
import { searchSessionOwner } from '../../../search/search-session-owner';
import { browserSessionOwner } from '../../../session/browser-state';
import { useSession } from '../../../session/query';
import { accountHref } from '../../../subject/subject-href';
import type { ContributionSearchInput } from '../../../features/pages/account-profile-port';
import { ContributionLink, useContributionWindowRoute } from '../contribution-windows/route';
import { rememberRoutedContribution } from '../contributions/navigation';
import { ContributionReturnRecovery } from '../contributions/row';
import {
  profileActivityAddress,
  profileActivityDestination,
  profileActivityHref,
  profileActivityText,
  profileActivityTextLimit,
  type ProfileActivitySearchResult,
  type ProfileActivitySelection,
} from './model';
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
  const router = useRouter();
  const id = useId();
  const pathname = accountHref(locale, handle, view);
  const composition = useConditionComposition(pathname);
  const { active, valid, selection } = profileActivityAddress(view, search);
  const options = { locale: isLocale(locale) ? locale : 'en' };
  const label = m.profile_activity_search_label({}, options);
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
    queryFn: ({ signal }) => {
      if (owner === null) return { state: 'unavailable' } satisfies ProfileActivitySearchResult;
      return readProfileActivitySearch({ data: { accountId, handle, locale, owner, ...selection }, signal });
    },
    retry: false,
    gcTime: 0,
  });
  const href = (next?: ProfileActivitySelection) => profileActivityHref(pathname, search, hash, next);
  const scopeLabel =
    selection.view === 'comments'
      ? m.profile_activity_comments({}, options)
      : view === 'posts'
        ? m.subject_posts({}, options)
        : m.subject_discussion({}, options);
  const clearLabel = m.profile_activity_search_clear({}, options);
  const preset = useMemo(
    () =>
      admission === 'available'
        ? {
            list: {
              label,
              scopeLabel,
              clearLabel,
              query: selection.text,
              maxLength: profileActivityTextLimit,
              onSubmit(value: string) {
                const text = profileActivityText(value);
                if (text === undefined) return;
                router.history.push(profileActivityHref(pathname, search, hash, { view: selection.view, text }));
              },
            },
          }
        : null,
    [admission, label, scopeLabel, clearLabel, selection.text, selection.view, router, pathname, search, hash],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  if (!active && admission !== 'available') return children;

  const filter = (kind: 'posts' | 'comments') => (
    <ContributionLink
      href={href({ view: kind, text: selection.text })}
      aria-current={selection.view === kind ? 'page' : undefined}
      className={buttonVariants({ variant: selection.view === kind ? 'secondary' : 'ghost', className: 'ui-control' })}
    >
      {kind === 'posts' ? m.subject_posts({}, options) : m.profile_activity_comments({}, options)}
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
          {!inHeader && (
            <form
              action={pathname}
              method="get"
              role="search"
              aria-label={label}
              className="flex flex-wrap items-end gap-2"
              {...composition.handlers}
              onSubmit={(event) => {
                event.preventDefault();
                if (composition.isComposing()) return;
                const query = event.currentTarget.elements.namedItem('q');
                if (!(query instanceof HTMLInputElement)) return;
                const text = profileActivityText(query.value);
                if (!text) {
                  query.focus();
                  return;
                }
                router.history.push(href({ view: selection.view, text }));
              }}
            >
              {selection.view === 'comments' && <input type="hidden" name="activity" value="comments" />}
              <div className="grid min-w-0 flex-1 basis-48 gap-1 sm:max-w-md">
                <label htmlFor={id} className="text-sm font-medium">
                  {label}
                </label>
                <Input
                  key={JSON.stringify(selection)}
                  id={id}
                  type="search"
                  name="q"
                  required
                  pattern={String.raw`.*\S.*`}
                  maxLength={profileActivityTextLimit * 2}
                  defaultValue={selection.text}
                  onInput={(event) => {
                    const field = event.currentTarget;
                    field.setCustomValidity(
                      profileActivityText(field.value) === undefined
                        ? m.profile_activity_search_invalid({}, options)
                        : '',
                    );
                  }}
                />
              </div>
              <Button className="ui-control" type="submit" variant="outline">
                {m.search_submit({}, options)}
              </Button>
            </form>
          )}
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
          {!state ? (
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
                  state.next || selection.cursor ? (
                    <div className="flex flex-wrap gap-3">
                      {selection.cursor && (
                        <ContributionLink
                          href={href({ view: selection.view, text: selection.text })}
                          className={actionClass}
                        >
                          {m.public_account_start_again({}, options)}
                        </ContributionLink>
                      )}
                      {state.next && (
                        <ContributionLink
                          href={href({ ...selection, cursor: state.next })}
                          rel="next"
                          className={actionClass}
                        >
                          {m.public_account_next({}, options)}
                        </ContributionLink>
                      )}
                    </div>
                  ) : null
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
                <Button className="ui-control" type="button" variant="outline" onClick={() => void rows.refetch()}>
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
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <ul className="divide-y border-y">
      {state.hits.map((hit) => {
        const href = profileActivityDestination(hit, locale);
        const occurrence = JSON.stringify([hit.placeId, hit.kind, hit.threadId, hit.postId, hit.revisionId]);
        const created = new Date(hit.createdAt);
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
            {Number.isFinite(created.getTime()) && (
              <time dateTime={hit.createdAt} className="text-sm text-muted-foreground">
                {date.format(created)}
              </time>
            )}
          </li>
        );
      })}
    </ul>
  );
}
