import { BuyerHistoryVisit } from '../checkout/buyer-history-visit';
import { checkoutCurrentVisit } from '../session/index';
import { VideoReaderContext } from '../video/sources';
import { storyVideoReader } from './support/video-reader';
import { WorkAudienceProvider, workAudienceFixtures } from './support/work-audience-fixture';
import { useStoryVisitor, type StoryVisitor } from './support/visitor';
import { StorySavedResources } from './support/story-saved-resources';
import { SettingsAccounts } from '../routes/-settings-accounts';
import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { selectHomeFeedStory, type HomeFeedStory } from '../kernel/fake/home-feed-stories';
import { prepareZoneFollow } from '../kernel/fake/zone-follow';
import { setLabelCatalogueStory } from '../kernel/fake/library-labels';
import { resetLabelAssignmentStory } from '../kernel/fake/library-label-assignments';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  type AnyRouter,
} from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StoryObj } from '@storybook/react-vite';
import { anonymousReadMode, type ReadCredentialMode } from '../reader/lifetime/contract';
import { sessionQuery } from '../session/query';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import '../../.storybook/route-root';
import { routeTree } from '../routeTree.gen';
import { setStoryRequestContext } from '../../.storybook/react-start';
import { LocaleProvider, useLocale } from '@rezics/ui/locale';
import {
  deLocalizeUrl,
  extractLocaleFromUrl,
  getLocale,
  isLocale,
  localizeUrl,
  setLocale,
} from '../paraglide/runtime.js';
import { deletedOrganizationThreadId } from '../kernel/fake';
import { PendingPage } from '../shell/pending';
import { DefaultReaderProvider } from '../shell/default-reader';
import { searchFacetStoryPaths } from '../kernel/fake/search-facets';
import { selectLabelStory } from '../kernel/fake/library-labels';
import { selectRatingsFixture, type RatingsFixtureName } from '../kernel/fake/ratings';
import { threadHref } from '../threads/thread-href';
import { RatingsPreviewContext } from '../features/pages/subject-ratings-view';
import { PUBLIC_RATING_SCALE, type Ratings, type RatingSources } from '../features/pages/subject-ratings';
import { prepareLikes } from '../kernel/fake/like-choice';
import { storySubjects } from '../kernel/story-subjects';
import searchEmptyRecording from '../kernel/recorded/search-empty.json';
import searchRecording from '../kernel/recorded/search.json';
import searchTypedRecording from '../kernel/recorded/search-typed.json';
import subjectRecording from '../kernel/recorded/subject.json';
import threadRecording from '../kernel/recorded/thread.json';
import threadHistoryRecording from '../kernel/recorded/thread-history-thread.json';
import threadOwnedRecording from '../kernel/recorded/thread-owned.json';
import threadOwnedPostsRecording from '../kernel/recorded/thread-owned-posts.json';
import offerRecording from '../kernel/recorded/offer.json';
import offerCjkRecording from '../kernel/recorded/offer-cjk.json';
import orderFailedRecording from '../kernel/recorded/order-failed.json';
import orderPaidRecording from '../kernel/recorded/order-paid.json';
import orderPendingRecording from '../kernel/recorded/order-pending.json';
import libraryChangesRecording from '../kernel/recorded/library-progress-changes.json';
import libraryCollectionMembersRecording from '../kernel/recorded/library-collection-members.json';
import libraryCollectionRecording from '../kernel/recorded/library-collection.json';
import libraryCollectionsRecording from '../kernel/recorded/library-collections.json';
import libraryCopiesRecording from '../kernel/recorded/library-copies.json';
import libraryEntriesRecording from '../kernel/recorded/library-entries.json';
import libraryFollowsRecording from '../kernel/recorded/library-follows.json';
import libraryLogRecording from '../kernel/recorded/library-published-log.json';
import libraryProgressSessionRecording from '../kernel/recorded/library-progress-session.json';
import libraryProgressSessionsRecording from '../kernel/recorded/library-progress-sessions.json';
import { m } from '../paraglide/messages.js';
import { subjectHref } from '../subject/subject-href';
import { PageVisitBinding } from '../subject/page-visit-binding';
import { bindPreviewNavigation, createPreviewHistory, type PreviewNewTabs } from './support/preview-navigation';

