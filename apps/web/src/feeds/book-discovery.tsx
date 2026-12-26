import { isSidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { ArrowRight, EyeOff, RefreshCw, RotateCcw, Shuffle } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { discoverySearchHref } from '../search/search-params';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { termName, topicName } from './interest-label';
import { SaveSearchFeed } from './search-editor';
import { InterestEditor, TopicAction } from './topic-editor';
import { Books, topicHref } from './topic-items';
import {
  bookPlans,
  catalogueQuery,
  catalogueSearch,
  changePlans,
  interestKey,
  selectPlans,
  topicQuery,
  topicShelves,
  type BookPlan,
  type DiscoveryTerm,
  type Interest,
  type TopicHost,
  type TopicPage,
} from './topics';

const operations = ['follow.list'] as const;
type View = { requested: string[]; active?: string | undefined };
const initial: View = { requested: [] };
const returns = new WeakMap<AnyRouter, { owner: string; key: string; view: View; day: number }>();
const queryOptions = { networkMode: 'always', retry: false, gcTime: 0, refetchOnWindowFocus: false } as const;

export function BookInterests({ host }: { host?: TopicHost }) {
  const { enabled, pending, failed, settings, feedSession } = useContext(SidebarContext);
  const locale = getLocale();
  const origin = useReaderCurrentOrigin(JSON.stringify(['discovery', locale, host?.zone, host?.revision]), operations);
  const member =
    enabled && feedSession && !pending && !failed && !!origin.session.csrfToken && origin.current(0, false);
  if (!origin.hydrated || origin.session.state === 'unknown' || pending) return null;
  if (host && !member && origin.session.state !== 'signed-out') return null;
  const interests = member ? (settings.interests ?? []) : [];
  const hidden = member ? (settings.hiddenBookInterests ?? []) : [];
  const owner = JSON.stringify([
    origin.admissionKey(0),
    locale,
    host?.zone,
    host?.revision,
    interests.map(interestKey),
    hidden.map(interestKey),
  ]);
  return <Discovery key={owner} {...{ owner, origin, host, interests, hidden }} personal={!!member} />;
}

function Discovery({
  owner,
  origin,
  personal,
  host,
  interests,
  hidden,
}: {
  owner: string;
  origin: ReturnType<typeof useReaderCurrentOrigin>;
  personal: boolean;
  host: TopicHost | undefined;
  interests: Interest[];
  hidden: DiscoveryTerm[];
}) {
  const locale = getLocale();
  const router = useRouter();
  const sidebar = useContext(SidebarContext);
  const [resume] = useState(() => {
    const last = returns.get(router);
    return last?.owner === owner && last.key === router.history.location.state.__TSR_key ? last : undefined;
  });
  const [view, setView] = useState<View>(resume?.view ?? initial);
  const [day] = useState(() => resume?.day ?? Math.floor(Date.now() / 86_400_000));
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const facets = useQuery(
    {
      ...queryOptions,
      queryKey: ['book-facets', locale],
      enabled: !host,
      queryFn: async ({ signal }) => (await import('./actions')).loadBookFacets({ data: { locale }, signal }),
    },
    origin.client,
  );
  const waiting = !host && facets.isPending;
  const choices = bookPlans({ interests, hidden, host, day, facets: facets.data ?? [] });
  // Start the guaranteed first window in parallel with metadata. Never speculate on an off-screen option.
  const selected = selectPlans(choices, view.requested);
  const plans = !waiting
    ? selected
    : resume
      ? []
      : selected.filter(
          (plan, index) =>
            plan.kind === 'all' || (index < 2 && plan.kind === 'interest' && plan.topic.terms.length === 1),
        );
  const results = useQueries(
    {
      queries: plans.map((plan) => {
        const queryKey = ['book-discovery', owner, origin.boundary.id, plan.key];
        return {
          ...queryOptions,
          queryKey,
          queryFn: async ({ signal }: { signal: AbortSignal }): Promise<TopicPage> => {
            const actions = await import('./actions');
            if (!('topic' in plan))
              return actions.loadCataloguePreview({ data: { locale, selection: catalogueQuery(plan) }, signal });
            const prior = origin.client.getQueryData<TopicPage>(queryKey);
            const cursor = prior?.state === 'preparing' ? prior.cursor : undefined;
            const data = {
              locale,
              ...topicQuery(plan.topic),
              ...(host ? { revision: host.revision } : {}),
              ...(cursor ? { cursor } : {}),
            };
            if (!personal) return actions.loadGuestZoneTopic({ data, signal });
            const token = origin.credential(0);
            assertReaderCurrent(() => origin.current(0), signal);
            if (!token || !origin.subject) return { state: 'denied' };
            const page = await actions.loadTopic({
              data: { ...data, subject: origin.subject },
              headers: { 'X-CSRF-Token': token },
              signal,
            });
            assertReaderCurrent(() => origin.current(0), signal);
            return page;
          },
        };
      }),
    },
    origin.client,
  );
  const pages = plans.map((plan, index) => {
    const query = results[index]!;
    const page: TopicPage | undefined = query.isError ? { state: 'unavailable' } : query.data;
    return { plan, page, query };
  });
  const shelves = topicShelves(pages);
  const incomplete = pages.filter(({ page }) => page?.state !== 'ready');
  const busy = waiting || results.some((query) => query.isFetching);
  const noFacets = !host && !waiting && !facets.data;
  const denied = incomplete.some(({ page }) => page?.state === 'denied');
  const preparing = incomplete.some(({ page }) => page?.state === 'preparing');
  useLayoutEffect(() => {
    if (!root.current || busy || !resume || returns.get(router) !== resume) return;
    returns.delete(router);
    const element = root.current;
    restoreHistoryReturnFocus(router, 'book-directory', element, owner, (key) => {
      const link = [...element.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
        (a) => a.getAttribute('href') === key,
      );
      // Focus the title without opening its keyboard preview over neighboring covers.
      const title = link?.closest('h3');
      if (!title) return link;
      title.tabIndex = -1;
      return title;
    });
  }, [busy, router, owner, resume]);
  function remember(event: MouseEvent<HTMLAnchorElement>) {
    const link = event.currentTarget;
    const key = router.history.location.state.__TSR_key;
    const href = link.getAttribute('href');
    if (key && href && rememberHistoryReturnFocus(router, 'book-directory', event, owner, { link, key: href })) {
      returns.set(router, { key, owner, day, view });
      event.preventDefault();
      void router.navigate({ href });
    }
  }
  async function hide(term: DiscoveryTerm) {
    const next = { ...sidebar.settings, hiddenBookInterests: [...hidden, term] };
    if (!isSidebarSettings(next)) return setError(m.feeds_topic_space());
    if (!(await sidebar.save?.(next, 'inline'))) setError(m.sidebar_save_error());
  }
  const labels =
    host?.available ??
    choices.flatMap((choice): DiscoveryTerm[] =>
      choice.kind === 'facet'
        ? [choice.facet]
        : 'topic' in choice && choice.topic.terms.length === 1
          ? choice.topic.terms
          : [],
    );
  const nameOf = (plan: BookPlan) =>
    'topic' in plan
      ? topicName(plan.topic, labels)
      : plan.kind === 'facet'
        ? termName(plan.facet, labels)
        : plan.kind === 'all'
          ? m.feeds_topic_catalogue()
          : m.search_sort_rating();
  const alternatives = choices.filter((choice) => !plans.includes(choice));
  const temporary = view.requested.length > 0 || !!view.active;
  const empty = pages.filter(
    ({ page, plan }) =>
      page?.state === 'ready' &&
      !page.books.length &&
      !page.next &&
      (plan.key === view.active || view.requested.includes(plan.key)),
  );
  function swap(plan: BookPlan) {
    const requested = changePlans(choices, plans, plan.key);
    setView({ requested, active: requested[plans.indexOf(plan)] });
  }
  return (
    <div ref={root} data-slot="book-interests" className="min-w-0 space-y-4 pb-4">
      {(personal || temporary || (!waiting && alternatives.length > 0)) && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex flex-wrap items-center gap-1">
            {!waiting && alternatives.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="ui-touch-target"
                onClick={() => setView({ requested: changePlans(choices, plans) })}
              >
                <Shuffle aria-hidden /> {m.books_discovery_shuffle()}
              </Button>
            )}
            {temporary && (
              <Button variant="ghost" size="sm" className="ui-touch-target" onClick={() => setView(initial)}>
                <RotateCcw aria-hidden /> {m.books_discovery_reset()}
              </Button>
            )}
          </div>
          {personal && <InterestEditor choices={host?.available} compact={temporary} />}
        </div>
      )}
      {temporary && (
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
          <span role="status" className="me-1 shrink-0 text-sm text-muted-foreground">
            {m.books_discovery_temporary()}
          </span>
          {alternatives.slice(0, 6).map((plan) => (
            <Button
              key={plan.key}
              variant="secondary"
              size="sm"
              className="ui-touch-target h-auto max-w-full whitespace-normal rounded-full py-1.5"
              onClick={() =>
                setView({ requested: changePlans(choices, plans, plans[0]?.key, plan.key), active: plan.key })
              }
            >
              <bdi className="min-w-0 wrap-anywhere">{nameOf(plan)}</bdi>
            </Button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {shelves.map((group) => {
        const { plan, books, source } = group.find(({ plan }) => plan.key === view.active) ?? group[0]!;
        const name = nameOf(plan);
        const reason =
          plan.kind === 'interest'
            ? m.books_discovery_match()
            : plan.kind === 'all' || plan.kind === 'rating'
              ? m.books_discovery_browse()
              : interests.length
                ? m.books_discovery_explore()
                : plan.kind === 'explore'
                  ? m.feeds_topic_zone()
                  : m.books_discovery_browse();
        const term =
          'topic' in plan
            ? plan.topic.terms.length === 1
              ? plan.topic.terms[0]
              : undefined
            : plan.kind === 'facet'
              ? plan.facet
              : undefined;
        const href =
          'topic' in plan
            ? topicHref(plan.topic, locale)
            : discoverySearchHref(locale, catalogueSearch(catalogueQuery(plan), locale));
        const signInHref = origin.session.state === 'signed-out' ? websiteSignInHref(href) : undefined;
        const swapLabel = m.books_discovery_swap({ label: name });
        const hideLabel = m.books_discovery_hide({ label: name });
        return (
          <section key={group[0]!.plan.key} aria-label={name} className="min-w-0 space-y-2.5">
            {group.length > 1 && (
              <div role="group" aria-label={m.rw_home_books()} className="flex min-w-0 flex-wrap gap-1.5">
                {group.map(({ plan: option }) => (
                  <Button
                    key={option.key}
                    aria-pressed={option === plan}
                    variant={option === plan ? 'default' : 'outline'}
                    size="sm"
                    className="ui-touch-target h-auto max-w-full whitespace-normal rounded-full py-1.5 text-start"
                    onClick={() => setView({ ...view, active: option.key })}
                  >
                    <bdi className="min-w-0 wrap-anywhere">{nameOf(option)}</bdi>
                  </Button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-semibold">
                  <a
                    className="ui-touch-target inline-flex min-w-0 max-w-full items-center gap-2 text-lg/6 underline-offset-4 hover:underline"
                    href={href}
                    aria-label={m.subject_view_all({ label: name })}
                    onClick={remember}
                  >
                    <bdi className="min-w-0 wrap-anywhere">{group.length > 1 ? m.home_see_all() : name}</bdi>
                    <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                  </a>
                </h2>
                <p className="text-sm text-muted-foreground wrap-anywhere">
                  {reason}
                  {source && (
                    <>
                      {' '}
                      · <bdi>{source}</bdi>
                    </>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {!waiting && alternatives.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-control"
                    aria-label={swapLabel}
                    title={swapLabel}
                    onClick={() => swap(plan)}
                  >
                    <RefreshCw aria-hidden />
                  </Button>
                )}
                {personal && sidebar.save && term && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-control"
                    aria-label={hideLabel}
                    title={hideLabel}
                    disabled={sidebar.busy}
                    onClick={() => void hide(term)}
                  >
                    <EyeOff aria-hidden />
                  </Button>
                )}
                {'topic' in plan ? (
                  <TopicAction
                    key={plan.key}
                    compact
                    topic={plan.topic}
                    source={source || m.feeds_topic_catalogue()}
                    signInHref={signInHref}
                  />
                ) : (
                  <SaveSearchFeed
                    compact
                    locale={locale}
                    state={catalogueSearch(catalogueQuery(plan), locale)}
                    title={name}
                    signInHref={signInHref}
                  />
                )}
              </div>
            </div>
            {books.length > 0 ? (
              <Books
                topic={'topic' in plan ? plan.topic : undefined}
                books={books}
                remember={remember}
                preview={name}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{m.concept_explore_page_empty()}</p>
            )}
          </section>
        );
      })}
      {!!shelves.length &&
        empty.map(({ plan }) => (
          <div key={plan.key} role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <bdi className="font-medium text-foreground">{nameOf(plan)}</bdi>
            {m.concept_explore_page_empty()}
            {!!alternatives.length && (
              <Button variant="outline" size="sm" onClick={() => swap(plan)}>
                {m.books_discovery_swap({ label: nameOf(plan) })}
              </Button>
            )}
          </div>
        ))}
      {busy || incomplete.length > 0 || noFacets ? (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {busy
            ? m.candidate_loading()
            : denied
              ? m.public_account_denied()
              : preparing
                ? m.feeds_topic_preparing()
                : m.feeds_topic_unavailable()}
          {!busy && (noFacets || incomplete.some(({ page }) => page?.state !== 'denied')) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (noFacets) void facets.refetch();
                for (const { query, page } of incomplete) if (page?.state !== 'denied') void query.refetch();
              }}
            >
              {m.library_follow_retry()}
            </Button>
          )}
        </div>
      ) : (
        !shelves.length &&
        choices.length > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {interests.length ? m.feeds_topic_empty() : m.concept_explore_page_empty()}
          </p>
        )
      )}
    </div>
  );
}
