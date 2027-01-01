import { parseChapterPoint } from './chapter-point';
import { chapterPlacementMatch } from '@rezics/composition/chapter-discovery';
import { QueryClientContext, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { InputGroup, InputGroupButton, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowRight, BookOpen, ChevronUp, List } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { spoilerLevel } from '../../features/pages/shared';
import { withSubjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import { languageName } from '../../subject/language';
import type { Subject } from '../../subject/read-contract';
import { subjectViewHref } from '../../subject/subject-href';
import { bookWorkReturn, hostedBookHref, parseCanonicalChapterHref } from './address';
import { chapterRecordFragment } from './book-link';
import { chapterReading, placementOrdinals, type ChapterPlacement, type ChapterSeek } from './catalogue-chapters';
import { enteredChapterPosition, printedChapterPosition } from './chapter-number';
import { useChapterPlan } from './choose-chapters';
import { ChapterSearch, type ChapterSearchEntry } from './chapter-search';
import {
  ChapterContentsList,
  ChapterContentsRow,
  isChapterNumberLabel,
  chapterRowLink,
  MissingChapterEntry,
  PlacementLabel,
  useChapterReturnFocus,
} from './chapter-contents-list';
import { ContentsProgress } from './contents-progress';
import { ContentsDisclosure, contentsPreviewSize } from './contents-disclosure';
import { readCatalogueChapterWindow, readLinkedChapter } from './subject-contents-read';

type Scope = {
  id: string;
  context: string;
  realm?: string | undefined;
  locale: string;
  spoiler: 0 | 1 | 2;
};
type Book = { id: string; label: string };

function coordinate(row: ChapterPlacement, subject = row.id) {
  const position = printedChapterPosition(row.position) ?? '~';
  return { subject, statement: row.statement, position };
}

function subjectAddress(book: Book, scope: Scope, view: 'contents' | 'overview', point?: ChapterSeek) {
  const query = new URLSearchParams({ context: scope.context });
  if (scope.realm) query.set('realm', scope.realm);
  if (point) query.set('focus', ['chapter', point.statement, point.subject, point.position].join(':'));
  return subjectViewHref(book, scope.locale, view, query.toString()) + (point ? '#literary-reader' : '');
}

export function chapterAddress(row: ChapterPlacement, book: Book, scope: Scope) {
  return withSubjectVisitReturn(
    subjectAddress(row, scope, 'overview'),
    subjectAddress(book, scope, 'contents', coordinate(row)),
    scope.locale,
  );
}

export function chapterFocus(href?: string) {
  if (!href) return;
  const url = new URL(href, 'https://rezics.invalid');
  const focus = url.searchParams.get('focus');
  return (url.hash === '#literary-reader' || url.hash === '#book-contents-chapters') && focus?.startsWith('chapter:')
    ? focus.slice(8)
    : undefined;
}

export function useChapterViewer() {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = useSession();
  const viewer = observed.state === 'signed-in' ? observed.subject : null;
  const ready = observed.state === 'signed-out' || !!viewer;
  return { viewer: viewer ?? null, generation, ready, unavailable: observed.state === 'unavailable' };
}

function usePlacements(
  { id, context, locale, spoiler }: Scope,
  inverse: boolean,
  seek?: ChapterSeek,
  before = false,
  enabled = true,
  adjacent = false,
) {
  const { viewer, generation, ready, unavailable } = useChapterViewer();
  const input = { id, context, locale: locale as Locale, inverse, spoiler, viewer, seek, before };
  const result = useInfiniteQuery({
    queryKey: ['catalogue-chapters', input, generation],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam: cursor, signal }) => {
      const page = await readCatalogueChapterWindow({ data: { ...input, cursor }, signal });
      if (!page) throw new Error('Chapter window unavailable');
      return page;
    },
    getNextPageParam: ({ next }, _, __, seen) => (next && !seen.includes(next) ? next : undefined),
    enabled: ready && enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (!enabled) return { items: [] as ChapterPlacement[], pending: false, status: null, more: undefined };
  const seen = new Set<string>();
  let added = 0;
  const items =
    result.data?.pages.flatMap((page) => {
      const rows = page.items.filter((row) => {
        if (seen.has(row.statement)) return false;
        seen.add(row.statement);
        return true;
      });
      added = rows.length;
      return rows;
    }) ?? [];
  const options = { locale: locale as Locale };
  const more = result.hasNextPage ? () => void result.fetchNextPage({ cancelRefetch: false }) : undefined;
  const next = result.data?.pages.at(-1)?.next;
  const stalled = !more && !!next;
  const first = items[0];
  const needNext =
    adjacent && items.length === 1 && first && seek && first.statement === seek.statement && first.id === seek.subject;
  const scanning = ready && !result.isError && more && (!added || needNext) ? next : undefined;
  const pending = !!scanning || result.isFetching || (result.isPending && !unavailable);
  const status =
    unavailable || result.isError || stalled ? (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
        {m.subject_section_failed({}, options)}
        {!unavailable && (
          <Button size="sm" variant="outline" onClick={more ?? (() => void result.refetch())}>
            {m.subject_section_retry({}, options)}
          </Button>
        )}
      </div>
    ) : scanning && more ? (
      <ContentsProgress
        key={JSON.stringify([input, generation])}
        cursor={scanning}
        locale={locale}
        pending={result.isFetching || result.isPaused}
        read={more}
      />
    ) : pending && !items.length ? (
      <p role="status" className="py-2 text-sm text-muted-foreground">
        {m.subject_relation_loading({}, options)}
      </p>
    ) : null;
  return { items, pending, status, more, scanning };
}

/** Start each side at the same key. A missing assertion never authorizes its successor as a replacement. */
function useChapterRange(scope: Scope, seek?: ChapterSeek, adjacent = false) {
  const forward = usePlacements(scope, false, seek, false, true, adjacent);
  const previous = usePlacements(scope, false, seek, true, !!seek);
  const first = forward.items[0];
  const found =
    first &&
    seek &&
    (seek.statement
      ? first.statement === seek.statement && first.id === seek.subject
      : printedChapterPosition(first.position) === seek.position);
  return { forward, previous, found, pending: forward.pending || previous.pending };
}

export function ChapterJump({
  locale,
  jump,
  active,
  requestedPosition,
  missing,
}: {
  locale: Locale;
  jump: (position?: string) => void;
  active: boolean;
  requestedPosition?: string | undefined;
  missing?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'editing' | 'invalid' | 'submitted'>('submitted');
  const invalid = state === 'invalid';
  const gap = state === 'submitted' && missing && requestedPosition;
  const field = useId();
  const feedback = useId();
  const o = { locale };
  return (
    <form
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2 px-2"
      onSubmit={(event) => {
        event.preventDefault();
        const position = enteredChapterPosition(input.current!.value, 128, (chapter) =>
          m.atlas_reader_chapter({ chapter }, o),
        );
        if (!position) {
          setState('invalid');
          input.current!.focus();
          input.current!.select();
          return;
        }
        input.current!.value = position;
        setState('submitted');
        jump(position);
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <label className="text-sm" htmlFor={field}>
          {m.book_catalogue_jump({}, o)}
        </label>
        <InputGroup className="w-28 md:w-32">
          <InputGroupInput
            id={field}
            ref={input}
            inputMode="decimal"
            enterKeyHint="go"
            autoComplete="off"
            defaultValue={requestedPosition === '~' ? '' : requestedPosition}
            className="ui-touch-target px-1 text-center tabular-nums"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid || gap ? feedback : undefined}
            onChange={() => setState('editing')}
          />
          <InputGroupButton
            className="ui-touch-target"
            size="icon-sm"
            type="submit"
            aria-label={m.book_catalogue_jump({}, o)}
          >
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </InputGroupButton>
        </InputGroup>
      </div>
      {active && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-touch-target px-2"
          onClick={() => {
            input.current!.value = '';
            setState('submitted');
            jump();
            input.current!.focus();
          }}
        >
          {m.book_catalogue_start({}, o)}
        </Button>
      )}
      {invalid && (
        <p role="alert" id={feedback} className="basis-full text-sm text-destructive">
          {m.book_catalogue_number({}, o)}
        </p>
      )}
      {gap && (
        <p role="status" id={feedback} className="basis-full text-sm text-muted-foreground wrap-anywhere">
          {m.book_catalogue_no_number({ position: gap }, o)}
        </p>
      )}
    </form>
  );
}

export function CatalogueContents({
  scope,
  label,
  focus,
  online,
  discovery,
}: {
  scope: Scope;
  label: string;
  focus?: string | undefined;
  online?: ReactNode;
  discovery?: ChapterSearchEntry | undefined;
}) {
  const list = useId();
  const { locale } = scope;
  const plan = useChapterPlan({
    ...useChapterViewer(),
    id: scope.id,
    context: scope.context,
    locale: locale as Locale,
    label,
  });
  const o = { locale: locale as Locale };
  // Keep the focused jump field mounted while an explicit first-page request loads.
  const [request, setRequest] = useState<ChapterSeek | 'first' | undefined>(() => parseChapterPoint(focus));
  const target = request === 'first' ? undefined : request;
  const { forward, previous, found, pending } = useChapterRange(scope, target);
  const [earlier, setEarlier] = useState(0);
  const [later, setLater] = useState(0);
  const selected = useRef<HTMLAnchorElement>(null);
  const jump = useRef<Element | null>(null);
  const anchor = found ? forward.items[0]?.statement : undefined;
  const initial = Math.min(Math.max(3, contentsPreviewSize - forward.items.length), previous.items.length);
  const leading = initial + earlier;
  const trailing = contentsPreviewSize - initial + later;
  const rows = [...previous.items.slice(0, leading).reverse(), ...forward.items.slice(0, trailing)];
  const ordinals = placementOrdinals(rows);
  const hasEarlier = leading < previous.items.length || !!previous.more;
  const hasLater = trailing < forward.items.length || !!forward.more;
  const status = (forward.status || previous.status) && (
    <>
      {forward.status}
      {previous.status}
    </>
  );
  const missing = !pending && !status && target && !found;
  useEffect(() => {
    if (pending || !anchor || !selected.current) return;
    if (
      jump.current === document.activeElement ||
      document.activeElement === document.body ||
      (target?.statement && document.activeElement === selected.current.closest('main'))
    ) {
      selected.current.focus({ preventScroll: true });
      selected.current.scrollIntoView({ block: 'nearest' });
    }
    jump.current = null;
  }, [anchor, pending, target]);
  const reset = () => {
    setEarlier(0);
    setLater(0);
  };
  const jumpControl = (hasEarlier ||
    hasLater ||
    later > 0 ||
    earlier > 0 ||
    missing ||
    (request && (pending || status))) && (
    <ChapterJump
      locale={o.locale}
      active={!!target}
      requestedPosition={target?.position}
      missing={!!missing && !target.statement}
      jump={(position) => {
        reset();
        jump.current = position ? document.activeElement : null;
        setRequest(position ? { position } : 'first');
      }}
    />
  );
  if (online && !jumpControl && !rows.length && !hasLater)
    return (
      <>
        {status}
        {online}
      </>
    );
  return (
    <>
      <section
        id={list}
        data-slot="catalogue-chapters"
        aria-label={m.book_catalogue_records({}, o)}
        aria-busy={pending}
        className="min-w-0"
      >
        {online && <h4 className="px-2 text-sm font-medium">{m.book_catalogue_records({}, o)}</h4>}
        <ChapterSearch entry={discovery} jump={jumpControl} actions={(rows.length > 0 || plan.active) && plan.toggle}>
          {missing && target.statement && <MissingChapterEntry locale={o.locale} />}
          {hasEarlier && !previous.scanning && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm w-full text-muted-foreground"
              aria-controls={list}
              aria-disabled={pending || undefined}
              onClick={() => {
                if (pending) return;
                if (leading + contentsPreviewSize > previous.items.length) previous.more?.();
                setEarlier(Math.min(leading, previous.items.length) - initial + contentsPreviewSize);
              }}
            >
              <ChevronUp aria-hidden />
              {m.book_catalogue_earlier({}, o)}
            </Button>
          )}
          <ChapterContentsList>
            {rows.map((row) => (
              <ChapterContentsRow
                key={row.statement}
                occurrenceId={row.statement}
                chapter={
                  <div className="flex min-w-0 items-center">
                    {plan.choice(row, ordinals.get(row.statement))}
                    <a
                      ref={row.statement === anchor ? selected : undefined}
                      aria-current={row.statement === anchor ? 'location' : undefined}
                      href={chapterAddress(row, { id: scope.id, label }, scope)}
                      className={chapterRowLink + ' flex-1'}
                    >
                      <PlacementLabel row={row} locale={o.locale} ordinal={ordinals.get(row.statement)} />
                    </a>
                  </div>
                }
              />
            ))}
          </ChapterContentsList>
          {status}
          {!target && !hasLater && !status && !rows.length && (
            <p className="px-2 py-2 text-sm text-muted-foreground">{m.book_catalogue_empty({}, o)}</p>
          )}
          <ContentsDisclosure
            controls={list}
            locale={locale}
            pending={pending}
            onMore={
              hasLater && !forward.scanning
                ? () => {
                    if (trailing + contentsPreviewSize > forward.items.length) forward.more?.();
                    setLater(Math.min(trailing, forward.items.length) + initial);
                  }
                : undefined
            }
            onLess={later || earlier ? reset : undefined}
          />
          {plan.review}
        </ChapterSearch>
      </section>
      {online && <h4 className="px-2 pt-4 text-sm font-medium">{m.book_catalogue_read({}, o)}</h4>}
      {online}
    </>
  );
}

function Neighbours({ scope, parent }: { scope: Scope; parent: ChapterPlacement }) {
  const { forward, previous, found, pending } = useChapterRange(
    { ...scope, id: parent.id },
    coordinate(parent, scope.id),
    true,
  );
  const o = { locale: scope.locale as Locale };
  if (forward.status || previous.status)
    return (
      <>
        {forward.status}
        {previous.status}
      </>
    );
  if (!found)
    return pending ? null : (
      <p role="status" className="text-sm text-muted-foreground">
        {m.book_catalogue_missing({}, o)}
      </p>
    );
  const link = (row: ChapterPlacement, before: boolean) => (
    <a
      href={chapterAddress(row, parent, scope)}
      className={`grid min-w-0 content-start gap-1 rounded py-1 hover:underline focus-visible:ring-2 focus-visible:ring-ring ${before ? '' : 'col-start-2 text-end'}`}
    >
      <span className={`flex items-center gap-1 text-sm text-muted-foreground ${before ? '' : 'justify-end'}`}>
        {before && <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden />}
        {before ? m.book_catalogue_previous({}, o) : m.book_catalogue_next({}, o)}
        {!before && <ArrowRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden />}
      </span>
      <span className={`flex min-w-0 items-baseline gap-2 font-medium ${before ? '' : 'justify-end'}`}>
        <PlacementLabel row={row} locale={o.locale} />
      </span>
    </a>
  );
  const earlier = previous.items[0];
  const next = forward.items[1];
  return (
    <div className="grid max-w-lg grid-cols-2 gap-4">
      {earlier && link(earlier, true)}
      {next && link(next, false)}
    </div>
  );
}

type ParentChoice = ChapterPlacement & { positionLabel: string };

function ParentContents({
  scope,
  title,
  origin,
  children,
  preferencesPending,
}: {
  preferencesPending: boolean;
  scope: Scope;
  title: string;
  origin?: string | undefined;
  children: (
    contents: string | undefined,
    parent: ParentChoice | undefined,
    ready: boolean,
    unique: boolean,
  ) => ReactNode;
}) {
  const parents = usePlacements(scope, true);
  const [selected, setSelected] = useState<string>();
  const from = chapterFocus(origin);
  const source = origin && from ? new URL(origin, 'https://rezics.invalid') : undefined;
  const incoming = parseChapterPoint(from);
  const searchedHolder = incoming && from?.split(':')[3];
  const holder = searchedHolder ?? source?.pathname.split('/')[3];
  const seek =
    incoming?.subject === scope.id &&
    holder &&
    source?.searchParams.get('context') === scope.context &&
    (source.searchParams.get('realm') ?? undefined) === scope.realm
      ? { ...incoming, subject: holder }
      : undefined;
  const original = (row: ChapterPlacement) => row.statement === seek?.statement && row.id === holder;
  const focused = usePlacements(scope, true, seek, false, !!seek && !!parents.more && !parents.items.some(original));
  const extra = focused.items.find(original);
  const items = extra ? [...parents.items, extra] : parents.items;
  const parent = selected ? items.find((row) => row.statement === selected) : from ? items.find(original) : items[0];
  const pending = parents.pending || focused.pending;
  const status = (parents.status || focused.status) && (
    <>
      {parents.status}
      {focused.status}
    </>
  );
  const o = { locale: scope.locale as Locale };
  const missing = (selected || from) && !parent && !pending && !status;
  const choose = items.length > (parent ? 1 : 0);
  const ordinals = placementOrdinals(items);
  function entryNumber(item: ChapterPlacement) {
    const number = ordinals.get(item.statement);
    return number && m.literary_edition_chapters_entry({ number }, o);
  }
  function placementLabel(item: ChapterPlacement) {
    const entry = entryNumber(item);
    const position =
      item.position && (choose || !isChapterNumberLabel(title, item.position, o.locale))
        ? m.book_catalogue_position({ position: item.position }, o)
        : undefined;
    return (
      <span className="min-w-0 wrap-anywhere">
        {position && (
          <>
            <bdi>{position}</bdi> ·{' '}
          </>
        )}
        <bdi lang={item.lang} className="font-medium">
          {item.label || m.subject_value_unlabelled({}, o)}
        </bdi>
        {entry && <> · {entry}</>}
      </span>
    );
  }
  const choice = parent && {
    ...parent,
    positionLabel: [parent.position || m.literary_edition_chapters_unknown({}, o), entryNumber(parent)]
      .filter(Boolean)
      .join(' · '),
  };
  const href =
    parent &&
    (original(parent) && searchedHolder
      ? origin
      : subjectAddress(parent, scope, 'contents', coordinate(parent, scope.id)));
  return (
    <>
      {(parent || parents.more || from || status || missing) && (
        <nav aria-label={m.subject_contents({}, o)} className="grid min-w-0 gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {choose && (
              <ChoiceField
                wrap
                className="w-fit"
                aria-label={m.book_catalogue_parent({}, o)}
                disabled={preferencesPending || pending}
                value={parent?.statement ?? ''}
                onValueChange={setSelected}
                items={[
                  ...(!parent ? [{ value: '', disabled: true, label: m.book_catalogue_parent({}, o) }] : []),
                  ...items.map((item) => ({ value: item.statement, label: placementLabel(item) })),
                ]}
              />
            )}
            {from && !parent && (
              <a
                className="ui-control-sm inline-flex items-center gap-2 text-sm underline underline-offset-4"
                href={origin}
              >
                <List className="size-4 shrink-0" aria-hidden />
                {m.subject_contents({}, o)}
              </a>
            )}
            {parent && (
              <a
                className="inline-flex min-h-9 min-w-0 items-center gap-2 underline underline-offset-4 wrap-anywhere"
                href={href}
              >
                <List className="size-4 shrink-0" aria-hidden />
                <span>
                  <span className={choose ? 'sr-only' : undefined}>{placementLabel(parent)} · </span>
                  <span className="text-sm">{m.subject_contents({}, o)}</span>
                </span>
              </a>
            )}
            {parents.more && !parents.scanning && (
              <Button size="sm" variant="ghost" disabled={pending} onClick={parents.more}>
                {m.disclosure_show_more({}, o)}
              </Button>
            )}
          </div>
          {missing && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.book_catalogue_missing({}, o)}
            </p>
          )}
          {status}
        </nav>
      )}
      {children(
        !origin || from || selected ? href : undefined,
        choice,
        !preferencesPending && !status && !missing && !pending && (!!parent || !parents.more),
        !parents.more && items.length === 1,
      )}
      {parent && <Neighbours key={parent.statement} scope={scope} parent={parent} />}
    </>
  );
}