const missingSubjectId = '00000000-0000-4000-8000-000000000000';

const PatternChildren = createContext<ReactNode>(null);

function PatternRoot() {
  return <PageVisitBinding>{useContext(PatternChildren)}</PageVisitBinding>;
}

const patternRoute = createRootRoute({ component: PatternRoot });

export const pagePaths = {
  home: '/',
  shell: '/',
  subject: subjectHref(
    { id: subjectRecording.subject.id, label: subjectRecording.subject.labels.en ?? 'Subject' },
    'en',
  ).href.replace(/^\/en/, ''),
  'missing-subject': `/subjects/${missingSubjectId}`,
  thread: threadHref(threadRecording.thread),
  'thread-history': threadHref(threadHistoryRecording.thread),
  'thread-owned': threadHref(threadOwnedRecording.thread),
  'thread-deleted-organization': threadHref({
    id: deletedOrganizationThreadId,
    title: threadOwnedRecording.thread.title,
  }),
  'discussion-new': `/discussions/new/${PAGE_GLOBAL_CONTEXT}`,
  offer: `/offers/${offerRecording.offer.id}`,
  'offer-cjk': `/offers/${offerCjkRecording.offer.id}`,
  'order-paid': `/orders/${orderPaidRecording.order.id}?checkout=success`,
  'order-pending': `/orders/${orderPendingRecording.order.id}?checkout=success`,
  'order-canceled': `/orders/${orderPendingRecording.order.id}?checkout=canceled`,
  'order-failed': `/orders/${orderFailedRecording.order.id}`,
  search: `/search?q=${encodeURIComponent(searchRecording.query)}`,
  'search-typed': `/search?q=${encodeURIComponent(searchTypedRecording.query)}&type=${encodeURIComponent(searchTypedRecording.filterType)}`,
  'search-rating': '/search?q=Kokoro&sort=rating',
  'search-empty': `/search?q=${encodeURIComponent(searchEmptyRecording.query)}`,
  'search-facets': searchFacetStoryPaths.results,
  'search-facet-active': searchFacetStoryPaths.active,
  'search-no-results': searchFacetStoryPaths.noResults,
  'search-empty-query': searchFacetStoryPaths.emptyQuery,
  'library-entries': '/library',
  'library-collections': '/library/collections',
  'library-labels': '/library/labels',
  'library-copies': '/library/copies',
  'library-following': '/library/following',
  'library-progress': `/library/progress?subjectId=${libraryProgressSessionsRecording.progressSessions[0]?.subjectId}`,
  'library-progress-session': `/library/progress/${libraryProgressSessionRecording.progressSession.id}`,
  'library-collection': `/collections/${libraryCollectionRecording.collection.id}`,
  'library-log': `/logs/${libraryLogRecording.publishedLog.id}`,
} as const;

function parseSearch(searchString: string): Record<string, unknown> {
  const search = new URLSearchParams(searchString);
  const parsed: Record<string, unknown> = Object.create(null);
  for (const [key, value] of search) {
    if (!Object.hasOwn(parsed, key)) parsed[key] = value;
    else if (Array.isArray(parsed[key])) (parsed[key] as string[]).push(value);
    else parsed[key] = [parsed[key] as string, value];
  }
  return parsed;
}

function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (typeof value === 'string') params.append(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) if (typeof item === 'string') params.append(key, item);
    }
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

