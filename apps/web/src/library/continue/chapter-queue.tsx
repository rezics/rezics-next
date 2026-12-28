import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight, Check } from 'lucide-react';
import { useLayoutEffect, useMemo, useReducer, useRef, useState, type MouseEvent } from 'react';
import { AccountSync, syncChanged, useAccountSync, useSyncEnabled } from '../../account-sync';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { languageName } from '../../subject/language';
import { csrfHeaders } from '../../session/browser-state';
import { chapterMarks, chapterMarkScope, type ChapterMarks } from './chapter-marks';
import { chapterMarkSync } from './chapter-mark-sync';
import { readChapterWindow, type ChapterWindow, type QueueChapter } from './chapter-queue-read';
import type { AvailableChapter } from './hosted-checkpoint-comparison';
import { orderLimit, samePick, type ReadingOrder, type ReadingPick } from './reading-order';
import { readingOrderCopy } from './reading-order-copy';
import { ReadingOrderPanel } from './reading-order-panel';
import { ReadingOrderSaves } from './reading-order-saves';
import { deviceOrderCopy } from './reading-order-device-copy';
import { readingOrderSync } from './reading-order-device';
import { syncedReadingCopy } from './reading-sync-copy';
import { hostedCheckpointHref, type HostedCheckpointHref, type HostedCheckpointItem } from './hosted-checkpoint-source';

type WindowPosition = { direction: 'next' | 'previous'; cursor: string | undefined; trail: PageTrail };
type Place = {
  edition: Extract<ChapterWindow, { state: 'ready' }>['edition'];
  current: WindowPosition;
  opposite: WindowPosition | undefined;
};
type Places = Map<string, Place>;
export type ChapterQueueReturn = {
  subjectId: string;
  revision: string | undefined;
  occurrence: string;
  places: Places;
  order?: ReadingOrder;
};

function saveKey(item: AvailableChapter) {
  return JSON.stringify([
    item.subjectId,
    item.revision,
    item.catalogueId,
    item.publicationRevisionId,
    item.occurrenceId,
    item.bodyLanguage ?? item.resolvedLanguage,
  ]);
}
export type QueueOwner = {
  viewer: string;
  current: () => boolean;
  returning?: ChapterQueueReturn | undefined;
  order: ReadingOrder;
  changeOrder: (order: ReadingOrder) => void;
  startOrder: (href: string, selected: ChapterQueueReturn) => void;
};
export type OpenChapter = (event: MouseEvent<HTMLAnchorElement>, queue?: ChapterQueueReturn) => void;

