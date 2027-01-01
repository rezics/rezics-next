import { isSidebarSettings } from '@rezics/client';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useQueries } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { ArrowRight, EyeOff, Pin, PinOff, RefreshCw, RotateCcw, Shuffle, X } from 'lucide-react';
import { Fragment, useContext, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { rememberCursor, seenCursor, type CursorHistory } from '../search/visited-pages';
import { discoverySearchHref } from '../search/search-params';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { websiteSignInHref } from '../session/return-target';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { BookDirectionForm } from './book-direction-form';
import { bookPreview, type PreviewPosition } from './book-directions';
import { pinnedBookPlans } from './pinned-book-plans';
import { bookShelfWindow, savedShelfId, toggleBookShelfPin } from './book-pins';
import { BookReadNotice } from './book-read-notice';
import { termName, topicFeedName, topicName } from './interest-label';
import { removeBookShelfPin } from './model';
import { SaveSearchFeed } from './search-editor';
import { TopicAction } from './topic-action';
import { InterestEditor, UnpinChoices } from './topic-editor';
import { Books, SharedBooks, topicHref } from './topic-items';
import { interestKey, visibleInterests, type DiscoveryTerm, type Interest } from './topic-selection';
import {
  bookFacetProperties,
  bookFacetSize,
  bookPlans,
  cataloguePreviewQuery,
  catalogueQuery,
  catalogueSearch,
  changePlans,
  planLanguage,
  shelfSize,
  type TextPlan,
  topicQuery,
  topicShelves,
  type BookPlan,
  type BookFacet,
  type BookFacets,
  type BookReadFailure,
  type TopicHost,
  type TopicPage,
} from './topics';

const operations = ['follow.list'] as const;
type View = {
  requested: string[];
  kept?: string[];
  first?: string | undefined;
  active?: string | undefined;
  phrases?: TextPlan[];
  checkedTopics?: boolean;
  windows?: Record<string, PreviewPosition>;
};
const initial: View = { requested: [] };
const returns = new WeakMap<
  AnyRouter,
  { owner: string; key: string; view: View; day: number; opening: string | undefined }
>();
const queryOptions = { networkMode: 'always', retry: false, gcTime: 0, refetchOnWindowFocus: false } as const;

function previewKey(plan: BookPlan, locale: string) {
  return plan.kind === 'all' ? JSON.stringify(['all', planLanguage(plan, locale)]) : plan.key;
}

function shelfReason(plan: BookPlan, interests: Interest[]) {
  const pin = plan.pin ? m.books_discovery_fixed() + ' · ' : '';
  if (plan.kind === 'all') return pin + m.books_discovery_sample();
  if (plan.kind === 'text') {
    const label =
      plan.pin && plan.pin.title !== plan.query
        ? m.books_discovery_text({ label: plan.query })
        : m.books_discovery_results();
    return pin + label;
  }
  if (plan.pin) return m.books_discovery_fixed();
  if (plan.kind === 'interest') return m.books_discovery_match();
  if (interests.length) return m.books_discovery_explore();
  return plan.kind === 'explore' ? m.feeds_topic_zone() : m.books_discovery_browse();
}

type PreviewWindow = { page: TopicPage; cursor: string | undefined; history: CursorHistory | undefined };

type FailedRead = {
  receipt: number;
  key: string;
  label: string;
  metadata?: true;
  failure: BookReadFailure;
  busy: boolean;
  retry: () => void;
};

function SampleTopicLinks({
  topics,
  plan,
  preparing,
  labels,
  remember,
}: {
  topics: BookFacet[];
  plan: BookPlan;
  preparing: BookFacet['property'][];
  labels: DiscoveryTerm[];
  remember: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const [focused, setFocused] = useState<string>();
  const locale = getLocale();
  // A sibling can finish while the reader is on a link. Keep that exact link
  // through blur only while a displayed work still supplies its topic.
  const offered = topics.filter((term) => interestKey(term) === focused || preparing.includes(term.property));
  const first = offered[0];
  if (!first) return null;
  const second = offered.find((term) => term.property !== first.property) ?? offered[1];
  const selections = second ? [first, second] : [first];
  const heading = m.books_discovery_sample_topics();
  return (
    <div role="group" aria-label={heading} className="flex flex-wrap items-center gap-1.5">
      <span className="me-1 text-sm text-muted-foreground">{heading}</span>
      {selections.map((facet) => {
        const key = interestKey(facet);
        const href = discoverySearchHref(locale, catalogueSearch({ kind: 'facet', facet }, planLanguage(plan, locale)));
        const name = termName(facet, labels);
        return (
          <a
            key={key}
            href={href}
            data-history-return-key={'sample:' + plan.key + ':' + href}
            aria-label={m.books_discovery_selection({ label: name })}
            className={buttonVariants({
              variant: 'secondary',
              size: 'sm',
              className: 'ui-touch-target h-auto max-w-full rounded-full py-1.5 text-start whitespace-normal',
            })}
            onFocus={() => setFocused(key)}
            onBlur={() => setFocused(undefined)}
            onClick={remember}
          >
            <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
            <ArrowRight aria-hidden />
          </a>
        );
      })}
    </div>
  );
}

// A cold combined page can split into two independent reads after its native delay.
function useBookFacets(origin: ReturnType<typeof useReaderCurrentOrigin>, locale: string, enabled: boolean) {
  const [separate, setSeparate] = useState(false);
  const properties: readonly (BookFacet['property'] | undefined)[] = !enabled
    ? []
    : separate
      ? bookFacetProperties
      : [undefined];
  const queries = useQueries(
    {
      queries: properties.map((property) => ({
        ...queryOptions,
        refetchOnReconnect: false,
        refetchOnMount: false,
        queryKey: ['book-facets', origin.readKey(0), locale, property],
        queryFn: async ({ signal }: { signal: AbortSignal }): Promise<BookFacets> => {
          const { loadBookFacets } = await import('./actions');
          const current = () => origin.boundary.active && origin.boundary.mounted && origin.boundary.lease.current();
          assertReaderCurrent(current, signal);
          const result = await loadBookFacets({ data: { locale, ...(property && { property }) }, signal });
          assertReaderCurrent(current, signal);
          return result;
        },
      })),
    },
    origin.client,
  );
  const failures: FailedRead[] = [];
  const lists = queries.map((query, index) => {
    const result = query.isError ? ({ state: 'unavailable' } as const) : query.data;
    if (result?.state === 'ready') return result.facets;
    if (!result && !separate) return [];
    const property = properties[index];
    const tag = m.feeds_topic_tag();
    const genre = m.feeds_topic_genre();
    failures.push({
      key: property ?? 'facets',
      label: !property ? tag + ' · ' + genre : property === 'schema:genre' ? genre : tag,
      metadata: true,
      receipt: query.dataUpdatedAt,
      failure: result ?? { state: 'preparing' },
      busy: query.isFetching,
      retry: () => {
        if (!property && result?.state === 'preparing') setSeparate(true);
        else void query.refetch({ cancelRefetch: false });
      },
    });
    return [];
  });
  // Keep the paired page's alternating order within the current public results.
  const terms = separate
    ? Array.from({ length: bookFacetSize }, (_, i) => lists.flatMap((list) => list.slice(i, i + 1))).flat()
    : (lists[0] ?? []);
  return {
    terms,
    failures,
    waiting: !separate && queries.some((query) => query.isPending),
    busy: queries.some((query) => query.isFetching),
    updated: Math.max(0, ...queries.map((query) => query.dataUpdatedAt)),
    partial: separate && failures.length === 1,
  };
}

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
  const [opening, setOpening] = useState(resume?.opening);
  const [day] = useState(() => resume?.day ?? Math.max(0, Math.floor(Date.now() / 86_400_000)));
  const [error, setError] = useState<{ key: string; message: string; pins: string; limit?: true }>();
  const pinIds = (sidebar.settings.bookShelfPins ?? []).join(',');
  const root = useRef<HTMLDivElement>(null);
  const direction = useRef<HTMLInputElement>(null);
  const resetHint = useId();
  const capacity = useRef<HTMLDivElement>(null);
  const shuffle = useRef<HTMLButtonElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const emptyTopics = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (error?.limit) capacity.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  const nextFocus = useRef<'reset' | { key: string; control: 'shelfKey' | 'refreshKey' | 'openKey' } | undefined>(
    undefined,
  );
  const facets = useBookFacets(origin, locale, !host);
  const { waiting } = facets;
  const choices = bookPlans({
    interests,
    hidden,
    host,
    day,
    phrases: view.phrases,
    facets: facets.terms,
  });
  // Start the guaranteed first window in parallel with metadata. Never speculate on an off-screen option.
  const pins = personal ? pinnedBookPlans(sidebar.settings, host) : [];
  const browse = !host && !pins.length && !interests.length && !view.phrases?.length;
  const keepSample = browse && opening === 'all' && (!view.requested.length || view.requested.includes('all'));
  const { candidates, visible } = bookShelfWindow(
    choices,
    pins,
    view.requested.length ? view.requested : (view.kept ?? (keepSample ? ['all'] : [])),
  );
  // A sibling can finish later in the same attempt. Preserve the first usable
  // selection without treating that arrival as a temporary change by the reader.
  useLayoutEffect(() => {
    if (!facets.partial || view.requested.length || !visible.some(({ kind }) => kind === 'facet')) return;
    const kept = visible.map(({ key }) => key);
    if (view.kept?.length !== kept.length || kept.some((key, i) => view.kept?.[i] !== key)) setView({ ...view, kept });
  }, [facets.partial, view, visible]);
  const first = view.requested.length ? (view.first ?? (keepSample ? 'all' : undefined)) : opening;
  const movable = !waiting
    ? visible
    : (resume && first !== 'all') || pins.length || view.phrases?.length
      ? []
      : visible.filter(
          (plan, index) =>
            index < 2 && (plan.kind === 'all' || (plan.kind === 'interest' && plan.topic.terms.length === 1)),
        );
  const plans = [...pins, ...movable];
  const results = useQueries(
    {
      queries: plans.map((plan) => {
        const language = planLanguage(plan, locale);
        const frontier = view.windows?.[previewKey(plan, locale)]?.cursor;
        const queryKey = [
          'book-discovery',
          owner,
          origin.boundary.id,
          plan.key,
          language,
          frontier,
          ...(plan.kind === 'all' ? [day] : []),
        ];
        return {
          ...queryOptions,
          queryKey,
          queryFn: async ({ signal }: { signal: AbortSignal }): Promise<PreviewWindow> => {
            const prior = origin.client.getQueryData<PreviewWindow>(queryKey);
            const previous = prior?.page;
            const next = previous?.state === 'ready' && !previous.books.length ? previous.next : undefined;
            const cursor =
              next ?? (previous?.state === 'preparing' ? previous.cursor : undefined) ?? prior?.cursor ?? frontier;
            const history = next ? rememberCursor(prior?.history, next) : prior?.history;
            const current = () => origin.boundary.active && origin.boundary.mounted && origin.boundary.lease.current();
            const read = async (): Promise<TopicPage> => {
              const actions = await import('./actions');
              if (!('topic' in plan))
                return actions.loadCataloguePreview({
                  data: {
                    locale,
                    selection: cataloguePreviewQuery(plan, day),
                    language,
                    ...(cursor ? { cursor } : {}),
                  },
                  signal,
                });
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
            };
            assertReaderCurrent(current, signal);
            const page = await read();
            assertReaderCurrent(current, signal);
            if (page.state === 'restart') return { page, cursor: undefined, history: undefined };
            if (
              page.state === 'ready' &&
              page.next &&
              (page.next === cursor || page.next === frontier || seenCursor(history, page.next))
            )
              return { page: { state: 'restart' }, cursor: undefined, history: undefined };
            return { page, cursor, history };
          },
        };
      }),
    },
    origin.client,
  );
  const pages = plans.map((plan, index) => {
    const query = results[index]!;
    const result: TopicPage | undefined = query.isError ? { state: 'unavailable' } : query.data?.page;
    // Keep a shelf's continuation under its original key until it supplies at least one work.
    const page =
      result?.state === 'ready' && !result.books.length && result.next
        ? { state: 'preparing' as const, cursor: result.next }
        : result;
    if (page?.state === 'ready' && (plan.kind === 'all' || plan.kind === 'text')) {
      const preview = bookPreview(
        page.books,
        page.next,
        view.windows?.[previewKey(plan, locale)],
        plan.kind === 'all' ? day : undefined,
      );
      return { plan, page: { ...page, books: preview.books }, query, more: preview.more };
    }
    return { plan, page, query };
  });
  const busy = facets.busy || results.some((query) => query.isFetching);
  // Preserve the first readable public shelf within this selection. An unrelated
  // late response must neither take its covers nor move the reader to another topic.
  const usable = pages.filter(({ page }) => page?.state === 'ready' && page.books.length);
  const returning = resume && returns.get(router) === resume && busy;
  const partial = busy || facets.failures.length > 0 || pages.some(({ page }) => page && page.state !== 'ready');
  // Even an empty final catalogue window can offer the way back to the first one.
  const retained = pages.find(
    ({ plan, page, more }) =>
      plan.key === first && page?.state === 'ready' && (page.books.length || (plan.kind === 'all' && more)),
  );
  const front = browse ? (retained ?? (partial && !returning ? usable[0] : undefined)) : undefined;
  const lead = front?.plan;
  const leadKey = lead?.key;
  useLayoutEffect(() => {
    if (!leadKey || first === leadKey) return;
    if (view.requested.length) setView((value) => ({ ...value, first: leadKey }));
    else setOpening(leadKey);
  }, [first, leadKey, view.requested.length]);
  // Keep the planner's chosen keys and replacement order independent of render order.
  const shelves = topicShelves(
    front && pages[0] !== front ? [front, ...pages.filter((page) => page !== front)] : pages,
    (plan) => !!plan.pin || plan === lead,
    (plan) => plan.kind === 'text',
  );
  const leading = !!lead && shelves[0]?.[0]?.plan === lead;
  useLayoutEffect(() => {
    const button = shuffle.current;
    if (!button?.matches(':focus-visible')) return;
    // Restoring a replaced sample can add cover navigation after the first layout.
    const frame = requestAnimationFrame(() => {
      if (button.matches(':focus-visible')) button.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [leading]);
  useLayoutEffect(() => {
    // Moving a choice out of an overlapping group can replace the activated control.
    if (!nextFocus.current || !root.current) return;
    // Reset can remove Shuffle. An authored Zone may have only a group of topics and no input.
    if (nextFocus.current === 'reset') {
      nextFocus.current = undefined;
      const target =
        shuffle.current ??
        direction.current ??
        root.current.querySelector<HTMLElement>('[role="group"] [aria-pressed="true"], [data-open-key]');
      target?.focus();
      return;
    }
    if (busy || sidebar.busy) return;
    const { key, control } = nextFocus.current;
    nextFocus.current = undefined;
    if (document.activeElement !== document.body) return;
    const targets = [
      ...root.current.querySelectorAll<HTMLElement>(
        '[data-shelf-key],[data-refresh-key],[data-open-key],[data-retry-key]',
      ),
    ];
    const choice =
      key === 'facets'
        ? (emptyTopics.current ??
          shuffle.current ??
          root.current.querySelector<HTMLAnchorElement>('[data-discovery-topic]') ??
          root.current.querySelector<HTMLButtonElement>('[data-retry-key]'))
        : targets.find(
            (item) => item.dataset[control] === key || (control === 'openKey' && item.dataset.retryKey === key),
          );
    const target = choice ?? targets[0] ?? root.current.querySelector('button');
    target?.focus();
    if (control === 'openKey') target?.scrollIntoView({ block: 'nearest' });
  }, [view, busy, sidebar.busy, pinIds, facets.updated]);
  useLayoutEffect(() => {
    if (!root.current || (busy && !leading) || !resume || returns.get(router) !== resume) return;
    const element = root.current;
    const restore = () => {
      if (returns.get(router) !== resume) return;
      if (!busy) returns.delete(router);
      restoreHistoryReturnFocus(router, 'book-directory', element, owner, (key) => {
        const links = [...element.querySelectorAll<HTMLAnchorElement>('a[href]')];
        // If the full list is now ready or the fact is gone, return to the same sample.
        const link =
          links.find((a) => (a.dataset.historyReturnKey ?? a.getAttribute('href')) === key) ??
          (!busy
            ? links.find((a) => a.dataset.openKey && key.startsWith('sample:' + a.dataset.openKey + ':'))
            : undefined);
        // Focus the title without opening its keyboard preview over neighboring covers.
        const title = link?.closest('h3');
        if (!title) return link;
        title.tabIndex = -1;
        return title;
      });
    };
    if (!leading) return restore();
    // The sample's overflow controls can add a row after measuring the mounted covers.
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [busy, leading, router, owner, resume]);
  // Continue sits outside the shelves and owns its own focus return. Keep only
  // this Discover entry's applied choices while its saved chapter is open.
  useLayoutEffect(() => {
    if (host || !personal) return;
    const { pathname, state } = router.history.location;
    const key = state.__TSR_key;
    if (!key || pathname !== `/${locale}/books`) return;
    return router.history.subscribe(({ action, location }) => {
      if (
        action.type === 'PUSH' &&
        location.state.__TSR_index === state.__TSR_index + 1 &&
        location.pathname.startsWith(pathname + '/') &&
        location.pathname.endsWith('/read')
      )
        returns.set(router, { key, owner, day, view, opening });
    });
  }, [host, personal, router, locale, owner, day, view, opening]);
  function capture(target: MouseEvent<HTMLAnchorElement> | string) {
    const key = router.history.location.state.__TSR_key;
    const href = typeof target === 'string' ? target : target.currentTarget.getAttribute('href');
    if (!key || !href) return;
    // Saving Search opens a new feed before its replacement link has mounted.
    const recorded =
      typeof target === 'string'
        ? rememberHistoryReturnTarget(router, 'book-directory', href, owner)
        : rememberHistoryReturnFocus(router, 'book-directory', target, owner, {
            link: target.currentTarget,
            key: target.currentTarget.dataset.historyReturnKey ?? href,
          });
    if (recorded) {
      returns.set(router, { key, owner, day, view, opening });
      return href;
    }
  }
  function remember(event: MouseEvent<HTMLAnchorElement>) {
    const href = capture(event);
    if (href) {
      event.preventDefault();
      void router.navigate({ href });
    }
  }
  async function updateShelf(plan: BookPlan, next: ReturnType<typeof toggleBookShelfPin>, keyboard = false) {
    setError(undefined);
    const report = (message: string) => setError({ key: plan.key, message, pins: pinIds });
    if (next === 'pin-limit')
      return setError({ key: plan.key, message: m.books_discovery_pin_limit(), pins: pinIds, limit: true });
    if (next === 'feed-limit') return report(m.feeds_limit());
    if (next === 'invalid' || !isSidebarSettings(next)) return report(m.feeds_topic_space());
    if (keyboard) nextFocus.current = { key: plan.key, control: 'shelfKey' };
    if (!(await sidebar.save?.(next, 'inline'))) report(m.sidebar_save_error());
  }
  const selected = (group: (typeof shelves)[number]) => group.find(({ plan }) => plan.key === view.active) ?? group[0]!;
  const catalogue = shelves.map(selected).find(({ plan, books }) => plan.kind === 'all' && books.length);
  const preparing = bookFacetProperties.filter((property) =>
    facets.failures.some(({ key, failure }) => failure.state === 'preparing' && (key === 'facets' || key === property)),
  );
  const available = visibleInterests(catalogue?.books.flatMap((book) => book.sampleTopics ?? []) ?? [], [
    ...hidden,
    ...interests,
    ...pins.flatMap((pin): DiscoveryTerm[] =>
      pin.kind === 'facet' ? [pin.facet] : 'topic' in pin ? pin.topic.terms : [],
    ),
  ]);
  const topics = [...new Map(available.map((term) => [interestKey(term), term])).values()];
  const labels =
    host?.available ??
    choices.flatMap((choice): DiscoveryTerm[] =>
      choice.kind === 'facet'
        ? [choice.facet]
        : 'topic' in choice && choice.topic.terms.length === 1
          ? choice.topic.terms
          : [],
    );
  // A tag link can have the same name as an available genre shelf.
  if (!host) labels.push(...topics.filter(({ property }) => preparing.includes(property)));
  const nameOf = (plan: BookPlan) =>
    plan.pin?.title ??
    ('topic' in plan
      ? topicName(plan.topic, labels)
      : plan.kind === 'text'
        ? plan.query
        : plan.kind === 'facet'
          ? termName(plan.facet, labels)
          : plan.kind === 'all'
            ? m.feeds_topic_catalogue()
            : m.search_sort_rating());
  const shelfFailures = pages.flatMap(({ plan, page, query }): FailedRead[] => {
    if (!page || page.state === 'ready') return [];
    return [
      {
        key: plan.key,
        label: nameOf(plan),
        failure: page,
        receipt: query.dataUpdatedAt,
        busy: query.isFetching,
        retry: () => {
          if (page.state === 'restart' && view.windows?.[previewKey(plan, locale)]?.cursor)
            advance(plan, { offset: 0 });
          else void query.refetch({ cancelRefetch: false });
        },
      },
    ];
  });
  // Coalesce simultaneous waits for the same shelves, using the latest of their deadlines.
  const together = (reads: FailedRead[]) =>
    reads.length > 1 && reads.every(({ failure }) => failure.state === 'preparing');
  const failures = [...shelfFailures, ...facets.failures];
  const notices =
    !shelves.length && together(failures)
      ? [failures]
      : together(facets.failures)
        ? [...shelfFailures.map((read) => [read]), facets.failures]
        : failures.map((read) => [read]);
  const alternatives = candidates.filter((choice) => !visible.includes(choice));
  const temporary =
    !!Object.values(view.windows ?? {}).some((pos) => pos.offset > 0 || pos.cursor) ||
    view.requested.some((key) => !pins.some((pin) => pin.key === key)) ||
    (!!view.active && shelves.some((group) => group.length > 1 && group.some(({ plan }) => plan.key === view.active)));
  const empty = pages.filter(
    ({ page, plan }) =>
      !plan.pin &&
      plan !== lead &&
      plan.kind !== 'text' &&
      page?.state === 'ready' &&
      !page.books.length &&
      !page.next &&
      (plan.key === view.active || view.requested.includes(plan.key)),
  );
  function swap(plan: BookPlan, keyboard: boolean) {
    const requested = changePlans(candidates, visible, plan.key);
    const active = requested[visible.indexOf(plan)];
    if (leading && keyboard && active) nextFocus.current = { key: active, control: 'openKey' };
    setView({ ...view, requested, active });
  }
  function advance(plan: BookPlan, position: PreviewPosition) {
    setView({ ...view, windows: { ...view.windows, [previewKey(plan, locale)]: position } });
  }
  function showText(phrases: TextPlan[]) {
    const requested = phrases.map(({ key }) => key);
    // Retire replaced phrases but leave other visible shelves at their current positions.
    const windows = { ...view.windows };
    for (const { key } of view.phrases ?? [])
      if (!requested.includes(key) && !pins.some((pin) => pin.key === key)) delete windows[key];
    setView({ phrases, requested, windows, active: requested[0], ...(view.kept && { kept: view.kept }) });
  }
  // Key the toolbar alongside the shelves so shuffling them keeps keyboard focus.
  const rows: ((typeof shelves)[number] | 'controls')[] = [...shelves];
  // On a short phone the retry may be the last visible row. Put the recovered
  // selection there when the only remaining control is for the missing list.
  const retryOnly = facets.partial && !alternatives.length && !temporary && !shelfFailures.length;
  const priority = leading
    ? retryOnly
      ? shelves.length
      : 1
    : host
      ? 0
      : shelves.filter(([first]) => first?.plan.pin).length;
  rows.splice(priority, 0, 'controls');
  const otherChoices = temporary && alternatives.length > 0 && (
    <div className={cn('flex min-w-0 items-center gap-1.5', leading ? 'flex-wrap' : 'overflow-x-auto')}>
      <span
        role={leading ? undefined : 'status'}
        className={cn('me-1 text-sm text-muted-foreground', leading ? 'basis-full' : 'shrink-0')}
      >
        {leading ? m.books_discovery_explore() : m.books_discovery_temporary()}
      </span>
      {alternatives.slice(0, 6).map((plan) => (
        <Button
          key={plan.key}
          variant="secondary"
          size="sm"
          className="ui-touch-target h-auto max-w-full whitespace-normal rounded-full py-1.5"
          onClick={(event) => {
            if (leading && !event.detail) nextFocus.current = { key: plan.key, control: 'openKey' };
            setView({
              ...view,
              requested: changePlans(candidates, visible, visible[0]?.key, plan.key),
              active: plan.key,
            });
          }}
        >
          <bdi className="min-w-0 wrap-anywhere">{nameOf(plan)}</bdi>
        </Button>
      ))}
    </div>
  );
  const controls = (
    <Fragment key="controls">
      {((host && personal) || temporary || (!waiting && alternatives.length > 0)) && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div ref={toolbar} className="flex scroll-mt-20 scroll-mb-52 flex-wrap items-center gap-1">
            {!waiting && alternatives.length > 0 && (
              <Button
                ref={shuffle}
                variant="outline"
                size="sm"
                className="ui-touch-target scroll-my-20"
                onClick={() => {
                  const requested = changePlans(candidates, visible);
                  // Leave room below the activated control for the two new choices or their retries.
                  if (lead?.kind === 'all' && requested.includes('all'))
                    toolbar.current?.scrollIntoView({ block: 'nearest' });
                  setView({ ...view, requested, first: undefined });
                }}
              >
                <Shuffle aria-hidden /> {m.books_discovery_shuffle()}
              </Button>
            )}
            {temporary && (
              <Button
                variant="ghost"
                size="sm"
                aria-describedby={pins.length ? resetHint : undefined}
                className="ui-touch-target h-auto max-w-full whitespace-normal py-1.5 text-start"
                onClick={(event) => {
                  direction.current?.form?.reset();
                  if (!event.detail) nextFocus.current = 'reset';
                  setView(view.kept ? { ...initial, kept: view.kept } : initial);
                }}
              >
                <RotateCcw aria-hidden /> {host ? m.books_discovery_reset_previews() : m.books_discovery_reset()}
              </Button>
            )}
            {temporary && pins.length > 0 && (
              <span id={resetHint} className="text-sm text-muted-foreground">
                {m.books_discovery_reset_pins()}
              </span>
            )}
          </div>
          {temporary && !pins.length && (leading || !alternatives.length) && (
            <span role="status" className="text-sm text-muted-foreground">
              {m.books_discovery_temporary()}
            </span>
          )}
          {personal && host && <InterestEditor choices={host.available} compact={temporary} />}
        </div>
      )}
      {!leading && otherChoices}
      {view.checkedTopics && !facets.waiting && !facets.failures.length && !facets.terms.length && !!shelves.length && (
        <p
          ref={emptyTopics}
          tabIndex={-1}
          role="status"
          className="min-h-11 scroll-my-20 content-center text-sm text-muted-foreground"
        >
          {m.books_discovery_topics_empty()}
        </p>
      )}
      {notices.map((reads) => {
        const { label, failure, metadata } = reads[0]!;
        const key = metadata && reads.length > 1 ? 'facets' : reads[0]!.key;
        const retryAt = Math.max(...reads.map((read) => read.failure.retryAt ?? 0)) || undefined;
        return (
          <BookReadNotice
            key={key}
            retryKey={key}
            surface={metadata ? 'facets' : 'discovery'}
            preparingText={
              key === 'schema:keywords'
                ? m.books_discovery_tags_preparing()
                : key === 'schema:genre'
                  ? m.books_discovery_genres_preparing()
                  : undefined
            }
            failure={{ ...failure, retryAt }}
            receipt={JSON.stringify(reads.map(({ key, receipt }) => [key, receipt]))}
            label={reads.length === 1 ? label : undefined}
            busy={reads.some((read) => read.busy)}
            retry={(keyboard) => {
              if (!origin.boundary.active || !origin.boundary.mounted || !origin.boundary.lease.current()) return;
              if (metadata && failure.state !== 'preparing') setView((view) => ({ ...view, checkedTopics: true }));
              else if (failure.state !== 'preparing' && reads.length === 1 && leading && shelves.length > 1)
                setView({ ...view, active: key });
              if (keyboard) nextFocus.current = { key: metadata ? 'facets' : key, control: 'openKey' };
              for (const read of reads) read.retry();
            }}
          />
        );
      })}
    </Fragment>
  );
  return (
    <div ref={root} data-slot="book-interests" className="min-w-0 space-y-4 pb-4">
      {!host && (
        <BookDirectionForm
          input={direction}
          settings={personal ? sidebar.settings : undefined}
          pins={pins}
          current={view.phrases}
          apply={showText}
        />
      )}
      {rows.map((group) => {
        if (group === 'controls') return controls;
        const { plan, books, source, shared } = selected(group);
        const name = nameOf(plan);
        const showScope = group.length > 1 || shared.length > 0;
        const allLabel =
          plan.kind === 'all' && (!plan.pin || name === m.feeds_topic_catalogue())
            ? m.books_discovery_full()
            : showScope && plan.kind !== 'text' && plan.kind !== 'all'
              ? m.books_discovery_selection({ label: name })
              : m.subject_view_all({ label: name });
        const reason = shelfReason(plan, interests);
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
            : discoverySearchHref(locale, catalogueSearch(catalogueQuery(plan), planLanguage(plan, locale)));
        const signInHref = origin.session.state === 'signed-out' ? websiteSignInHref(href) : undefined;
        const pinLabel = plan.pin
          ? m.books_discovery_unpin({ label: name })
          : personal && savedShelfId(sidebar.settings, plan, locale)
            ? m.books_discovery_pin({ label: name })
            : m.books_discovery_save_pin({ label: name });
        const swapLabel = m.books_discovery_swap({ label: name });
        const hideLabel = m.books_discovery_hide({ label: name });
        const current = pages.find((item) => item.plan === plan);
        const more = current?.more;
        const canSwap = !more && !plan.pin && plan.kind !== 'text' && !waiting && alternatives.length > 0;
        const compactPin = plan.pin && !more && !books.length && shared.length > 0;
        const moreLabel = m.books_discovery_more({ label: name });
        const removeLabel = m.books_discovery_remove({ label: name });
        const twoRows =
          (plans.length === 1 || plan === lead) && !plan.pin && plan.kind === 'all' && books.length === shelfSize;
        return (
          <section
            key={group[0]!.plan.key}
            aria-label={name}
            className={cn(
              '@container/shelf min-w-0 space-y-2.5',
              // Keep title links above the fixed phone navigation even on short screens.
              ((plan.kind === 'all' && books.length > 1) || (plan === lead && plan.kind === 'facet')) && [
                'max-sm:[@media(max-height:40rem)]:[&_[data-slot=cover-card-text]]:contents',
                'max-sm:[@media(max-height:40rem)]:[&_[data-slot=cover-card-text]>h3]:order-first',
                'max-sm:[@media(max-height:40rem)]:[&_[data-slot=cover-card]]:gap-1.5',
                'max-[23rem]:[@media(max-height:40rem)]:[&_[data-slot=cover-card-title]>span]:line-clamp-3',
                'max-[23rem]:[@media(max-height:40rem)]:[&_[data-slot=cover-card-title]>span]:min-h-[3lh]',
              ],
              // Reflow the same named row and links, keeping their focus and keyboard behavior.
              twoRows && [
                'max-sm:[&_[data-slot=cover-row]]:grid max-sm:[&_[data-slot=cover-row]]:grid-cols-3',
                'max-sm:[&_[data-slot=cover]]:max-w-[25vw] max-sm:[&_[data-slot=cover-card-text]]:gap-0',
                'max-sm:[@media(min-height:40rem)]:[&_[data-slot=cover-card-title]>span]:min-h-0',
              ],
            )}
          >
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
                    <bdi className="min-w-0 wrap-anywhere">
                      {option.kind === 'all' ? m.books_discovery_preview() : nameOf(option)}
                    </bdi>
                  </Button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
              <h2
                className={cn(
                  'col-span-2 min-w-0 font-semibold @md/shelf:col-span-1',
                  compactPin && '@xs/shelf:col-span-1',
                )}
              >
                <a
                  className="ui-touch-target inline-flex min-w-0 max-w-full scroll-my-20 items-center gap-2 text-lg/6 underline-offset-4 hover:underline"
                  href={href}
                  data-open-key={plan.key}
                  data-discovery-topic={plan.kind === 'facet' && !plan.pin ? true : undefined}
                  aria-label={allLabel}
                  onClick={remember}
                >
                  <bdi className="min-w-0 wrap-anywhere">{showScope ? allLabel : name}</bdi>
                  <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                </a>
              </h2>
              <p className="col-start-1 text-sm text-muted-foreground wrap-anywhere">
                {reason}
                {source && (
                  <>
                    {' '}
                    · <bdi>{source}</bdi>
                  </>
                )}
                {!books.length && shared.length > 0 && ' · ' + m.books_discovery_above()}
              </p>
              <div
                className={cn(
                  'col-start-2 row-start-2 flex items-center gap-1 @md/shelf:row-span-2 @md/shelf:row-start-1',
                  compactPin && '@xs/shelf:row-span-2 @xs/shelf:row-start-1',
                )}
              >
                {more && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-control"
                    aria-label={moreLabel}
                    title={moreLabel}
                    disabled={current?.query.isFetching}
                    data-refresh-key={plan.key}
                    onClick={(event) => {
                      if (!event.detail && more.cursor !== view.windows?.[previewKey(plan, locale)]?.cursor)
                        nextFocus.current = { key: plan.key, control: 'refreshKey' };
                      advance(plan, more);
                    }}
                  >
                    <RefreshCw aria-hidden />
                  </Button>
                )}
                {!plan.pin && plan.kind === 'text' && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-control"
                    aria-label={removeLabel}
                    title={removeLabel}
                    onClick={(event) => {
                      showText(view.phrases?.filter(({ key }) => key !== plan.key) ?? []);
                      if (!event.detail) direction.current?.focus();
                    }}
                  >
                    <X aria-hidden />
                  </Button>
                )}
                {/* Keep the reason's line breaks stable while the swap action becomes available. */}
                {plan === lead && !more && !canSwap && <span aria-hidden className="ui-control w-9" />}
                {canSwap && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-control"
                    aria-label={swapLabel}
                    title={swapLabel}
                    onClick={(event) => swap(plan, !event.detail)}
                  >
                    <RefreshCw aria-hidden />
                  </Button>
                )}
                {!plan.pin && personal && sidebar.save && term && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-control"
                    aria-label={hideLabel}
                    title={hideLabel}
                    disabled={sidebar.busy}
                    onClick={() =>
                      void updateShelf(plan, { ...sidebar.settings, hiddenBookInterests: [...hidden, term] })
                    }
                  >
                    <EyeOff aria-hidden />
                  </Button>
                )}
                {personal && sidebar.save && (
                  <Button
                    variant={plan.pin ? 'secondary' : 'ghost'}
                    size="icon"
                    className="ui-control"
                    aria-pressed={!!plan.pin}
                    data-shelf-key={plan.key}
                    aria-label={pinLabel}
                    title={pinLabel}
                    disabled={sidebar.busy}
                    onClick={(event) =>
                      void updateShelf(
                        plan,
                        toggleBookShelfPin(
                          sidebar.settings,
                          plan,
                          locale,
                          'topic' in plan ? topicFeedName(plan.topic, host?.listTitle || source, name) : name,
                        ),
                        event.detail === 0,
                      )
                    }
                  >
                    {plan.pin ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                  </Button>
                )}
                {'topic' in plan ? (
                  <TopicAction
                    key={plan.key}
                    compact
                    topic={plan.topic}
                    source={source || m.feeds_topic_catalogue()}
                    listTitle={host?.listTitle}
                    onOpen={capture}
                    signInHref={signInHref}
                  />
                ) : (
                  <SaveSearchFeed
                    compact
                    locale={locale}
                    state={catalogueSearch(catalogueQuery(plan), planLanguage(plan, locale))}
                    title={name}
                    onOpen={capture}
                    signInHref={signInHref}
                  />
                )}
              </div>
            </div>
            {error?.key === plan.key && error.pins === pinIds && (
              <div ref={capacity} className="scroll-mb-20 space-y-1.5 text-sm">
                <p role="alert">{error.message}</p>
                {error.limit && (
                  <UnpinChoices
                    pins={sidebar.settings.bookShelfPins ?? []}
                    locked={sidebar.busy}
                    unpin={(id, keyboard) => {
                      // Keep the attempted shelf in view so the reader can finish pinning it.
                      setView({
                        ...view,
                        active: plan.key,
                        requested: [plan.key, ...view.requested.filter((key) => key !== plan.key)],
                      });
                      void updateShelf(plan, removeBookShelfPin(sidebar.settings, id), keyboard);
                    }}
                  />
                )}
              </div>
            )}
            {books.length > 0 && (
              <Books
                topic={'topic' in plan ? plan.topic : undefined}
                books={books}
                remember={remember}
                preview={name}
                synopses={plan.kind === 'all' || plan.kind === 'text'}
              />
            )}
            {shared.length > 0 && (
              <SharedBooks
                books={shared}
                withCovers={books.length > 0}
                topic={'topic' in plan ? plan.topic : undefined}
                shelf={plan.key}
                remember={remember}
              />
            )}
            {plan === catalogue?.plan && <SampleTopicLinks {...{ plan, topics, preparing, labels, remember }} />}
            {!books.length && !shared.length && (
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
              <Button variant="outline" size="sm" onClick={(event) => swap(plan, !event.detail)}>
                {m.books_discovery_swap({ label: nameOf(plan) })}
              </Button>
            )}
          </div>
        ))}
      {leading && otherChoices}
      {busy && !failures.length && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.candidate_loading()}
        </p>
      )}
      {!busy && !failures.length && !shelves.length && choices.length > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {interests.length ? m.feeds_topic_empty() : m.concept_explore_page_empty()}
        </p>
      )}
    </div>
  );
}