function localizedEntry(path: string, locale = getLocale()): string {
  const url = localizeUrl(new URL(path, 'http://rezics.local'), { locale });
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Prepare once before route reads; release when this source/locale/entry is retired. */
export type PreparePageFixture = () => void | (() => void);

export type PageStoryContext = { router: AnyRouter; queryClient: QueryClient };

function retireVisit(router: AnyRouter, queryClient: QueryClient) {
  for (const match of router.state.matches) match.abortController.abort();
  router.clearCache();
  router.history.destroy();
  void queryClient.cancelQueries();
  queryClient.clear();
}

/** Each story enters the generated application route tree at its localized public URL. */
export function PageStory({
  visitor: fixedVisitor,
  accountId: memberAccount,
  path,
  credentialMode: recordedMode,
  ratings,
  ratingsFixture,
  audienceFixture,
  labelsFixture,
  homeFeedFixture,
  prepareFixture,
  prepareSessionOnEntry = fixedVisitor === undefined,
  previewNewTabs = false,
  nativeFavorites = false,
  onReady,
}: {
  visitor?: StoryVisitor | undefined;
  accountId?: string | undefined;
  path: string;
  credentialMode?: ReadCredentialMode;
  ratings?: Ratings | RatingSources;
  ratingsFixture?: RatingsFixtureName;
  audienceFixture?: keyof typeof workAudienceFixtures | undefined;
  labelsFixture?: Parameters<typeof selectLabelStory>[0];
  homeFeedFixture?: HomeFeedStory;
  prepareFixture?: PreparePageFixture;
  /** Resolve the recorded session before mounting a route that observes its lifetime. */
  prepareSessionOnEntry?: boolean;
  previewNewTabs?: PreviewNewTabs;
  /** Use the routed Favorites reader and command against a prepared Kernel fixture. */
  nativeFavorites?: boolean;
  /** Let a routed story drive current admission and history through this page's actual owners. */
  onReady?: (context: PageStoryContext) => void | (() => void);
}) {
  const visitor = useStoryVisitor(fixedVisitor);
  const accountId = visitor === 'Signed In' ? memberAccount : undefined;
  // Preserve deliberate public reads under a fixed account. Toolbar visits use the selected session.
  const credentialMode = visitor === 'Signed Out'
    ? anonymousReadMode
    : recordedMode ?? (fixedVisitor ? anonymousReadMode : 'session');
  // Keep the story entry bound to the toolbar. A language choice inside the
  // page has its own destination and must not reset the visit to the entry.
  const toolbar = useLocale();
  const locale = isLocale(toolbar.locale) ? toolbar.locale : getLocale();
  const entry = localizedEntry(path, locale);
  const source = useMemo(
    () => ({
      entry,
      locale,
      visitor,
      accountId,
      credentialMode,
      ratingsFixture,
      labelsFixture,
      homeFeedFixture,
      prepareFixture,
      prepareSessionOnEntry,
    }),
    [
      entry,
      locale,
      visitor,
      accountId,
      credentialMode,
      ratingsFixture,
      labelsFixture,
      homeFeedFixture,
      prepareFixture,
      prepareSessionOnEntry,
    ],
  );
  const [visit, setVisit] = useState<{ source: typeof source; router: AnyRouter; queryClient: QueryClient }>();
  const [retiringDocument, retireDocument] = useState(false);
  // Let subscriptions to the previous document unmount before its replacement
  // reads the same recorded account and query cache.
  useEffect(() => {
    if (retiringDocument) retireDocument(false);
  }, [retiringDocument]);
  const [limitation, setLimitation] = useState<string>();

  useLayoutEffect(() => {
    const {
      entry,
      visitor,
      accountId,
      credentialMode,
      ratingsFixture,
      labelsFixture,
      homeFeedFixture,
      prepareFixture,
      prepareSessionOnEntry,
    } = source;
    setStoryRequestContext({ visitor, accountId, url: entry });
    selectRatingsFixture(ratingsFixture);
    const path = deLocalizeUrl(new URL(entry, 'http://rezics.local')).pathname;
    selectHomeFeedStory(homeFeedFixture, path === '/');
    const zoneId = /^\/(?:my\/)?zones\/([0-9a-f-]{36})(?:\/|$)/i.exec(path)?.[1];
    const releaseZoneFollow = zoneId ? prepareZoneFollow(zoneId) : undefined;
    resetLabelAssignmentStory();
    if (!labelsFixture) setLabelCatalogueStory(false);
    if (labelsFixture) selectLabelStory(labelsFixture);
    // Keep the member's Likes through in-story navigation. A seeded recovery story can replace this empty visit.
    const releaseLikes =
      visitor === 'Signed In' && credentialMode === 'session' && accountId ? prepareLikes(false, accountId) : undefined;
    const releaseFixture = prepareFixture?.();
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
    // The preview replaces Root, which normally owns the private history visit.
    const buyerHistory =
      path === '/orders' || path === '/entitlements'
        ? new BuyerHistoryVisit(checkoutCurrentVisit(queryClient))
        : undefined;
    const router = createRouter({
      routeTree,
      context: { queryClient, credentialMode, ...(buyerHistory && { buyerHistory }) },
      history: createPreviewHistory(entry),
      defaultPendingComponent: PendingPage,
      defaultPendingMs: Infinity,
      parseSearch,
      stringifySearch,
      ssr: {},
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    // Switch only on committed history entries, including Back. Remount the
    // document so confirmed departures release editor state as on a page load.
    const unsubscribeLocale = router.history.subscribe(({ location }) => {
      const next = extractLocaleFromUrl(new URL(location.href, window.location.origin));
      if (!next || next === getLocale()) return;
      setLocale(next, { reload: false });
      retireDocument(true);
    });
    const releaseHistory = buyerHistory?.mount(router);
    const unbind = bindPreviewNavigation({
      router,
      document,
      deLocalizeUrl,
      onLocation: (url) => setStoryRequestContext({ visitor, accountId, url }),
      onLimitation: setLimitation,
      previewNewTabs,
    });
    let active = true;
    const mount = () => {
      if (!active) return;
      setVisit({ source, router, queryClient });
      void router.load();
    };
    // The loader can capture the recorded reader just as it would on navigation from an established app shell.
    if (credentialMode === 'session' || prepareSessionOnEntry)
      void queryClient.ensureQueryData(sessionQuery).then(mount, mount);
    else mount();
    return () => {
      active = false;
      unsubscribeLocale();
      releaseHistory?.();
      unbind();
      retireVisit(router, queryClient);
      releaseFixture?.();
      releaseLikes?.();
      releaseZoneFollow?.();
      selectRatingsFixture();
      selectHomeFeedStory(undefined, false);
      resetLabelAssignmentStory();
      setLabelCatalogueStory(false);
    };
  }, [source, previewNewTabs]);

  useLayoutEffect(() => {
    if (visit?.source !== source) return;
    return onReady?.({ router: visit.router, queryClient: visit.queryClient });
  }, [onReady, source, visit]);

  // Do not mount route consumers against a previous source's fixture or query cache.
  if (visit?.source !== source) return null;
  return (
    <RatingsPreviewContext.Provider value={ratings}>
      <QueryClientProvider client={visit.queryClient}>
        <StorySavedResources signedIn={visitor === 'Signed In' && !nativeFavorites}>
          <WorkAudienceProvider value={audienceFixture && workAudienceFixtures[audienceFixture]}>
            {!retiringDocument && (
              <LocaleProvider locale={getLocale()}>
                <VideoReaderContext.Provider value={storyVideoReader}>
                  <RouterProvider router={visit.router} />
                </VideoReaderContext.Provider>
              </LocaleProvider>
            )}
          </WorkAudienceProvider>
        </StorySavedResources>
        {limitation && (
          <aside role="note" className="wrap-anywhere">
            {limitation}
          </aside>
        )}
      </QueryClientProvider>
    </RatingsPreviewContext.Provider>
  );
}

/** Render a connected region with the same request, query, locale and theme context as a page story, without the site shell. */
export function PatternStory({
  children,
  visitor: fixedVisitor,
  accountId: memberAccount,
  path = '/',
}: {
  children: React.ReactNode;
  visitor?: StoryVisitor | undefined;
  accountId?: string | undefined;
  path?: string;
}) {
  const visitor = useStoryVisitor(fixedVisitor);
  const accountId = visitor === 'Signed In' ? memberAccount : undefined;
  const entry = localizedEntry(path);
  setStoryRequestContext({ visitor, accountId, url: entry });
  const { router, queryClient } = useMemo(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
    const router = createRouter({
      routeTree: patternRoute,
      history: createMemoryHistory({ initialEntries: [entry] }),
      parseSearch,
      stringifySearch,
      ssr: {},
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    return { router, queryClient };
  }, [entry, visitor, accountId]);
  useLayoutEffect(() => () => retireVisit(router, queryClient), [router, queryClient]);
  return (
    <PatternChildren.Provider value={children}>
      <QueryClientProvider client={queryClient}>
        <DefaultReaderProvider>
          <SettingsAccounts>
            <RouterProvider router={router} />
          </SettingsAccounts>
        </DefaultReaderProvider>
      </QueryClientProvider>
    </PatternChildren.Provider>
  );
}

export async function pageReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await within(canvasElement).findByRole('main');
}

export function exposureStory(path: string, closed = false): StoryObj {
  return {
    name: closed ? 'Exposure closed' : 'Exposure open',
    tags: ['exposure'],
    ...(closed ? { parameters: { admitted: [] } } : {}),
    play: async ({ canvasElement }) => {
      await pageReady({ canvasElement });
      await within(canvasElement).findByRole('button', { name: m.account_menu() });
    },
    render: () => <PageStory visitor="Signed In" path={path} />,
  };
}

function viewOf({ canvasElement }: { canvasElement: HTMLElement }) {
  return within(within(canvasElement).getByRole('main'));
}

// A list item's accessible name stays empty; the named control inside it carries the text.
async function listItemWithLink(view: ReturnType<typeof within>, name: string): Promise<void> {
  const link = await view.findByRole('link', { name });
  const items = await view.findAllByRole('listitem');
  expect(items.some((item: HTMLElement) => item.contains(link))).toBe(true);
}

export async function threadReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  const title = threadRecording.thread.title;
  if (!title) throw new Error('The recorded thread has no title.');
  await view.findByRole('heading', { level: 1, name: title });
  await view.findByRole('heading', { level: 2, name: m.thread_posts_heading() });
  await view.findAllByText(m.thread_post_edited());
  await expect(view.getAllByText(m.thread_post_edited())).toHaveLength(1);
  const attached = subjectRecording.subject.labels as Record<string, string>;
  await view.findByRole('link', { name: attached[getLocale()] ?? attached.en! });
  await view.findByRole('heading', { level: 2, name: 'Flight notes' });
  const note = await view.findByText('Watch the baobabs');
  const items = await view.findAllByRole('listitem');
  expect(items.some((item) => item.contains(note))).toBe(true);
  await listItemWithLink(view, 'The asteroid');
  await userEvent.click(await view.findByRole('button', { name: m.thread_reveal_spoiler() }));
  await expect(view.getByText('The rose was unique')).toBeVisible();
}

export async function threadPolishReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  const title = threadRecording.thread.title;
  if (!title) throw new Error('The recorded thread has no title.');
  await view.findByRole('heading', { level: 1, name: title });
  await view.findByRole('heading', { level: 2, name: m.thread_posts_heading() });
  await view.findAllByText(m.thread_post_edited());
  await expect(view.getAllByText(m.thread_post_edited())).toHaveLength(1);
}

/** The offer page shows its locale's subject label, the read's price and one checkout control. */
function offerReady(recording: typeof offerRecording) {
  return async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    const view = viewOf(context);
    const { currency, title, unitAmountMinor } = recording.offer;
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    const subjectLabels = subjectRecording.subject.labels as Record<string, string>;
    await view.findByRole('heading', { level: 1, name: title });
    const subject = await view.findByRole('link', { name: subjectLabels[getLocale()] ?? subjectLabels.en! });
    await expect(subject.getAttribute('href')).toContain('/subjects/');
    await view.findByText(
      new Intl.NumberFormat(getLocale(), { style: 'currency', currency }).format(unitAmountMinor / 10 ** (digits ?? 2)),
      { collapseWhitespace: false },
    );
    await waitFor(() => expect(view.getByRole('button', { name: m.offer_buy() })).toBeEnabled());
  };
}

