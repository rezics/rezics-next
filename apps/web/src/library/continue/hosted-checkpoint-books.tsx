import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../../media/cover-src';
import { ActivityTime, fullDateTime } from '@rezics/ui/relative-time';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { BookOpenIcon, ChevronDownIcon } from 'lucide-react';
import { ContentSectionTitleLink } from '@rezics/ui/content-section';
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { browserObservation } from '../../reader/lifetime/index';
import { csrfHeaders } from '../../session/browser-state';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../../shell/history-return-focus';
import { languageName } from '../../subject/language';
import { useLibraryApplication, useSession } from '../application';
import { rememberSavedChapter, savedChapterOrigin } from './hosted-checkpoint-return';
import { ChapterQueue, type ChapterQueueReturn, type OpenChapter, type QueueOwner } from './chapter-queue';
import { emptyOrder, type ReadingOrder } from './reading-order';
import { SectionHeading } from '../section-heading';
import { HostedCheckpointComparison, type AvailableChapter, type CheckChapter } from './hosted-checkpoint-comparison';
import { checkLibraryHostedChapter, readLibraryHostedCheckpoints } from './hosted-checkpoint-read';
import { hostedCheckpointHref, type HostedCheckpointHref, type HostedCheckpointRead } from './hosted-checkpoint-source';
import { HostedCheckpointWindow, type HostedCheckpointWindowSnapshot } from './hosted-checkpoint-window';
import { ReadingNow } from './reading-now';
import { readingNowCopy } from './reading-now-copy';

const read: HostedCheckpointRead = (data, signal) => readLibraryHostedCheckpoints({ data, signal });
const readPreview: HostedCheckpointRead = (data, signal) =>
  readLibraryHostedCheckpoints({ data: { ...data, preview: true }, signal });
type Props = { locale: Locale; bookHref: HostedCheckpointHref; preview?: boolean | 'books' };

/** Mounted alongside Entry progress, with no shared address or cursor state. */
export function HostedCheckpointBooks(props: Props) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject) {
    const state =
      session.state === 'signed-out' ? 'signed-out' : session.state === 'unknown' ? 'loading' : 'unavailable';
    return (
      <HostedCheckpointBooksView
        {...props}
        snapshot={{
          result: { state },
          busy: state === 'loading',
          cursor: null,
          previous: false,
          first: false,
        }}
      />
    );
  }
  return <CurrentHostedCheckpointBooks {...props} />;
}