export function useChapterTitle(href: string | undefined, locale: string) {
  const { viewer, generation, ready, unavailable } = useChapterViewer();
  const query = useQuery({
    queryKey: ['chapter-reading', href, locale, viewer, generation],
    queryFn: ({ signal }) => readLinkedChapter({ data: { href: href!, locale: locale as Locale, viewer }, signal }),
    enabled: ready && !!href,
    retry: false,
    gcTime: 0,
  });
  return {
    title: ready && !query.isError && !query.isFetching ? query.data : undefined,
    pending: !unavailable && (query.isPending || query.isFetching),
    retry: query.refetch,
  };
}

function LinkedChapter({
  href,
  locale,
  workReturn,
  recordTitle,
}: {
  href: string;
  locale: Locale;
  workReturn: string | undefined;
  recordTitle: string;
}) {
  const { title, pending, retry } = useChapterTitle(href, locale);
  const chapter = parseCanonicalChapterHref(href);
  const o = { locale };
  if (!chapter || !title)
    return (
      <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {pending ? m.book_reader_loading({}, o) : m.book_reader_unavailable({}, o)}
        {!pending && (
          <Button size="sm" variant="outline" onClick={() => void retry()}>
            {m.book_reader_retry({}, o)}
          </Button>
        )}
      </div>
    );
  const language = chapter.selection.bodyLanguage;
  return (
    <a
      className={buttonVariants({
        size: 'lg',
        className:
          'ui-control h-auto min-h-11 max-w-full min-w-[min(100%,11rem)] grow py-2 text-center whitespace-normal wrap-anywhere sm:min-w-60 sm:grow-0',
      })}
      href={hostedBookHref(chapter.input.catalogueId, locale, {
        ...chapter.input.search,
        ...(workReturn ? { workReturn } : {}),
      })}
    >
      <BookOpen aria-hidden />
      <span>
        {m.book_catalogue_read({}, o)}
        {title !== recordTitle && (
          <>
            {' '}
            · <bdi>{title}</bdi>
          </>
        )}
        {language && (
          <>
            {' '}
            · <bdi>{languageName(language, locale) ?? language}</bdi>
          </>
        )}
      </span>
    </a>
  );
}