export const offerPageReady = offerReady(offerRecording);
export const offerCjkReady = offerReady(offerCjkRecording);

/** The order page states what happened to the payment in its heading. */
function orderReady(heading: () => string, note?: () => string) {
  return async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    const view = viewOf(context);
    await view.findByRole('heading', { level: 1, name: heading() });
    if (note) await view.findByText(note());
  };
}

export const orderPaidReady = async (context: { canvasElement: HTMLElement }) => {
  await orderReady(() => m.order_paid())(context);
  const view = viewOf(context);
  await view.findByRole('heading', { level: 2, name: m.order_receipt() });
  await view.findByRole('link', {
    name: m.order_open_subject(),
  });
  await view.findByRole('link', { name: m.order_open_library() });
};
export const orderPendingReady = orderReady(
  () => m.order_pending(),
  () => m.order_confirming(),
);
export const orderCanceledReady = async (context: { canvasElement: HTMLElement }) => {
  await orderReady(() => m.order_canceled())(context);
  await viewOf(context).findByRole('link', { name: m.order_back() });
};
export const orderFailedReady = async (context: { canvasElement: HTMLElement }) => {
  await orderReady(() => m.order_failed())(context);
  await viewOf(context).findByRole('link', { name: m.order_back() });
};

/** The new-thread page asks for a title and a body, and cannot send until both are filled. */
export async function newThreadReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  await view.findByRole('heading', { level: 1, name: m.thread_new_heading() });
  await view.findByRole('textbox', { name: m.thread_title_label() });
  await expect(await view.findByRole('button', { name: m.own_drafts_publish() })).toBeDisabled();
}