function CurrentHostedCheckpointBooks(props: Props) {
  const application = useLibraryApplication();
  const client = useQueryClient();
  const router = useRouter();
  const observer = useMemo(() => application.recoveryObservation(client), [application, client]);
  const { locale, preview } = props;
  const controller = useMemo(
    () =>
      new HostedCheckpointWindow(observer, locale, preview ? readPreview : read, browserObservation(client).publish),
    [observer, locale, preview, client],
  );
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getServerSnapshot);
  const list = useRef<HTMLElement | null>(null);
  const restored = useRef<string | null>(null);
  const origin = savedChapterOrigin(router);
  const { subject: viewer, identity } = observer.read();
  const [reading, setReading] = useState<{ identity: object; locale: Locale } | null>(() =>
    preview === 'books' && origin?.readingNow && origin.current(client, locale, viewer) ? { identity, locale } : null,
  );
  const readingNow = reading?.identity === identity && reading.locale === locale;
  useLayoutEffect(() => {
    if (!reading) return;
    const close = () => setReading(null);
    if (!readingNow) return close();
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, [reading, readingNow]);
  const [queue, setQueue] = useState<{ identity: object; locale: Locale; returning: QueueOwner['returning'] } | null>(
    () =>
      !preview && origin?.queue && origin.current(client, locale, viewer)
        ? { identity, locale, returning: origin.queue }
        : null,
  );
  useLayoutEffect(() => {
    if (!queue) return;
    const close = () => {
      queue.returning?.places.clear();
      setQueue(null);
    };
    if (queue.identity !== identity || queue.locale !== locale) return close();
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, [queue, identity, locale]);
  const showingQueue = queue?.identity === identity && queue.locale === locale;
  const [orderScope, setOrderScope] = useState(() => ({
    identity,
    locale,
    order: queue?.returning?.order ?? emptyOrder,
  }));
  const order = orderScope.identity === identity && orderScope.locale === locale ? orderScope.order : emptyOrder;
  useLayoutEffect(() => {
    if (orderScope.order === emptyOrder) return;
    const clear = () => setOrderScope({ identity, locale, order: emptyOrder });
    if (order !== orderScope.order || snapshot.result.state === 'denied' || snapshot.result.state === 'signed-out')
      return clear();
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, [orderScope, identity, locale, order, snapshot.result.state]);
  function startOrder(href: string, selected: ChapterQueueReturn) {
    const { subjectId } = selected;
    const page = controller.returnPage(snapshot);
    const key = router.history.location.state.__TSR_key;
    if (
      !viewer ||
      !page ||
      !key ||
      !showingQueue ||
      !href.startsWith(`/${locale}/books/`) ||
      new URL(href, window.location.origin).searchParams.get('subject') !== subjectId ||
      !rememberHistoryReturnTarget(router, 'saved-chapters', subjectId, viewer)
    )
      return;
    rememberSavedChapter(router, href, {
      key,
      page,
      subjectId,
      queue: selected,
      preview: false,
      current: (cache, language, subject) =>
        cache === client && locale === language && subject === viewer && observer.read().identity === identity,
    });
    void router.navigate({ href });
  }
  const queueOwner =
    !preview && viewer && showingQueue
      ? {
          viewer,
          current: () => controller.getSnapshot() === snapshot,
          returning: queue.returning,
          order,
          changeOrder: (next: ReadingOrder) => {
            if (controller.getSnapshot() !== snapshot) return;
            if (origin?.queue) origin.queue.order = next;
            setOrderScope({ identity, locale, order: next });
          },
          startOrder,
        }
      : undefined;
  // The reader can revisit this entry via Forward. Do not revive an earlier saved page there.
  function forgetReturn() {
    if (snapshot !== controller.getSnapshot()) return;
    if (origin?.queue) delete origin.queue;
    if (queue?.returning) {
      queue.returning.places.clear();
      setQueue({ identity, locale, returning: undefined });
    }
  }
  const returningTo = origin?.current(client, locale, observer.read().subject) ? origin.subjectId : undefined;
  useLayoutEffect(() => {
    const previous = savedChapterOrigin(router);
    const page = previous && previous.current(client, locale, observer.read().subject) ? previous.page : undefined;
    return controller.start(page ?? undefined);
  }, [controller, router, client, locale, observer]);
  useLayoutEffect(() => {
    if (snapshot.busy) return;
    const previous = savedChapterOrigin(router);
    if (!previous) return;
    if (snapshot !== controller.getSnapshot()) return;
    const rows = list.current;
    const owner = observer.read().subject;
    const page = controller.returnPage(snapshot);
    if (!rows || !owner || !page) {
      previous.retire();
      return;
    }
    if (previous.current(client, locale, owner)) {
      // Forward and Back can revisit the same entry. Keep its latest cursor, never a chapter address.
      previous.page = page;
      restored.current = previous.key;
    } else {
      // Refreshing admission can replace the just-focused list. Retire its private cursor.
      // Only follow an already accepted return to the same visible save in this session.
      previous.retire();
      if (restored.current !== previous.key) return;
      restored.current = null;
    }
    // One checkpoint belongs to each work. A deliberate replacement changes its address and order.
    if (previous.queue && showingQueue) return;
    restoreHistoryReturnFocus(router, 'saved-chapters', rows, owner, (subject) =>
      Array.from(rows.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
        (link) => link.dataset.historyReturnKey === subject,
      ),
    );
  }, [router, snapshot, observer, controller, client, locale]);
  const captureFocusScope = useCallback(() => {
    const identity = observer.read().identity;
    const location = router.history.location;
    return () => observer.read().identity === identity && router.history.location === location;
  }, [observer, router, controller]);
  const checkChapter = useCallback<CheckChapter>(
    async ({ subjectId, revision }, signal) => {
      const { subject: viewer } = observer.read();
      if (!viewer || controller.getSnapshot() !== snapshot) return { state: 'stale' };
      const result = await checkLibraryHostedChapter({
        data: { viewer, locale, subjectId, revision, ...(preview === 'books' && { readingNow: true as const }) },
        headers: csrfHeaders(),
        signal,
      });
      return controller.getSnapshot() === snapshot ? result : { state: 'stale' };
    },
    [controller, locale, observer, snapshot, preview],
  );
  return (
    <HostedCheckpointBooksView
      {...props}
      checkChapter={checkChapter}
      reading={
        preview === 'books' && viewer
          ? {
              viewer,
              open: readingNow,
              toggle: () => {
                if (snapshot !== controller.getSnapshot()) return;
                if (origin) delete origin.readingNow;
                setReading(readingNow ? null : { identity, locale });
              },
            }
          : undefined
      }
      queueOwner={queueOwner}
      toggleQueue={() => {
        if (snapshot !== controller.getSnapshot()) return;
        forgetReturn();
        setQueue(showingQueue ? null : { identity, locale, returning: undefined });
      }}
      returningTo={returningTo}
      listRef={(node) => {
        list.current = node;
      }}
      snapshot={snapshot}
      captureFocusScope={captureFocusScope}
      openChapter={(event, originQueue) => {
        if (event.defaultPrevented) return;
        if (controller.getSnapshot() !== snapshot) {
          event.preventDefault();
          return;
        }
        const link = event.currentTarget;
        if (
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          link.target ||
          link.hasAttribute('download')
        )
          return;
        const href = link.getAttribute('href');
        if (
          (!href?.startsWith(`/${props.locale}/books/`) && !href?.startsWith(`/${props.locale}/subjects/`)) ||
          link.origin !== link.ownerDocument.location.origin
        )
          return;
        const owner = observer.read();
        const page = controller.returnPage(snapshot);
        const key = router.history.location.state.__TSR_key;
        const subjectId = link.dataset.historyReturnKey;
        if (
          key &&
          subjectId &&
          page &&
          owner.subject &&
          rememberHistoryReturnFocus(router, 'saved-chapters', event, owner.subject)
        ) {
          const { identity, subject } = owner;
          rememberSavedChapter(router, href, {
            key,
            page,
            subjectId,
            ...(originQueue && { queue: originQueue }),
            ...(readingNow && { readingNow: true }),
            preview: preview ?? false,
            current: (cache, language, viewer) =>
              cache === client && locale === language && viewer === subject && observer.read().identity === identity,
          });
        }
        // Keep this window for Back. The chapter or catalogue route checks its own admission.
        event.preventDefault();
        void router.navigate({ href });
      }}
      actions={{
        next: () => {
          forgetReturn();
          controller.next(snapshot);
        },
        previous: (target) => {
          forgetReturn();
          controller.previous(snapshot, target);
        },
        first: () => {
          forgetReturn();
          controller.first(snapshot);
        },
        retry: () => controller.retry(snapshot),
        refresh: () => {
          forgetReturn();
          controller.refresh(snapshot);
        },
      }}
    />
  );
}

type Actions = {
  next: () => void;
  previous: (target?: string) => void;
  first: () => void;
  retry: () => void;
  refresh: () => void;
};
type CaptureFocusScope = () => () => boolean;
type FocusIntent = {
  action: keyof Actions;
  from: HostedCheckpointWindowSnapshot;
  origin: HTMLElement;
  scope: CaptureFocusScope;
  current: () => boolean;
};

/** Titles come only from the native available metadata branch; withheld rows have no link operands. */
export function HostedCheckpointBooksView({
  locale,
  bookHref,
  preview = false,
  snapshot,
  actions,
  captureFocusScope,
  openChapter,
  checkChapter,
  reading,
  queueOwner,
  toggleQueue,
  listRef,
  returningTo,
}: Props & {
  snapshot: HostedCheckpointWindowSnapshot;
  actions?: Actions;
  captureFocusScope?: CaptureFocusScope;
  openChapter?: OpenChapter;
  queueOwner?: QueueOwner | undefined;
  toggleQueue?: () => void;
  checkChapter?: CheckChapter;
  reading?: { viewer: string; open: boolean; toggle: () => void } | undefined;
  listRef?: (node: HTMLElement | null) => void;
  returningTo?: string | undefined;
}) {
  const options = { locale };
  const { result } = snapshot;
  const section = useRef<HTMLElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  const [requested, setRequested] = useState(false);
  const updatesTitle = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState<AvailableChapter | null>(null);
  const panelId = useId();
  useLayoutEffect(() => {
    setExpanded(null);
    const clear = () => setExpanded(null);
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, [snapshot]);
  const message =
    result.state === 'loading'
      ? m.library_hosted_loading({}, options)
      : result.state === 'signed-out'
        ? m.library_hosted_signed_out({}, options)
        : result.state === 'denied'
          ? m.library_hosted_denied({}, options)
          : result.state === 'stale'
            ? m.library_hosted_stale({}, options)
            : result.state === 'unavailable'
              ? m.library_hosted_unavailable({}, options)
              : null;
  const empty = result.state === 'loaded' && result.items.length === 0;
  const continuation = result.state === 'loaded' && (snapshot.cursor !== null || result.nextCursor !== null);
  const recoverable = result.state === 'loaded' || result.state === 'unavailable' || result.state === 'stale';

  useLayoutEffect(() => {
    const intent = focusIntent.current;
    const host = section.current;
    if (!intent || !host) return;
    const { activeElement, body } = host.ownerDocument;
    // Removing the activating button can briefly return focus to the body.
    const removedTrigger = activeElement === body && !intent.origin.isConnected;
    const ownsFocus = activeElement === intent.origin || removedTrigger;
    if (intent.scope !== captureFocusScope || !intent.current() || !ownsFocus) {
      focusIntent.current = null;
      return;
    }
    if (snapshot === intent.from) return;
    if (snapshot.busy) {
      intent.origin = host;
      if (activeElement !== host) host.focus({ preventScroll: true });
      return;
    }
    focusIntent.current = null;
    if (!recoverable) return;
    const preferred = result.state === 'unavailable' ? 'retry' : result.state === 'stale' ? 'first' : intent.action;
    const buttons = [
      ...(navigation.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled]):not([aria-disabled=true])') ??
        []),
    ];
    const adjacent = (direction: string) =>
      buttons.find((button) => button.getAttribute('aria-label')?.startsWith(direction));
    const earlier = adjacent(m.search_window_previous({}, options)) ?? adjacent(m.prq_previous({}, options));
    const later = adjacent(m.search_window_next({}, options)) ?? adjacent(m.prq_next({}, options));
    const control =
      buttons.find((button) => button.dataset.booksAction === preferred) ??
      (preferred === 'next' ? later : earlier) ??
      earlier ??
      later ??
      buttons[0];
    (control ?? host).focus();
  }, [captureFocusScope, recoverable, result.state, snapshot]);

  function activate(action: keyof Actions, origin: HTMLButtonElement, keyboard: boolean, target?: string) {
    focusIntent.current =
      keyboard && origin === origin.ownerDocument.activeElement && captureFocusScope
        ? { action, from: snapshot, origin, scope: captureFocusScope, current: captureFocusScope() }
        : null;
    if (preview) setRequested(true);
    if (action === 'previous') actions?.previous(target);
    else actions?.[action]();
  }
  const actionProps = (action: keyof Actions) => ({
    disabled: snapshot.busy,
    'data-books-action': action,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      activate(action, event.currentTarget, event.detail === 0);
    },
  });

  // An explicit retry needs a visible result and a focus target even when the page is empty.
  if (preview && empty && !continuation && !requested && !reading?.open) return null;
  const compactNotice = preview && message !== null;
  const items = result.state === 'loaded' ? result.items : [];
  // A failed title batch can leave several unrelated saves displaying just "Chapter 2".
  const peers = identityPeers(
    items.filter((item): item is AvailableChapter => item.availability === 'available'),
    (item) => item.subjectId,
    (item) => [item.work?.value ?? item.title, item.work?.edition?.value],
  );
  function subjectClue(item: AvailableChapter) {
    const tied = peers.get(item.subjectId);
    const edition = item.work?.edition;
    if (tied) return <bdi dir="ltr">{shortenIdentifier(item.subjectId, tied)}</bdi>;
    if (!edition) return null;
    // Some entries repeat the title's entire edition suffix before a useful page count.
    const label = edition.value.split(/[.。]/u, 1)[0]!;
    const detail =
      label && item.work?.value.endsWith(' — ' + label) ? edition.value.slice(label.length + 1).trim() : edition.value;
    return detail ? <bdi lang={edition.language}>{detail}</bdi> : null;
  }
  function saveTime(item: AvailableChapter, inspect = false) {
    const value = item.activityAt;
    const className = 'text-xs text-muted-foreground';
    // Two saves on different days can otherwise both say "1mo" beside the same chapter title.
    if (!item.work && peers.has(item.subjectId) && Number.isFinite(Date.parse(value))) {
      const exact = fullDateTime(value, locale);
      return (
        <time className={className} dateTime={value} title={exact} aria-label={exact}>
          {new Date(value).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}
        </time>
      );
    }
    return <ActivityTime value={value} locale={locale} className={className} inspect={inspect} />;
  }
  // A narrow shelf leads with one readable save. A live return can point at another row
  // after a save, reordering, or a change from a wide to a narrow window.
  const latest = items.find((item) => item.availability === 'available') ?? items[0];
  const featured =
    (returningTo && items.find((item) => item.availability === 'available' && item.subjectId === returningTo)) ||
    latest;
  const pager =
    actions && recoverable && (!preview || reading?.open || result.state !== 'loaded') ? (
      <div
        role="group"
        ref={navigation}
        aria-label={m.library_hosted_title({}, options)}
        className={compactNotice && preview !== 'books' ? 'flex max-w-[45%] flex-wrap gap-2' : 'flex flex-wrap gap-2'}
      >
        {result.state === 'loaded' && (
          <VisitedPageNavigation
            section={m.library_hosted_title({}, options)}
            locale={locale}
            current={snapshot.cursor ?? undefined}
            offered={result.nextCursor}
            trail={snapshot.trail}
            busy={snapshot.busy}
            onSelect={(target, move, trigger, keyboard) => activate(move, trigger, keyboard, target)}
          />
        )}
        {snapshot.first && result.state !== 'loaded' ? (
          <Button className="ui-control-sm" variant="outline" size="sm" {...actionProps('first')}>
            {m.library_continue_address_newest({}, options)}
          </Button>
        ) : null}
        {result.state === 'unavailable' ? (
          <Button
            className="ui-control-sm max-w-full whitespace-normal"
            variant={preview ? 'link' : 'outline'}
            size="sm"
            {...actionProps('retry')}
          >
            {m.library_hosted_retry({}, options)}
          </Button>
        ) : null}
        {result.state === 'loaded' ? (
          <Button className="ui-control-sm" variant="ghost" size="sm" {...actionProps('refresh')}>
            {m.library_hosted_refresh({}, options)}
          </Button>
        ) : null}
      </div>
    ) : null;
  if (preview === 'books') {
    const item = featured?.availability === 'available' ? featured : undefined;
    const language = item?.bodyLanguage ?? item?.resolvedLanguage;
    const clue = item && subjectClue(item);
    const action = item?.hasSavedPosition
      ? m.book_reader_checkpoint_resume({}, options)
      : m.library_hosted_chapter_start({}, options);
    const copy = readingNowCopy[locale];
    if (!reading?.open && result.state === 'loading' && !requested) return null;
    return (
      <section
        ref={section}
        tabIndex={-1}
        aria-label={copy.title}
        aria-busy={snapshot.busy}
        className="@container/checkpoints min-w-0 border-b py-1 text-sm focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div className="min-w-0">
          {reading && (reading.open || items.length > 0 || continuation) && (
            <Button
              variant="ghost"
              className="ui-control-sm w-full justify-start gap-1 whitespace-normal px-0"
              aria-expanded={reading.open}
              aria-controls={panelId}
              onClick={reading.toggle}
              disabled={snapshot.busy}
            >
              {copy.title}
              <ChevronDownIcon aria-hidden className={reading.open ? 'rotate-180' : ''} />
            </Button>
          )}
          {!reading?.open && item ? (
            <ul ref={listRef} className="min-w-0">
              <li>
                <a
                  data-history-return-key={item.subjectId}
                  href={hostedCheckpointHref(item, locale, bookHref)}
                  hrefLang={language}
                  onClick={openChapter}
                  className="group flex min-w-0 items-center gap-2 rounded-sm py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 flex-1">
                    <bdi
                      className="line-clamp-3 font-semibold wrap-anywhere group-hover:underline"
                      lang={item.work?.language ?? language}
                    >
                      {item.work?.value ?? item.title}
                    </bdi>
                    <span className="block wrap-anywhere text-muted-foreground">
                      <span className="font-medium text-destination @sm/checkpoints:hidden">
                        {action}
                        {(item.work || clue || language) && ' · '}
                      </span>
                      {clue}
                      {clue && item.work ? ' · ' : null}
                      {item.work && <bdi lang={language}>{item.title}</bdi>}
                      {language && (
                        <>
                          {(clue || item.work) && ' · '}
                          <bdi>{languageName(language, locale) ?? language}</bdi>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="hidden max-w-[48%] shrink-0 rounded-full bg-primary px-3 py-1.5 text-center text-xs font-medium wrap-anywhere text-primary-foreground @sm/checkpoints:inline-block">
                    {action}
                  </span>
                </a>
              </li>
            </ul>
          ) : null}
          {!reading?.open && !item && items.length > 0 && (
            <p className="py-2 text-muted-foreground">{m.book_reader_checkpoint_withheld({}, options)}</p>
          )}
        </div>
        <div id={panelId} hidden={!reading?.open}>
          {reading?.open && items.length > 0 && openChapter && checkChapter && (
            <>
              <p className="mb-1 text-muted-foreground">{copy.hint}</p>
              <ReadingNow
                locale={locale}
                bookHref={bookHref}
                items={items}
                viewer={reading.viewer}
                check={checkChapter}
                openChapter={openChapter}
                listRef={listRef}
                clue={subjectClue}
                saveTime={(chapter) => saveTime(chapter, true)}
              />
            </>
          )}
        </div>
        {message && (
          <p role="status" className="py-1 text-muted-foreground">
            {message}
          </p>
        )}
        {empty && (
          <p role="status" className="py-1 text-muted-foreground">
            {continuation ? m.library_hosted_empty_page({}, options) : m.library_hosted_empty({}, options)}
          </p>
        )}
        {pager}
      </section>
    );
  }
  return (
    <section
      ref={section}
      aria-labelledby="library-hosted-books"
      aria-busy={snapshot.busy}
      tabIndex={-1}
      onBlur={(event) => {
        if (
          event.relatedTarget !== event.currentTarget &&
          (event.target === event.currentTarget || event.relatedTarget !== null)
        )
          focusIntent.current = null;
      }}
      className={`@container/checkpoints min-w-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring ${compactNotice ? 'flex items-center gap-3 rounded-lg bg-muted/60 px-3 py-1' : preview ? 'space-y-0.5' : 'space-y-2'}`}
    >
      <div className={compactNotice ? 'sr-only' : 'flex flex-wrap items-center justify-between gap-x-4'}>
        {preview && result.state === 'loaded' && (items.length > 1 || continuation) ? (
          <ContentSectionTitleLink
            id="library-hosted-books"
            href={`/${locale}/library/continue`}
            className="text-lg font-semibold tracking-tight"
          >
            {m.library_hosted_title({}, options)}
          </ContentSectionTitleLink>
        ) : preview ? (
          <h2 id="library-hosted-books" className="text-lg font-semibold tracking-tight">
            {m.library_hosted_title({}, options)}
          </h2>
        ) : (
          <>
            <SectionHeading id="library-hosted-books">{m.library_hosted_title({}, options)}</SectionHeading>
            {toggleQueue && result.state === 'loaded' && (
              <Button
                type="button"
                size="sm"
                variant={queueOwner ? 'default' : 'outline'}
                className="ui-control-sm"
                aria-pressed={!!queueOwner}
                onClick={() => {
                  setExpanded(null);
                  toggleQueue();
                }}
              >
                {m.chapterqueue_title({}, options)}
              </Button>
            )}
          </>
        )}
      </div>
      <div aria-live="polite" aria-atomic="true" className="min-w-0 flex-1 wrap-anywhere empty:hidden">
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
        {empty ? (
          <p className="text-sm text-muted-foreground">
            {continuation ? m.library_hosted_empty_page({}, options) : m.library_hosted_empty({}, options)}
          </p>
        ) : null}
      </div>
      {result.state === 'loaded' && queueOwner && openChapter ? (
        <ChapterQueue
          items={items}
          owner={queueOwner}
          bookHref={bookHref}
          locale={locale}
          clue={subjectClue}
          openChapter={openChapter}
          listRef={listRef}
        />
      ) : items.length ? (
        <ul
          ref={listRef}
          className={
            preview
              ? 'grid min-w-0 gap-x-5 @min-[48rem]/checkpoints:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]'
              : 'grid min-w-0 gap-x-8 lg:grid-cols-2'
          }
        >
          {items.map((item, index) => {
            const language =
              item.availability === 'available' ? (item.bodyLanguage ?? item.resolvedLanguage) : undefined;
            const clue = item.availability === 'available' ? subjectClue(item) : null;
            const open = item === expanded;
            return (
              <li
                key={
                  item.availability === 'available'
                    ? `${item.subjectId}:${item.revision}:${index}`
                    : `withheld:${index}`
                }
                className={`min-w-0 grid-cols-[minmax(0,1fr)_auto] content-start items-center gap-x-2 ${
                  preview
                    ? item === featured || open
                      ? 'grid'
                      : 'hidden focus-within:grid @min-[48rem]/checkpoints:grid'
                    : 'grid border-b last:border-0 lg:last:border-b'
                }`}
              >
                {item.availability === 'available' ? (
                  <>
                    <a
                      data-history-return-key={item.subjectId}
                      href={hostedCheckpointHref(item, locale, bookHref)}
                      hrefLang={language}
                      onClick={openChapter}
                      className="group flex min-w-0 items-center gap-3 rounded-sm px-1 py-2.5 wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      {preview && (
                        <span className="block w-12 shrink-0">
                          <Cover
                            inline
                            decorative
                            size="fill"
                            subject={{
                              id: item.subjectId,
                              title: item.work?.value ?? item.title,
                              types: ['schema:Book'],
                            }}
                            cover={null}
                            ratio="5:7"
                            src={coverSrc}
                          />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <bdi
                            className="font-semibold leading-snug text-foreground group-hover:underline"
                            lang={item.work?.language ?? language}
                          >
                            {item.work?.value ?? item.title}
                          </bdi>
                          {!item.work && clue && <span className="text-xs text-muted-foreground">{clue}</span>}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {clue && item.work && <>{clue} · </>}
                          {item.work ? <bdi lang={language}>{item.title}</bdi> : null}
                          {language ? (
                            <>
                              {item.work ? ' · ' : null}
                              <bdi>{languageName(language, locale) ?? language}</bdi>
                            </>
                          ) : null}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <span className="inline-flex items-center gap-1 font-medium text-destination">
                            <BookOpenIcon aria-hidden className="size-4" />
                            {item.hasSavedPosition
                              ? m.book_reader_checkpoint_resume({}, options)
                              : m.library_hosted_chapter_start({}, options)}
                          </span>
                          {(!item.work || (!preview && !(checkChapter && actions))) && saveTime(item)}
                        </span>
                      </span>
                    </a>
                    {!preview && item.hasSavedPosition && (
                      <a
                        data-history-return-key={item.subjectId}
                        href={hostedCheckpointHref(item, locale, bookHref, 'chapter')}
                        hrefLang={language}
                        onClick={openChapter}
                        className="ui-control-sm col-start-1 row-start-2 mb-1 inline-flex w-fit max-w-full items-center rounded-sm px-1 text-sm wrap-anywhere text-destination underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        {m.library_hosted_chapter_start({}, options)}
                        <span className="sr-only">
                          {' '}
                          {item.work?.value ?? item.title}
                          {clue && <> · {clue}</>}
                        </span>
                      </a>
                    )}
                    {checkChapter && actions ? (
                      <Dialog open={open} onOpenChange={(next) => setExpanded(next ? item : null)}>
                        <DialogTrigger
                          render={
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="ui-control-sm max-w-32 gap-1 whitespace-normal px-1.5 text-muted-foreground"
                            />
                          }
                        >
                          <span className={preview ? '@max-[22rem]/checkpoints:sr-only' : undefined}>
                            {m.library_hosted_updates({}, options)}
                          </span>
                          <span className="sr-only">
                            {' '}
                            {item.work?.value ?? item.title}
                            {clue && <> · {clue}</>}
                          </span>
                          <ChevronDownIcon aria-hidden className={open ? 'rotate-180' : ''} />
                        </DialogTrigger>
                        {open && (
                          <DialogContent
                            initialFocus={updatesTitle}
                            className="max-h-[85dvh] min-w-0 gap-3 overflow-y-auto wrap-anywhere"
                          >
                            <DialogTitle ref={updatesTitle} tabIndex={-1} className="pe-8">
                              {m.library_hosted_updates({}, options)}
                            </DialogTitle>
                            <DialogDescription>
                              <bdi>{item.work?.value ?? item.title}</bdi>
                              {clue && <> · {clue}</>}
                              {Number.isFinite(Date.parse(item.activityAt)) && (
                                <span className="mt-1 block">
                                  {m.book_reader_checkpoint_place({}, options)} ·{' '}
                                  <time dateTime={item.activityAt}>{fullDateTime(item.activityAt, locale)}</time>
                                </span>
                              )}
                            </DialogDescription>
                            <div
                              aria-live="polite"
                              aria-atomic="true"
                              className="grid min-w-0 justify-items-start gap-y-1 text-sm"
                            >
                              <HostedCheckpointComparison
                                item={item}
                                check={checkChapter}
                                reference={
                                  peers.has(item.subjectId)
                                    ? shortenIdentifier(item.subjectId, peers.get(item.subjectId))
                                    : undefined
                                }
                                focusTrigger={() => updatesTitle.current?.focus()}
                                openChapter={openChapter}
                                locale={locale}
                                refresh={actionProps('refresh').onClick}
                              />
                            </div>
                          </DialogContent>
                        )}
                      </Dialog>
                    ) : null}
                  </>
                ) : (
                  <p className="col-span-full flex h-full items-center px-1 py-2.5 text-sm wrap-anywhere text-muted-foreground">
                    {m.book_reader_checkpoint_withheld({}, options)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {result.state === 'loaded' && queueOwner?.order.mode === 'review' ? null : pager}
    </section>
  );
}

export { SavedChapterEnding } from './hosted-checkpoint-ending';
export { ChapterReadMark } from './chapter-read-mark';
