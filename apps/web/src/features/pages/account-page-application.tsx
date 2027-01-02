import { createContext, useContext, useRef, type ReactNode } from 'react';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
import { AccountListProgress, AccountListWait, useListCheck, type ProfileCheck } from './account-list-progress';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { viewIsPublic, accountPublicationSource } from './account-profile-reading';
export { accountCollectionWindowReading } from './account-profile-reading';
import type { OverviewValue } from './overview-context';
import { Failed, Preview, sectionClass, useOverview, viewHref } from './overview-section';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { isRecord, linkClass } from './shared';
import {
  contributionCoordinateIsBounded,
  unavailableContributionActions,
  type AccountProfilePort,
  type AccountListFailure,
  type ContributionWindowOwner,
  type ContributionWindowOutcome,
} from './account-profile-port';

// Ordinary Subject compositions have no profile route or private action cohort.
// The public profile composition root supplies the live capabilities explicitly.
const noProfileRoute: AccountProfilePort = {
  useCollectionWindow: () => false,
  useContributionPage: () => null,
  useContributionRoute: () => false,
  retireContributionWindow: () => {},
  CollectionControls: () => null,
  ContributionControls: () => null,
  ContributionList: ({ children }) => <>{children}</>,
  contributionActions: unavailableContributionActions,
};
const AccountProfileContext = createContext<AccountProfilePort>(noProfileRoute);

export function useContributionIdentity() {
  return useContext(AccountProfileContext).useContributionRoute();
}

export function AccountPageApplication({
  profile,
  children,
  check,
}: {
  profile: AccountProfilePort;
  children: ReactNode;
  check?: ProfileCheck | undefined;
}) {
  return (
    <AccountProfileContext.Provider value={profile}>
      {check ? <AccountListProgress check={check}>{children}</AccountListProgress> : children}
    </AccountProfileContext.Provider>
  );
}

export function accountListFailure(status: number): AccountListFailure {
  return status === 400
    ? 'invalid-cursor'
    : status === 401 || status === 403
      ? 'denied'
      : status === 202
        ? 'preparing'
        : 'unavailable';
}

export type AccountListSpec = {
  slot: string;
  view: 'posts' | 'reviews' | 'discussion' | 'collections';
  kind: 'accountPosts' | 'accountThreads' | 'accountCollections';
  title: (locale: string) => string;
  items: (body: Record<string, unknown>) => unknown;
  failure: (state: AccountListFailure) => ReactNode;
  recovery?: (rows: Record<string, unknown>[], locale: string) => ReactNode;
  row: (item: Record<string, unknown>, value: OverviewValue, index: number) => ReactNode;
};

/** A preview links to the view. Only an installed route knows the current page address. */
export function AccountList({ props, spec }: { props: Record<string, unknown>; spec: AccountListSpec }) {
  const state = useOverview(props.id);
  const profilePort = useContext(AccountProfileContext);
  const actionPage = profilePort.useContributionPage();
  const windowRoute = profilePort.useContributionRoute();
  const list = <AccountListContent {...{ props, spec, state, profilePort, actionPage, windowRoute }} />;
  const account = actionPage?.page.account;
  const profile = state?.value.profile;
  const { ContributionSearch } = profilePort;
  if (
    !ContributionSearch ||
    !windowRoute ||
    props.paged !== true ||
    (spec.view !== 'posts' && spec.view !== 'discussion') ||
    actionPage?.view !== spec.view ||
    !account?.handle ||
    !state ||
    state.value.account?.id !== account.id ||
    !profile ||
    profile.handle !== account.handle ||
    profile.publicViews.posts !== true
  )
    return list;
  return (
    <ContributionSearch accountId={account.id} handle={account.handle} view={spec.view} locale={state.value.locale}>
      {list}
    </ContributionSearch>
  );
}