/** A reply is typed under the thread; sending becomes possible once there is something to send. */
export async function replyReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  await view.findByRole('heading', { level: 1, name: threadRecording.thread.title });
  // The recorded thread holds a hidden spoiler; the thread story reveals it for the same reason.
  await userEvent.click(await view.findByRole('button', { name: m.thread_reveal_spoiler() }));
  const editor = await view.findByRole('textbox', { name: m.thread_reply_body_label() });
  await expect(await view.findByRole('button', { name: m.thread_write_send() })).toBeDisabled();
  await userEvent.click(editor);
  await userEvent.keyboard('The baobabs are easy to spot once you know the leaves.');
  await waitFor(async () => expect(await view.findByRole('button', { name: m.thread_write_send() })).toBeEnabled());
}

/** The author of a post opens its inline editor from the post's action menu. */
export async function editReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  const opening = threadOwnedPostsRecording.posts[0];
  if (!opening) throw new Error('The recorded thread has no post to edit.');
  await view.findByRole('heading', { level: 1, name: threadOwnedRecording.thread.title });
  const [actions] = await view.findAllByRole('button', { name: m.thread_content_more_actions() });
  if (!actions) throw new Error('The author sees no post actions.');
  await userEvent.click(actions);
  await userEvent.click(await within(document.body).findByRole('menuitem', { name: m.thread_content_edit() }));
  await expect(await view.findByRole('button', { name: m.thread_edit_save() })).toBeEnabled();
  await view.findByRole('button', { name: m.thread_edit_cancel() });
}

