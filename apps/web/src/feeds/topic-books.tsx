import { useQueries } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { CoverCard, CoverGrid, CoverRow } from '@rezics/ui/cover-card';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, RefreshCw, Shuffle } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { m } from '../paraglide/messages.js';
import { topicName } from './interest-label';
import { getLocale } from '../paraglide/runtime.js';
import { discoverySearchHref } from '../search/search-params';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { subjectHref } from '../subject/subject-href';
import { zoneRouteHref, zoneSubjectHref } from '../zones/visit';
import { firstPosition, targetPosition, type Position } from './reading';
import { InterestEditor, TopicAction } from './topic-editor';
import {
  bookSearch,
  interestKey,
  matchingInterests,
  topicKey,
  topicPlans,
  topicQuery,
  topicSelection,
  topicShelves,
  type Interest,
  type Topic,
  type TopicBook,
  type TopicFeed,
  type TopicPage,
  type TopicZone,
} from './topics';

const operations = ['follow.list'] as const;
const returns = new WeakMap<
  AnyRouter,
  { key: string; owner: string; offset: number; active: string | undefined; position: Position }
>();

function topicHref(topic: Topic, locale: string) {
  const { zone, terms } = topic;
  return zone
    ? zoneRouteHref(locale, zone.id, zone.route, undefined, topicSelection(zone, terms), zone.node)
    : discoverySearchHref(locale, bookSearch(terms, locale));
}