export function ChapterOverview({
  subject,
  title,
  scope,
  origin,
  workReturn,
  preferencesPending,
  editor,
  actions,
}: {
  subject: Subject;
  title: string;
  scope: Scope;
  origin?: string | undefined;
  workReturn: string | undefined;
  preferencesPending: boolean;
  actions: ReactNode;
  editor: (
    parent: (ParentChoice & { recordHref: string | undefined }) | undefined,
    allowUnqualified: boolean,
  ) => ReactNode;
}) {
  const locale = scope.locale as Locale;
  const record = useChapterReturnFocus<HTMLElement>(
    !preferencesPending && !!workReturn?.endsWith(chapterRecordFragment),
  );
  const links = (subject.statements[chapterReading] ?? []).flatMap((row) => {
    if (
      row.rank === 'deprecated' ||
      spoilerLevel(row) > scope.spoiler ||
      row.property.id !== chapterReading ||
      row.property.data_type !== 'string' ||
      row.value.type !== 'value' ||
      typeof row.value.content !== 'string' ||
      !parseCanonicalChapterHref(row.value.content)
    )
      return [];
    return [{ href: row.value.content, qualifiers: row.qualifiers }];
  });
  return (
    <section
      ref={record}
      id={chapterRecordFragment.slice(1)}
      tabIndex={-1}
      aria-labelledby="subject-heading"
      data-slot="chapter-overview"
      className="grid w-full min-w-0 scroll-mt-36 gap-2 [&>nav]:text-sm [&>nav]:text-muted-foreground"
    >
      <ParentContents
        key={JSON.stringify([scope.id, scope.context, scope.realm, scope.locale, origin])}
        title={title}
        scope={scope}
        origin={origin}
        preferencesPending={preferencesPending}
      >
        {(contents, parent, ready, unique) => {
          const placement = parent && { statement: parent.statement, unique };
          const readings = new Set(
            ready
              ? links.flatMap(({ href, qualifiers }) => (chapterPlacementMatch(qualifiers, placement) ? [href] : []))
              : [],
          );
          let back = bookWorkReturn(workReturn, locale);
          if (back) {
            const url = new URL(back, 'https://rezics.invalid');
            if (contents) url.searchParams.set('via', contents);
            back = bookWorkReturn(url.pathname + url.search + chapterRecordFragment, locale) ?? back;
          }
          return (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {ready && !readings.size && <p className="text-sm">{m.book_catalogue_unlinked({}, { locale })}</p>}
              {[...readings].map((href) => (
                <LinkedChapter key={href} href={href} locale={locale} workReturn={back} recordTitle={title} />
              ))}
              {editor(ready && parent ? { ...parent, recordHref: back } : undefined, ready && (!parent || unique))}
              {actions}
            </div>
          );
        }}
      </ParentContents>
    </section>
  );
}