async function recordedSearchLinks(
  view: ReturnType<typeof within>,
  recording: typeof searchRecording | typeof searchTypedRecording,
) {
  const locale = getLocale();
  if (!recording.subjects.length) throw new Error('The recorded search has no subject.');
  for (const { id, labels, summary } of recording.subjects) {
    const original = summary?.label.language ?? storySubjects.find((subject) => subject.id === id)?.originalLanguage;
    const label = pickText(labels, locale, original).text;
    await listItemWithLink(view, label);
    const results = within(view.getByRole('region', { name: m.search_results() }));
    const title = results.getByRole('link', { name: label });
    await expect(title).toHaveAttribute('href', subjectHref({ id, label }, locale).href);
  }
}

async function searchViewOf(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await expect(await view.findByRole('heading', { level: 1 })).toHaveTextContent(m.search_page_title());
  return view;
}

export async function searchReady(context: { canvasElement: HTMLElement }) {
  const view = await searchViewOf(context);
  await expect(context.canvasElement.querySelectorAll('input[role="combobox"][name="q"]')).toHaveLength(1);
  await expect(
    await view.findByRole('button', { name: m.search_sort_label() + ' ' + m.search_sort_relevance() }),
  ).toBeVisible();
  await recordedSearchLinks(view, searchRecording);
}