function useTopics(address: string, choices: Interest[], zone?: TopicZone, feed?: TopicFeed, revision?: string) {
  const locale = getLocale();
  const origin = useReaderCurrentOrigin(address, operations);
  const router = useRouter();
  const admission = origin.admissionKey(0);
  const owner = JSON.stringify([admission, locale, address]);
  const [resume] = useState(() => {
    const last = returns.get(router);
    return last?.owner === owner && last.key === router.history.location.state.__TSR_key ? last : undefined;
  });
  const [position, move] = useState(resume?.position ?? firstPosition());
  const [view, change] = useState({ owner, offset: resume?.offset ?? 0, active: resume?.active });
  const { offset, active } = view.owner === owner ? view : { offset: 0, active: undefined };
  const plans = feed ? [feed] : topicPlans(choices, offset, zone);
  const enabled = origin.hydrated && !!origin.subject && !!origin.session.csrfToken && !!origin.allowed[0];
  const results = useQueries(
    {
      queries: plans.map((plan) => {
        const queryKey = ['book-topics', owner, origin.boundary.id, topicKey(plan), position.cursor];
        return {
          queryKey,
          enabled,
          networkMode: 'always' as const,
          retry: false,
          gcTime: 0,
          refetchOnWindowFocus: false,
          queryFn: async ({ signal }: { signal: AbortSignal }): Promise<TopicPage> => {
            const { loadTopic } = await import('./actions');
            const token = origin.credential(0);
            assertReaderCurrent(() => origin.current(0), signal);
            if (!token || !origin.subject) return { state: 'denied' };
            // A preparation cursor advances the same page. It is never a new page in the reader's trail.
            const prior = origin.client.getQueryData<TopicPage>(queryKey);
            const cursor = prior?.state === 'preparing' ? (prior.cursor ?? position.cursor) : position.cursor;
            const page = await loadTopic({
              data: {
                locale,
                subject: origin.subject,
                ...topicQuery(plan),
                ...(revision ? { revision } : {}),
                ...(cursor ? { cursor } : {}),
              },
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
  const current = enabled && origin.current(0, false);
  const busy = results.some((query) => query.isFetching);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!current || !root.current || busy || !resume || returns.get(router) !== resume) return;
    returns.delete(router);
    const element = root.current;
    restoreHistoryReturnFocus(router, 'home-feed', element, owner, (key) =>
      [...element.querySelectorAll<HTMLAnchorElement>('a[href]')].find((a) => a.getAttribute('href') === key),
    );
  }, [busy, router, current, owner, resume]);
  function remember(event: MouseEvent<HTMLAnchorElement>) {
    const link = event.currentTarget;
    const key = router.history.location.state.__TSR_key;
    const href = link.getAttribute('href');
    if (key && href && rememberHistoryReturnFocus(router, 'home-feed', event, owner, { link, key: href })) {
      returns.set(router, { key, owner, offset, position, active });
      event.preventDefault();
      void router.navigate({ href });
    }
  }

  const pages = plans.map((plan, index) => {
    const query = results[index]!;
    const page: TopicPage | undefined = query.isError ? { state: 'unavailable' } : query.data;
    return { plan, page, query };
  });
  const incomplete = pages.filter(({ page }) => page?.state !== 'ready');
  const preparing = incomplete.some(({ page }) => page?.state === 'preparing');
  const restart = incomplete.some(({ page }) => page?.state === 'restart');
  const denied = incomplete.some(({ page }) => page?.state === 'denied');
  const notice = incomplete.length > 0 && (
    <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {busy
        ? m.candidate_loading()
        : denied
          ? m.public_account_denied()
          : preparing
            ? m.feeds_topic_preparing()
            : restart
              ? m.feeds_changed()
              : m.feeds_topic_unavailable()}
      {!busy && !denied && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (restart && position.cursor) move(firstPosition());
            else for (const { query } of incomplete) void query.refetch();
          }}
        >
          {restart ? m.home_feed_restart() : m.library_follow_retry()}
        </Button>
      )}
    </div>
  );
  return {
    current,
    busy,
    root,
    remember,
    pages,
    notice,
    position,
    move,
    active,
    admission,
    select: (active: string) => change({ owner, offset, active }),
    rotate: () => change({ owner, offset: (offset + 1) % choices.length, active: undefined }),
  };
}

function Books({
  books,
  topic,
  remember,
  preview,
}: {
  books: TopicBook[];
  topic: Topic;
  remember: (event: MouseEvent<HTMLAnchorElement>) => void;
  preview?: boolean;
}) {
  const locale = getLocale();
  const cards = books.map(({ id, title, summary, language }) => {
    const label = title || m.subject_value_unlabelled();
    const href = topic.zone
      ? zoneSubjectHref(locale, topic.zone.id, id) + '?' + new URLSearchParams({ via: topicHref(topic, locale) })
      : subjectHref({ id, label }, locale).href;
    return (
      <CoverCard
        key={id}
        title={label}
        {...(language ? { titleLang: language } : {})}
        href={href}
        onClick={remember}
        compactTitle
        cover={{
          subject: coverSubject(id, label, summary, 'schema:Book'),
          cover: coverOf(summary),
          src: coverSrc,
          labels: {
            withheld: m.subject_cover_withheld(),
            reveal: m.subject_cover_reveal(),
            credit: m.subject_cover_credit(),
            via: m.subject_cover_via(),
          },
        }}
      />
    );
  });
  return preview ? (
    <CoverRow label={topicName(topic)} role="group" ratio="5:7">
      {cards}
    </CoverRow>
  ) : (
    <CoverGrid ratio="5:7">{cards}</CoverGrid>
  );
}

function Shelves({
  address,
  choices,
  zone,
  available,
  revision,
}: {
  address: string;
  revision: string | undefined;
  choices: Interest[];
  zone: TopicZone | undefined;
  available: Interest[] | undefined;
}) {
  const { current, pages, notice, rotate, root, remember, active, select, admission } = useTopics(
    address,
    choices,
    zone,
    undefined,
    revision,
  );
  if (!current) return null;
  const sections = topicShelves(pages).map((group) => {
    const { plan, books, source } = group.find(({ plan }) => topicKey(plan) === active) ?? group[0]!;
    const name = topicName(plan, choices);
    return (
      <section key={topicKey(group[0]!.plan)} className="min-w-0 space-y-2" aria-label={name}>
        {group.length > 1 && (
          <div role="group" aria-label={m.feeds_topic_heading()} className="flex min-w-0 flex-wrap gap-1.5">
            {group.map(({ plan: option }) => (
              <Button
                key={topicKey(option)}
                aria-pressed={option === plan}
                variant={option === plan ? 'default' : 'outline'}
                size="sm"
                className="ui-touch-target h-auto max-w-full whitespace-normal rounded-full py-2 text-start"
                onClick={() => select(topicKey(option))}
              >
                <bdi className="min-w-0 wrap-anywhere">{topicName(option, choices)}</bdi>
              </Button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h3 className="min-w-0 font-semibold wrap-anywhere">
            <a
              className="ui-touch-target inline-flex min-w-0 items-center gap-2 underline-offset-4 hover:underline"
              href={topicHref(plan, getLocale())}
              aria-label={m.subject_view_all({ label: name })}
              onClick={remember}
            >
              <bdi>{group.length === 1 ? name : m.home_see_all()}</bdi>
              <ArrowRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
            </a>
          </h3>
          <TopicAction key={topicKey(plan)} topic={plan} source={source || m.feeds_topic_catalogue()} />
        </div>
        {books.length > 0 ? (
          <Books topic={plan} books={books} remember={remember} preview />
        ) : (
          <p className="text-sm text-muted-foreground">{m.concept_explore_page_empty()}</p>
        )}
      </section>
    );
  });
  return (
    <div ref={root} data-slot="book-interests" className="min-w-0 space-y-3 border-t py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        {!!choices.length && <h2 className="text-xl font-semibold">{m.feeds_topic_heading()}</h2>}
        <div className="flex flex-wrap items-center gap-1">
          {choices.length > 2 && (
            <Button variant="ghost" size="sm" className="ui-touch-target" onClick={rotate}>
              <Shuffle aria-hidden />
              {m.feeds_topic_next()}
            </Button>
          )}
          <InterestEditor key={admission} choices={available} />
        </div>
      </div>
      {sections}
      {notice ||
        (!!choices.length && !sections.length && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.feeds_topic_empty()} <bdi>{pages[0] && topicName(pages[0].plan, choices)}</bdi>
          </p>
        ))}
    </div>
  );
}

type Host = { zone: TopicZone; revision: string; available: Interest[] };
export function BookInterests({ host }: { host?: Host }) {
  const { enabled, pending, failed, settings, save, feedSession } = useContext(SidebarContext);
  if (!enabled || !feedSession || pending || failed) return null;
  const choices = matchingInterests(settings.interests ?? [], host?.available);
  if (!choices.length && !save) return null;
  const address = JSON.stringify(['topics', host?.zone, host?.revision, choices.map(interestKey)]);
  return (
    <Shelves
      key={JSON.stringify([host?.zone, host?.revision])}
      address={address}
      revision={host?.revision}
      choices={choices}
      zone={host?.zone}
      available={host?.available}
    />
  );
}

export function TopicReader({ feed }: { feed: TopicFeed }) {
  const address = JSON.stringify([feed.id, topicKey(feed)]);
  const { current, pages, busy, root, notice, remember, move, position } = useTopics(address, [], feed.zone, feed);
  if (!current) return null;
  const { page, query } = pages[0]!;
  const source =
    (page?.state === 'ready' && page.source) || (feed.zone ? m.feeds_topic_zone() : m.feeds_topic_catalogue());
  const ready = page?.state === 'ready' ? page : undefined;
  // A saved alias must still be authorized on every read. Links use the current primary route.
  const destination =
    feed.zone && ready?.primaryRoute !== undefined
      ? { ...feed, zone: { ...feed.zone, route: ready.primaryRoute } }
      : feed;
  const stalled = ready?.next && (ready.next === position.cursor || position.trail.prior.includes(ready.next));
  return (
    <div
      ref={root}
      data-slot="book-topic-feed"
      tabIndex={-1}
      className="min-w-0 scroll-mt-24 space-y-4 px-3 py-3 sm:px-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
          {ready ? (
            <a className="underline underline-offset-4" href={topicHref(destination, getLocale())} onClick={remember}>
              {source}
            </a>
          ) : (
            source
          )}
          {' · '}
          <bdi>{topicName(feed)}</bdi>
        </div>
        <div className="flex items-center gap-1">
          <TopicAction topic={feed} source={source} edit={feed} />
          {ready && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={m.creator_offers_refresh()}
              disabled={busy}
              onClick={() => (position.cursor ? move(firstPosition()) : void query.refetch())}
            >
              <RefreshCw aria-hidden />
            </Button>
          )}
        </div>
      </div>
      {notice}
      {ready && (
        <div aria-busy={busy}>
          {ready.books.length ? (
            <Books books={ready.books} topic={destination} remember={remember} />
          ) : (
            <p role="status" className="text-muted-foreground">
              {ready.next || position.cursor ? m.concept_explore_page_empty() : m.feeds_topic_empty()}
            </p>
          )}
          <VisitedPageNavigation
            current={position.cursor}
            offered={ready.next}
            section={feed.title}
            trail={position.trail}
            busy={busy}
            onSelect={(cursor, direction) => {
              move(targetPosition(position, cursor, direction));
              root.current?.focus({ preventScroll: true });
              root.current?.scrollIntoView({ block: 'start' });
            }}
          />
        </div>
      )}
      {(stalled || (!ready && !busy && position.cursor && page?.state !== 'restart')) && (
        <Button variant="outline" onClick={() => move(firstPosition())}>
          {m.home_feed_restart()}
        </Button>
      )}
    </div>
  );
}