function AccountListContent({
  props,
  spec,
  state,
  profilePort,
  actionPage,
  windowRoute,
}: {
  props: Record<string, unknown>;
  spec: AccountListSpec;
  state: ReturnType<typeof useOverview>;
  profilePort: AccountProfilePort;
  actionPage: ReturnType<AccountProfilePort['useContributionPage']>;
  windowRoute: boolean;
}) {
  const collectionPagesAdmitted = useOperation('account.collections');
  const collectionWindows = profilePort.useCollectionWindow();
  const { CollectionControls, ContributionControls, ContributionList } = profilePort;
  const windowed = spec.kind === 'accountCollections' && props.paged === true && collectionWindows;
  const listCheck = useListCheck();
  const sectionRef = useRef<HTMLElement | null>(null);
  if (!state) return null;
  const { value, section } = state;
  if (!value.account) return null;
  const actionView =
    spec.view === 'posts' || spec.view === 'reviews' || spec.view === 'discussion' ? spec.view : undefined;
  if (!viewIsPublic(value.profile, spec.view)) {
    if (windowRoute) profilePort.retireContributionWindow();
    return null;
  }
  if (!section) return null;
  const id = String(props.id);
  const title = spec.title(value.locale);
  const options = { locale: value.locale as never };
  const view = viewHref(value, spec.view);
  const canOpenView = spec.kind !== 'accountCollections' || collectionPagesAdmitted;
  const actionProfile = value.profile;
  const windowOwner: ContributionWindowOwner | null =
    windowRoute && actionView && actionProfile
      ? { accountId: actionProfile.id, view: actionView, locale: value.locale, published: true }
      : null;
  const Order = profilePort.ContributionOrder;
  const order = Order && windowOwner ? <Order locale={value.locale} /> : null;
  const windowCursor = actionPage && actionPage.view === actionView ? actionPage.cursor : null;
  const windowControls = (
    outcome: ContributionWindowOutcome,
    next: string | null,
    failure?: 'denied' | 'preparing' | 'unavailable' | 'invalid-cursor',
    empty = false,
  ) =>
    windowRoute && windowOwner && actionView ? (
      <ContributionControls
        owner={windowOwner}
        cursor={windowCursor}
        next={next}
        outcome={outcome}
        empty={empty}
        {...(failure ? { failure } : {})}
        title={title}
        region={sectionRef}
      />
    ) : null;
  const failedList = () =>
    windowRoute && windowOwner ? (
      <section
        ref={sectionRef}
        data-slot={spec.slot}
        data-state="failed"
        aria-labelledby={`${id}-title`}
        className={sectionClass}
        tabIndex={-1}
      >
        <h2 id={`${id}-title`} className="text-2xl font-semibold">
          {title}
        </h2>
        <p role="status" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {m.subject_section_failed({}, options)}
        </p>
        {windowControls('failed', null, 'unavailable')}
      </section>
    ) : (
      <Failed slot={spec.slot} id={id} title={title} locale={value.locale} />
    );
  if (!section.ok) {
    const failure = accountListFailure(section.status ?? 503);
    return (
      <section
        ref={windowRoute ? sectionRef : undefined}
        data-slot={spec.slot}
        aria-labelledby={`${id}-title`}
        className={sectionClass}
        tabIndex={windowRoute ? -1 : undefined}
      >
        <h2 id={`${id}-title`} className="text-2xl font-semibold">
          {title}
        </h2>
        {failure !== 'denied' && order}
        {spec.failure(failure)}
        {failure === 'preparing' && listCheck && canOpenView ? (
          <AccountListWait check={listCheck} retryAt={section.retryAt} retryAfter={section.retryAfter} />
        ) : windowRoute && actionView ? (
          windowControls('failed', null, failure)
        ) : windowed && failure !== 'denied' ? (
          <CollectionControls locale={value.locale} failed invalid={failure === 'invalid-cursor'} />
        ) : failure === 'invalid-cursor' ? (
          canOpenView && view ? (
            <a data-slot="restart" href={view} className={`${linkClass} inline-flex items-center`}>
              {m.public_account_start_again({}, options)}
            </a>
          ) : null
        ) : failure !== 'denied' ? (
          <a data-slot="retry" href="" className={`${linkClass} inline-flex items-center`}>
            {m.public_account_retry({}, options)}
          </a>
        ) : null}
      </section>
    );
  }
  if (section.read.kind !== spec.kind) return failedList();
  const listed = spec.items(section.body);
  if (!Array.isArray(listed)) return failedList();
  const limit = typeof props.limit === 'number' ? props.limit : listed.length;
  const rows = listed.filter(isRecord);
  if (spec.kind !== 'accountCollections' && rows.length > 20) return failedList();
  const items = rows.slice(0, limit);
  const rawNext = section.body.next;
  if (
    actionView &&
    windowRoute &&
    rawNext !== undefined &&
    rawNext !== null &&
    !contributionCoordinateIsBounded(rawNext)
  )
    return failedList();
  const next = typeof rawNext === 'string' && rawNext ? rawNext : null;
  const paged = props.paged === true;
  const list = (
    <ul data-slot={`${spec.slot}-items`} className="space-y-4 break-words">
      {items.map((item, index) => spec.row(item, value, index))}
    </ul>
  );
  const actionPublication =
    actionPage && actionProfile ? accountPublicationSource(actionPage.page, actionProfile.id) : null;
  const actionList =
    paged &&
    actionView &&
    actionProfile &&
    actionPublication &&
    actionPage &&
    actionPage.view === actionView &&
    actionPage.page.account?.id === actionProfile.id &&
    value.account?.id === actionProfile.id ? (
      <ContributionList
        accountId={actionProfile.id}
        view={actionView}
        cursor={actionPage.cursor}
        locale={value.locale}
        page={actionPage.page}
        read={section.read}
        source={section.body}
        selection={section.body.actionSelection}
        publication={actionPublication}
        postsPublished={actionProfile.publicViews.posts}
        reviewsPublished={actionProfile.publicViews.reviews}
        rows={items}
      >
        {list}
      </ContributionList>
    ) : (
      list
    );
  if (paged) {
    // A bare composition may contain a continued read without carrying its current address.
    const coordinate =
      actionPage?.view === spec.view && actionPage.page.account?.id === value.account.id
        ? actionPage.cursor
        : undefined;
    const navigation =
      windowRoute && actionView && windowOwner ? (
        windowControls('admitted', next, undefined, listed.length === 0)
      ) : windowed ? (
        <CollectionControls
          {...(items.length || next ? { next } : {})}
          empty={listed.length === 0}
          locale={value.locale}
        />
      ) : (!windowRoute || !actionView) && canOpenView ? (
        <VisitedPageNavigation
          current={coordinate ?? undefined}
          trail={coordinate === undefined ? { page: null, prior: [] } : undefined}
          offered={next}
          locale={value.locale}
          section={title}
          href={(target) => (target === undefined ? (view ?? '?') : `?cursor=${encodeURIComponent(target)}`)}
        />
      ) : null;
    if (items.length === 0 && !next)
      return (
        <section
          ref={windowRoute ? sectionRef : undefined}
          data-slot={spec.slot}
          aria-labelledby={`${id}-title`}
          className={sectionClass}
          tabIndex={windowRoute ? -1 : undefined}
        >
          <h2 id={`${id}-title`} className="sr-only" tabIndex={-1}>
            {title}
          </h2>
          {order}
          {actionView ? spec.recovery?.(items, value.locale) : null}
          <Empty className="p-6">
            <EmptyHeader>
              <EmptyTitle className="sr-only">{title}</EmptyTitle>
              <EmptyDescription>{m.agent_empty({}, { locale: value.locale as never })}</EmptyDescription>
            </EmptyHeader>
          </Empty>
          {navigation}
        </section>
      );
    return (
      <section
        ref={windowRoute ? sectionRef : undefined}
        data-slot={spec.slot}
        aria-labelledby={`${id}-title`}
        className={sectionClass}
        tabIndex={windowRoute ? -1 : undefined}
      >
        <h2 id={`${id}-title`} className="sr-only" tabIndex={-1}>
          {title}
        </h2>
        {order}
        {actionView ? spec.recovery?.(items, value.locale) : null}
        {windowRoute && windowOwner && !listed.length ? null : actionList}
        {navigation}
      </section>
    );
  }
  if (items.length === 0 && (!next || !canOpenView)) return null;
  return (
    <Preview
      slot={spec.slot}
      id={id}
      title={title}
      count={next === null ? { value: rows.length, relation: 'exact' } : undefined}
      more={!!actionView || next !== null || rows.length > items.length}
      href={canOpenView ? view : null}
      locale={value.locale}
    >
      {actionView && (
        <p className="text-sm text-muted-foreground">
          {m.profile_activity_created({}, options)} · {m.library_sort_newest({}, options)}
        </p>
      )}
      {list}
    </Preview>
  );
}