export async function searchTypedReady(context: { canvasElement: HTMLElement }) {
  const view = await searchViewOf(context);
  await expect(context.canvasElement.querySelectorAll('input[role="combobox"][name="q"]')).toHaveLength(1);
  await recordedSearchLinks(view, searchTypedRecording);
}

export async function searchRatingReady(context: { canvasElement: HTMLElement }) {
  const view = await searchViewOf(context);
  const locale = getLocale();
  await expect(
    await view.findByRole('button', { name: m.search_sort_label() + ' ' + m.search_sort_rating() }),
  ).toBeVisible();
  const book = await view.findByRole('link', { name: locale === 'zh-Hans' ? '心' : 'Kokoro' });
  const rating = book.closest('[data-slot="list-row"]')?.querySelector('[data-slot="public-rating-figure"]');
  const number = new Intl.NumberFormat(locale);
  await expect(rating).toHaveTextContent(
    m.rating_public_mean({ mean: number.format(8.6), maximum: number.format(PUBLIC_RATING_SCALE.max) }),
  );
  const unscoredTitle = locale === 'zh-Hans' ? '尚无评分的故事' : 'An Unscored Story';
  const unscoredLink = await view.findByRole('link', { name: unscoredTitle });
  const unscoredRow = unscoredLink.closest('[data-slot="list-row"]');
  await expect(unscoredRow?.querySelector('[data-slot="public-rating-figure"]')).toBeNull();
}

export async function searchEmptyReady(context: { canvasElement: HTMLElement }) {
  const view = await searchViewOf(context);
  await expect(context.canvasElement.querySelectorAll('input[role="combobox"][name="q"]')).toHaveLength(1);
  await expect(await view.findByText(m.search_no_results())).toBeVisible();
}

/** Wait until the current viewer’s Library heading is admitted in the main region. */
export async function libraryHeadingReady(context: { canvasElement: HTMLElement }, heading: () => string) {
  await pageReady(context);
  await viewOf(context).findByRole('heading', { level: 1, name: heading() });
}

/** A Library page shows its heading and a seeded item, and no error page stands in for it. */
function libraryReady(heading: () => string, item: () => string | undefined) {
  return async (context: { canvasElement: HTMLElement }) => {
    await libraryHeadingReady(context, heading);
    const seeded = item();
    if (!seeded) throw new Error('The recorded Library page has no item to show.');
    await viewOf(context).findAllByText(seeded, { exact: false });
  };
}