type Props = {
  locale: Locale;
  bookHref: HostedCheckpointHref;
  openChapter: OpenChapter;
  owner: QueueOwner;
  clue: (item: AvailableChapter) => React.ReactNode;
};
const first = (direction: WindowPosition['direction']): WindowPosition => ({
  direction,
  cursor: undefined,
  trail: startTrail(undefined),
});
const control = {
  type: 'button',
  size: 'sm',
  variant: 'outline',
  className: 'ui-control-sm h-auto max-w-full whitespace-normal',
} as const;
const destination =
  'ui-control-sm flex min-w-0 items-center gap-1 rounded-sm text-destination underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function ChapterQueue({
  items,
  listRef,
  ...props
}: Props & {
  items: HostedCheckpointItem[];
  listRef: ((node: HTMLElement | null) => void) | undefined;
}) {
  const options = { locale: props.locale };
  const list = useRef<HTMLDivElement>(null);
  // Keep only accepted cursor trails. Leaving the visible pair unmounts its rows and cancels reads.
  const [places] = useState<Places>(() => props.owner.returning?.places ?? new Map());
  useLayoutEffect(() => {
    const eligible = new Set(items.flatMap((item) => (item.availability === 'available' ? [saveKey(item)] : [])));
    for (const key of places.keys()) if (!eligible.has(key)) places.delete(key);
  }, [items, places]);
  const [start, setStart] = useState(() => {
    const index = items.findIndex(
      (item) => item.availability === 'available' && item.subjectId === props.owner.returning?.subjectId,
    );
    return Math.max(0, index - (index % 2));
  });
  const move = (offset: number) => {
    setStart(start + offset);
    list.current?.focus();
    list.current?.scrollIntoView({ block: 'start' });
  };
  const { order, changeOrder } = props.owner;
  const copy = readingOrderCopy[props.locale];
  const device = deviceOrderCopy[props.locale];
  const synced = syncedReadingCopy[props.locale];
  const { viewer } = props.owner;
  const markAdapter = useMemo(() => chapterMarkSync(viewer), [viewer]);
  const orderAdapter = useMemo(() => readingOrderSync(viewer, props.locale), [viewer, props.locale]);
  const [markRevision, received] = useReducer((n: number) => n + 1, 0);
  const enabled = useSyncEnabled(viewer, 'chapter-marks');
  const ordersEnabled = useSyncEnabled(viewer, 'reading-orders');
  const [showSaves, setShowSaves] = useState(false);
  useAccountSync(showSaves ? null : orderAdapter);
  const [opened, setOpened] = useState('');
  const [reviewKey, setReviewKey] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const choosing = order.mode === 'choose';
  const reviewing = order.mode === 'review' && order.items.length > 0;
  const changeMode = (mode: ReadingOrder['mode']) => {
    setOpened('');
    changeOrder({ ...order, mode });
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: 'start' });
  };
  const review = order.items.length > 0 && !reviewing && (
    <Button {...control} variant="default" onClick={() => changeMode('review')}>
      {copy.title} · {order.items.length}/{orderLimit}
    </Button>
  );
  return (
    <div
      ref={(node) => {
        list.current = node;
        listRef?.(node);
      }}
      tabIndex={-1}
      className="scroll-mt-24 space-y-2 text-sm wrap-anywhere focus-visible:outline-ring"
    >
      <div className="flex flex-wrap items-center gap-2">
        {reviewing && (
          <h3 className="me-auto basis-full font-semibold @md/checkpoints:basis-auto">
            {copy.title} · {order.items.length}/{orderLimit}
          </h3>
        )}
        {!showSaves && (items.length > 0 || reviewing) && (
          <Button
            {...control}
            variant={choosing ? 'secondary' : 'outline'}
            aria-pressed={choosing}
            onClick={() => changeMode(choosing ? 'browse' : 'choose')}
          >
            {choosing && <Check aria-hidden />}
            {copy.choose}
          </Button>
        )}
        {!showSaves && review}
        {!showSaves && (
          <Button
            {...control}
            ref={trigger}
            variant={reviewing ? 'outline' : 'ghost'}
            onClick={() => {
              setOpened('');
              setShowSaves(true);
            }}
          >
            {reviewing ? (ordersEnabled ? synced.keep : device.keep) : device.list}
          </Button>
        )}
        {showSaves && (
          <ReadingOrderSaves
            key={viewer}
            owner={props.owner}
            locale={props.locale}
            recheck={() => setReviewKey((key) => key + 1)}
            close={() => {
              setShowSaves(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
            open={(chapters, name) => {
              setShowSaves(false);
              setReviewKey((key) => key + 1);
              setOpened(name);
              changeOrder({ items: chapters, mode: 'review' });
              list.current?.focus({ preventScroll: true });
              list.current?.scrollIntoView({ block: 'start' });
            }}
          />
        )}
      </div>
      {reviewing && opened && (
        <p role="status">
          <bdi className="font-medium">{opened}</bdi> · {device.opened}
        </p>
      )}
      {!showSaves && (reviewing || items.length > 0) && (
        <p className="text-muted-foreground">
          {reviewing
            ? copy.help
            : choosing
              ? ordersEnabled
                ? synced.hint
                : copy.hint
              : enabled
                ? synced.queue
                : m.chapterqueue_hint({}, options)}
        </p>
      )}
      <div hidden={showSaves || reviewing || choosing} className="empty:hidden">
        <AccountSync key={viewer} adapter={markAdapter} onApplied={received} />
      </div>
      <fieldset disabled={showSaves} hidden={showSaves && !reviewing} className="min-w-0">
        {reviewing ? (
          <ReadingOrderPanel
            key={reviewKey}
            owner={props.owner}
            locale={props.locale}
            onOpen={(href, pick) =>
              props.owner.startOrder(href, {
                places,
                subjectId: pick.subjectId,
                revision: pick.revision,
                occurrence: pick.occurrence,
                order: { ...order, opened: pick },
              })
            }
          />
        ) : (
          <>
            <ul className="grid gap-x-8 lg:grid-cols-2">
              {items.slice(start, start + 2).map((item, index) =>
                item.availability === 'available' ? (
                  <Work key={saveKey(item)} {...props} places={places} item={item} markRevision={markRevision} />
                ) : (
                  <li key={index} className="border-b py-3 text-muted-foreground">
                    {m.book_reader_checkpoint_withheld({}, options)}
                  </li>
                ),
              )}
            </ul>
            {(items.length > 2 || review) && (
              <div className="flex flex-wrap items-center gap-2">
                {review}
                {start > 0 && (
                  <Button {...control} onClick={() => move(-2)}>
                    {m.chapterqueue_previous({}, options)}
                  </Button>
                )}
                {items.length > 2 && (
                  <span className="text-muted-foreground tabular-nums">
                    {start + 1}–{Math.min(items.length, start + 2)} / {items.length}
                  </span>
                )}
                {start + 2 < items.length && (
                  <Button {...control} onClick={() => move(2)}>
                    {m.chapterqueue_more({}, options)}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}

function Work({
  item,
  locale,
  owner,
  openChapter,
  bookHref,
  clue,
  places,
  markRevision,
}: Props & { item: AvailableChapter; places: Places; markRevision: number }) {
  const options = { locale };
  const router = useRouter();
  const host = useRef<HTMLLIElement>(null);
  const { subjectId, revision } = item;
  const { viewer, returning } = owner;
  const language = item.bodyLanguage ?? item.resolvedLanguage;
  const title = item.work?.value ?? item.title;
  const key = saveKey(item);
  const [position, setPosition] = useState<WindowPosition>(() => places.get(key)?.current ?? first('next'));
  const opposite = places.get(key)?.opposite;

  const { cursor, direction, trail } = position;
  const searchBudget = useRef(0);
  const [result, setResult] = useState<ChapterWindow>();
  const [marks, setMarks] = useState<ChapterMarks | null>(null);
  const [writing, setWriting] = useState(false);
  const active = useRef<AbortController | null>(null);
  const scope = useMemo(
    () => chapterMarkScope(viewer, subjectId, item.catalogueId, language),
    [viewer, subjectId, item.catalogueId, language],
  );
  const seen = useRef(markRevision);
  const chapters = (page: Extract<ChapterWindow, { state: 'ready' }>) => [
    page.saved,
    ...page.items.filter((row): row is QueueChapter => !!row),
  ];

  useLayoutEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    async function load() {
      if (!owner.current()) return;
      const previous = places.get(key);
      const page = await readChapterWindow({
        data: {
          viewer,
          subjectId,
          revision,
          locale,
          direction,
          ...(cursor && { cursor }),
          ...(previous && { expected: previous.edition }),
        },
        headers: csrfHeaders(),
        signal,
      });
      if (signal.aborted || !owner.current()) return;
      const history = page.state === 'ready' ? await chapterMarks(scope, chapters(page), signal) : null;
      if (signal.aborted || !owner.current()) return;
      if (page.state === 'ready') {
        places.set(key, {
          current: position,
          opposite: previous?.current.direction === direction ? previous.opposite : previous?.current,
          edition: page.edition,
        });
      } else if (page.state !== 'unavailable') {
        // A changed save, expired cursor or lost access invalidates both sides.
        places.delete(key);
      }
      // Stop on an unknown slot, a correction, or the first unmarked text. Skip at most two whole windows.
      if (
        page.state === 'ready' &&
        history &&
        searchBudget.current > 0 &&
        page.nextCursor &&
        !trail.prior.includes(page.nextCursor) &&
        page.items.length &&
        page.items.every((row) => row && history.get(row.occurrence) === 'read')
      ) {
        searchBudget.current--;
        setPosition({
          direction,
          cursor: page.nextCursor,
          trail: advanceTrail(trail, cursor, page.nextCursor, 'next'),
        });
        return;
      }
      setResult(page);
      setMarks(history);
    }
    void load().catch(() => {
      if (!signal.aborted && owner.current()) setResult({ state: 'unavailable' });
    });
    return () => controller.abort();
  }, [item, viewer, locale, position, key, places]);

  useLayoutEffect(() => {
    if (markRevision === seen.current || writing || result?.state !== 'ready') return;
    const controller = new AbortController();
    void chapterMarks(scope, chapters(result), controller.signal).then((next) => {
      if (controller.signal.aborted || !owner.current()) return;
      seen.current = markRevision;
      setMarks(next);
    });
    return () => controller.abort();
  }, [markRevision, result, scope, writing]);

  useLayoutEffect(() => {
    const node = host.current;
    if (!result || !node || returning?.subjectId !== subjectId || !owner.current()) return;
    restoreHistoryReturnFocus(
      router,
      'saved-chapters',
      node,
      viewer,
      () =>
        Array.from(node.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
          (link) => link.dataset.occurrence === returning.occurrence && revision === returning.revision,
        ) ??
        node.querySelector<HTMLAnchorElement>('a[href]') ??
        undefined,
    );
  }, [result, returning, viewer, router, subjectId, revision]);

  function move(next: WindowPosition, extraWindows = 0) {
    if (writing || !owner.current()) return;
    host.current?.focus({ preventScroll: true });
    host.current?.scrollIntoView({ block: 'start' });
    searchBudget.current = extraWindows;
    setResult(undefined);
    setPosition(next);
  }
  function open(event: MouseEvent<HTMLAnchorElement>, occurrence: string) {
    if (writing) return event.preventDefault();
    openChapter(event, { places, subjectId, revision, occurrence, order: owner.order });
  }
  async function mark(chapter: QueueChapter, read: boolean) {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || !owner.current() || writing || result?.state !== 'ready') return;
    setWriting(true);
    const next = await chapterMarks(scope, chapters(result), signal, {
      chapter,
      read,
      current: owner.current,
      committed: () => syncChanged(viewer, 'chapter-marks'),
    });
    if (signal.aborted || !owner.current()) return;
    setMarks(next);
    setWriting(false);
  }

  const earlier = direction === 'previous';
  const page = result?.state === 'ready' ? result : null;
  const rows = page ? (earlier ? [...page.items].reverse() : page.items) : [];
  const available = rows.filter((row): row is QueueChapter => !!row);
  const pending = available.filter((row) => marks?.get(row.occurrence) !== 'read');
  const peers = identityPeers(
    page ? [page.saved, ...available] : available,
    (row) => row.occurrence,
    (row) => [row.title],
  );
  const heading = earlier ? m.chapterqueue_before({}, options) : m.chapterqueue_after({}, options);
  function toggle(row: QueueChapter) {
    const read = marks?.get(row.occurrence) === 'read';
    const tied = peers.get(row.occurrence);
    if (owner.order.mode === 'choose' && page) {
      const pick: ReadingPick = {
        subjectId,
        revision,
        expected: page.edition,
        direction: row === page.saved ? 'next' : direction,
        cursor: row === page.saved ? undefined : cursor,
        catalogueId: page.catalogueId,
        language: page.language,
        occurrence: row.occurrence,
        body: row.body,
      };
      const { items } = owner.order;
      const index = items.findIndex((entry) => samePick(entry, pick));
      const full = index < 0 && items.length >= orderLimit;
      const copy = readingOrderCopy[locale];
      return (
        <Button
          {...control}
          variant={index < 0 ? 'outline' : 'secondary'}
          disabled={full}
          aria-pressed={index >= 0}
          onClick={() => {
            if (full || !owner.current()) return;
            const next = index < 0 ? [...items, pick] : items.filter((_, i) => i !== index);
            owner.changeOrder({ items: next, mode: 'choose' });
          }}
        >
          {index >= 0 ? (
            <>
              <Check aria-hidden />
              {index + 1}
              <span className="sr-only">{m.library_remove({}, options)}</span>
            </>
          ) : full ? (
            copy.full
          ) : (
            copy.add
          )}
          <span className="sr-only">
            {' '}
            · {title} · {row.title} {tied && shortenIdentifier(row.occurrence, tied)}
          </span>
        </Button>
      );
    }
    return (
      marks && (
        <Button
          {...control}
          variant={read ? 'secondary' : 'outline'}
          aria-pressed={read}
          aria-disabled={writing}
          onClick={() => void mark(row, !read)}
        >
          {read && <Check aria-hidden />}
          {read ? m.chapterqueue_read({}, options) : m.chapterqueue_mark({}, options)}
          <span className="sr-only">
            {' '}
            · {row.title} {tied && shortenIdentifier(row.occurrence, tied)}
          </span>
        </Button>
      )
    );
  }
  function link(row: QueueChapter) {
    const tied = peers.get(row.occurrence);
    return (
      <a
        className={destination}
        href={row.href}
        hrefLang={language}
        data-history-return-key={subjectId}
        data-occurrence={row.occurrence}
        onClick={(event) => open(event, row.occurrence)}
      >
        {marks && row === pending[0] && <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />}
        <span className="min-w-0">
          <bdi lang={language}>{row.title}</bdi>
          {tied && <bdi dir="ltr"> · {shortenIdentifier(row.occurrence, tied)}</bdi>}
          {marks?.get(row.occurrence) === 'changed' && (
            <span className="block font-medium text-foreground">{m.chapterqueue_changed({}, options)}</span>
          )}
        </span>
      </a>
    );
  }
  const detail = clue(item);
  return (
    <li tabIndex={-1} ref={host} className="min-w-0 scroll-mt-24 space-y-2 border-b py-3 focus-visible:outline-ring">
      <h3 className="text-base font-semibold">
        <bdi lang={item.work?.language ?? language}>{title}</bdi>
        {detail && <> · {detail}</>}
        {language && (
          <span className="text-sm font-normal text-muted-foreground">
            {' '}
            · {languageName(language, locale) ?? language}
          </span>
        )}
      </h3>
      <div className="flex items-center justify-between gap-2">
        <a
          href={hostedCheckpointHref(item, locale, bookHref)}
          className={destination}
          hrefLang={language}
          data-history-return-key={subjectId}
          data-occurrence="saved"
          onClick={(event) => open(event, 'saved')}
        >
          <span className="min-w-0">
            {m.book_reader_checkpoint_go({}, options)}
            {item.work && (
              <>
                {' '}
                · <bdi lang={language}>{item.title}</bdi>
              </>
            )}
            {page && !page.revised && marks?.get(page.saved.occurrence) === 'changed' && (
              <span className="block font-medium text-foreground">{m.chapterqueue_changed({}, options)}</span>
            )}
          </span>
        </a>
        {page && !page.revised && toggle(page.saved)}
      </div>
      {page ? (
        <>
          {page.revised && (
            <div>
              <p>{m.library_hosted_revised({}, options)}</p>
              <div className="flex items-center justify-between gap-2">
                {link(page.saved)}
                {toggle(page.saved)}
              </div>
            </div>
          )}
          {!marks && (
            <div role="status">
              {m.chapterqueue_storage({}, options)}{' '}
              <Button {...control} onClick={() => move({ ...position })}>
                {m.gaprelease_retry({}, options)}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-1 border-t pt-2">
            <p aria-live="polite" className="font-medium">
              {heading}
              {marks && available.length > 0 && <> · {m.chapterqueue_left({ count: pending.length }, options)}</>}
            </p>
            <Button
              {...control}
              disabled={writing}
              onClick={() => move(opposite ?? first(earlier ? 'next' : 'previous'))}
            >
              {earlier ? m.chapterqueue_after({}, options) : m.chapterqueue_before({}, options)}
              {opposite?.trail.page && opposite.trail.page > 1 && (
                <> · {m.library_window_number({ page: opposite.trail.page }, options)}</>
              )}
            </Button>
          </div>
          <ul className="divide-y">
            {rows.map((row, i) =>
              row ? (
                <li key={row.occurrence} className="flex items-center justify-between gap-2 py-1">
                  {link(row)}
                  {toggle(row)}
                </li>
              ) : (
                <li key={i} className="py-2 text-muted-foreground">
                  {m.chapterqueue_withheld({}, options)}
                </li>
              ),
            )}
          </ul>
          {!rows.length && (
            <p className="text-muted-foreground">
              {page.nextCursor || cursor
                ? m.chapterqueue_sparse({}, options)
                : earlier
                  ? m.chapterqueue_start({}, options)
                  : m.gaprelease_end({}, options)}
            </p>
          )}
          {page.nextCursor && marks && pending.length === 0 && !trail.prior.includes(page.nextCursor) && (
            <Button
              {...control}
              disabled={writing}
              onClick={() =>
                move(
                  {
                    direction,
                    cursor: page.nextCursor ?? undefined,
                    trail: advanceTrail(trail, cursor, page.nextCursor ?? undefined, 'next'),
                  },
                  2,
                )
              }
            >
              {m.chapterqueue_find({}, options)}
            </Button>
          )}
          <VisitedPageNavigation
            section={heading + ' · ' + title}
            locale={locale}
            current={cursor}
            trail={trail}
            offered={page.nextCursor}
            busy={writing}
            onSelect={(target, movement) =>
              move({ direction, cursor: target, trail: advanceTrail(trail, cursor, target, movement) })
            }
          />
        </>
      ) : !result ? (
        <p role="status">{m.gaprelease_checking({}, options)}</p>
      ) : (
        <div role="status" className="space-y-2">
          <p>
            {result.state === 'stale'
              ? m.library_hosted_save_changed({}, options)
              : result.state === 'language'
                ? m.library_hosted_language_missing({}, options)
                : result.state === 'changed'
                  ? m.chapterqueue_refresh({}, options)
                  : result.state === 'unavailable'
                    ? m.gapedition_error({}, options)
                    : m.gapedition_missing({}, options)}
          </p>
          {result.state !== 'stale' && (
            <Button
              {...control}
              onClick={() => move(result.state === 'unavailable' ? { ...position } : first(direction))}
            >
              {m.gaprelease_retry({}, options)}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