export const libraryEntriesReady = libraryReady(
  () => m.library_heading(),
  () => libraryEntriesRecording.libraryEntries[0]?.subject.label.value,
);
export const libraryCollectionsReady = libraryReady(
  () => m.library_collections_heading(),
  () => libraryCollectionsRecording.collections[0]?.title,
);
export const libraryCopiesReady = libraryReady(
  () => m.library_copy_heading(),
  () => libraryCopiesRecording.copies[0]?.subject.label,
);

async function followingActionReady(getTrigger: () => HTMLElement, label: string) {
  const trigger = getTrigger();
  trigger.focus();
  await userEvent.keyboard('{Enter}');

  const { ownerDocument } = trigger;
  const phone = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
  const menu = await within(ownerDocument.body).findByRole(
    phone ? 'dialog' : 'menu',
    phone ? { name: label } : undefined,
  );
  const action = await within(menu).findByRole(phone ? 'button' : 'menuitem', { name: m.library_follow_unfollow() });
  await waitFor(() => expect(action).toBeVisible());
  await waitFor(() => expect(menu.contains(ownerDocument.activeElement)).toBe(true));

  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(menu).not.toBeVisible());
  // Changing from the dropdown trigger to the sheet can replace the DOM node.
  await waitFor(() => expect(getTrigger()).toHaveFocus());
}

/** Following row actions wait for current-viewer personal_library admission after the heading. */
export async function libraryFollowingReady(context: { canvasElement: HTMLElement }) {
  await libraryHeadingReady(context, m.library_following_heading);
  const view = viewOf(context);
  const title = libraryFollowsRecording.follows[0]?.target.label;
  if (!title) throw new Error('The recorded Following page has no available target.');
  await view.findAllByText(title, { exact: false });
  const trigger = await view.findByRole('button', { name: m.library_follow_more_actions({ title }) });
  await expect(trigger).toBeEnabled();
}

/** Explicit keyboard exercise; ordinary Following review keeps its initial focus and closed menu. */
export async function libraryFollowingKeyboardInteraction(context: { canvasElement: HTMLElement }) {
  await libraryFollowingReady(context);
  const title = libraryFollowsRecording.follows[0]!.target.label;
  const label = m.library_follow_more_actions({ title });
  const view = viewOf(context);
  await followingActionReady(() => view.getByRole('button', { name: label }), label);
}
export async function libraryProgressReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  const seeded = libraryProgressSessionsRecording.progressSessions[0]?.subject.label;
  await view.findByRole('heading', { level: 1, name: m.library_progress_heading() });
  if (seeded) await view.findAllByText(seeded, { exact: false });
  await view.findAllByRole('listitem');
}
export async function libraryProgressSessionReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = viewOf(context);
  await view.findByRole('heading', { level: 1, name: m.library_progress_heading() });
  await view.findByRole('button', { name: m.library_progress_update() });
  await view.findByText(m.library_progress_state_active(), { exact: true });
}

export async function libraryProgressUpdateOpen(context: { canvasElement: HTMLElement }) {
  await libraryProgressSessionReady(context);
  const view = viewOf(context);
  await userEvent.click(await view.findByRole('button', { name: m.library_progress_update() }));
  await within(document.body).findByRole('dialog');
  await within(document.body).findByRole('textbox', { name: m.library_progress_locator() });
}

export async function libraryProgressUnitMenuOpen(context: { canvasElement: HTMLElement }) {
  await libraryProgressReady(context);
  const view = viewOf(context);
  await userEvent.click(await view.findByRole('button', { name: m.library_progress_unit() }));
  await within(document.body).findByRole('dialog');
  await within(document.body).findByRole('radiogroup', { name: m.library_progress_unit() });
}
export const libraryCollectionReady = libraryReady(
  () => libraryCollectionRecording.collection.title,
  () => libraryCollectionMembersRecording.members[0]?.subject.label.value,
);
export const libraryLogReady = libraryReady(
  () => m.library_logs_page_heading(),
  () => libraryLogRecording.publishedLog.note,
);
