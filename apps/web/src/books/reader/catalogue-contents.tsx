import { QueryClientContext, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { spoilerLevel } from '../../features/pages/shared';
import { withSubjectVisitReturn } from '../../features/pages/subject-visit-return';
import { m } from '../../paraglide/messages.js';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import type { Subject } from '../../subject/types';
import { subjectViewHref } from '../../subject/subject-href';
import { bookWorkReturn, hostedBookHref, parseCanonicalChapterHref } from './address';
import { chapterReading, type ChapterPlacement } from './catalogue-chapters';
import { ChapterContentsList, ChapterContentsRow } from './chapter-contents-list';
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

function subjectAddress(book: Book, scope: Scope, view: 'contents' | 'overview', statement?: string) {
  const query = new URLSearchParams({ context: scope.context });
  if (scope.realm) query.set('realm', scope.realm);
  if (statement) query.set('focus', 'chapter:' + statement);
  return subjectViewHref(book, scope.locale, view, query.toString()) + (statement ? '#literary-reader' : '');
}

function chapterAddress(row: ChapterPlacement, book: Book, scope: Scope) {
  return withSubjectVisitReturn(
    subjectAddress(row, scope, 'overview'),
    subjectAddress(book, scope, 'contents', row.statement),
    scope.locale,
  );
}

export function chapterFocus(href?: string) {
  if (!href) return;
  const url = new URL(href, 'https://rezics.invalid');
  const focus = url.searchParams.get('focus');
  return url.hash === '#literary-reader' && focus?.startsWith('chapter:') ? focus.slice(8) : undefined;
}

function useChapterViewer() {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = useSession();
  const viewer = observed.state === 'signed-in' ? observed.subject : null;
  const ready = observed.state === 'signed-out' || !!viewer;
  return { viewer: viewer ?? null, generation, ready, unavailable: observed.state === 'unavailable' };
}

function usePlacements({ id, context, locale, spoiler }: Scope, inverse: boolean) {
  const { viewer, generation, ready, unavailable } = useChapterViewer();
  const input = { id, context, locale: locale as Locale, inverse, spoiler, viewer };
  const result = useInfiniteQuery({
    queryKey: ['catalogue-chapters', input, generation],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam: cursor, signal }) => {
      const page = await readCatalogueChapterWindow({ data: { ...input, cursor }, signal });
      if (!page) throw new Error('Chapter window unavailable');
      return page;
    },
    getNextPageParam: ({ next }, _, __, seen) => (next && !seen.includes(next) ? next : undefined),
    enabled: ready,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const seen = new Set<string>();
  const items =
    result.data?.pages
      .flatMap((page) => page.items)
      .filter((row) => {
        if (seen.has(row.statement)) return false;
        seen.add(row.statement);
        return true;
      }) ?? [];
  const options = { locale: locale as Locale };
  const pending = result.isFetching || (result.isPending && !unavailable);
  const more = result.hasNextPage ? () => void result.fetchNextPage() : undefined;
  const status =
    unavailable || result.isError ? (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
        {m.subject_section_failed({}, options)}
        {!unavailable && (
          <Button size="sm" variant="outline" onClick={more ?? (() => void result.refetch())}>
            {m.book_reader_retry({}, options)}
          </Button>
        )}
      </div>
    ) : pending && !items.length ? (
      <p role="status" className="py-2 text-sm text-muted-foreground">
        {m.subject_relation_loading({}, options)}
      </p>
    ) : null;
  return { items, pending, status, more, count: result.data?.pages.length ?? 0 };
}

/** Cold visits can start near a page edge. Bound automatic lookups, leaving later pages under reader control. */
function useFindPlacement(window: ReturnType<typeof usePlacements>, statement: string | undefined, adjacent = false) {
  const index = statement ? window.items.findIndex((row) => row.statement === statement) : -1;
  const seek = !!statement && (index < 0 || (adjacent && index === window.items.length - 1));
  const { more, pending, status, count } = window;
  useEffect(() => {
    if (seek && count < 5 && !pending && !status) more?.();
  }, [seek, count, pending, status, more]);
  return index;
}

export function CatalogueContents({
  scope,
  label,
  focus,
  online,
}: {
  scope: Scope;
  label: string;
  focus?: string | undefined;
  online?: ReactNode;
}) {
  const list = useId();
  const { locale } = scope;
  const o = { locale: locale as Locale };
  const window = usePlacements(scope, false);
  const index = useFindPlacement(window, focus);
  const [limit, setLimit] = useState(contentsPreviewSize);
  const selected = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (index < 0) return;
    setLimit((previous) => Math.max(previous, index + 1));
  }, [index]);
  useEffect(() => {
    if (index >= 0 && index < limit && selected.current && document.activeElement === document.body) {
      selected.current.focus({ preventScroll: true });
      selected.current.scrollIntoView({ block: 'center' });
    }
  }, [index, limit]);
  const { items, more, pending, status } = window;
  const reveal = () => {
    if (limit + contentsPreviewSize > items.length) more?.();
    setLimit(Math.min(limit, items.length) + contentsPreviewSize);
  };
  if (online && !items.length && !more)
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
        aria-label={m.book_contents_chapters({}, o)}
        aria-busy={pending}
        className="min-w-0"
      >
        {online && <h4 className="px-2 text-sm font-medium">{m.book_contents_chapters({}, o)}</h4>}
        <ChapterContentsList>
          {items.slice(0, limit).map((row) => (
            <ChapterContentsRow
              key={row.statement}
              occurrenceId={row.statement}
              chapter={
                <a
                  ref={row.statement === focus ? selected : undefined}
                  href={chapterAddress(row, { id: scope.id, label }, scope)}
                  className="ui-control-sm flex min-w-0 items-center gap-3 rounded px-2 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {row.position &&
                    row.label !==
                      m.book_reader_chapter({}, { locale: locales.find((code) => code === row.lang) ?? o.locale }) +
                        ' ' +
                        row.position && (
                      <bdi className="min-w-6 max-w-1/4 text-end text-muted-foreground tabular-nums wrap-anywhere">
                        {row.position}
                      </bdi>
                    )}
                  <bdi lang={row.lang} className="min-w-0 underline underline-offset-4 wrap-anywhere">
                    {row.label || m.subject_value_unlabelled({}, o)}
                  </bdi>
                </a>
              }
            />
          ))}
        </ChapterContentsList>
        {status}
        {!more && !status && !items.length && (
          <p className="px-2 py-2 text-sm text-muted-foreground">{m.book_catalogue_empty({}, o)}</p>
        )}
        <ContentsDisclosure
          controls={list}
          locale={locale}
          pending={pending}
          onMore={items.length > limit || more ? reveal : undefined}
          onLess={limit > contentsPreviewSize ? () => setLimit(contentsPreviewSize) : undefined}
        />
      </section>
      {online && <h4 className="px-2 pt-4 text-sm font-medium">{m.book_catalogue_read({}, o)}</h4>}
      {online}
    </>
  );
}

function Neighbours({ scope, parent }: { scope: Scope; parent: ChapterPlacement }) {
  const window = usePlacements({ ...scope, id: parent.id }, false);
  const index = useFindPlacement(window, parent.statement, true);
  const current = window.items[index];
  const o = { locale: scope.locale as Locale };
  if (window.status) return window.status;
  if (current?.id !== scope.id) {
    return window.more && !window.pending ? (
      <Button variant="outline" size="sm" onClick={window.more}>
        {m.book_catalogue_find({}, o)}
      </Button>
    ) : null;
  }
  const previous = window.items[index - 1];
  const next = window.items[index + 1];
  const link = (row: ChapterPlacement, before: boolean) => (
    <a
      href={chapterAddress(row, parent, scope)}
      className={`grid min-w-0 gap-1 rounded py-1 hover:underline focus-visible:ring-2 focus-visible:ring-ring ${before ? '' : 'col-start-2 text-end'}`}
    >
      <span className={`flex items-center gap-1 text-sm text-muted-foreground ${before ? '' : 'justify-end'}`}>
        {before && <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden />}
        {before ? m.book_reader_previous({}, o) : m.book_reader_next({}, o)}
        {!before && <ArrowRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden />}
      </span>
      <bdi lang={row.lang} className="font-medium wrap-anywhere">
        {row.label || row.position || m.subject_value_unlabelled({}, o)}
      </bdi>
    </a>
  );
  return (
    <div className="grid grid-cols-2 gap-4">
      {previous && link(previous, true)}
      {next
        ? link(next, false)
        : window.more &&
          !window.pending && (
            <Button variant="outline" size="sm" onClick={window.more}>
              {m.book_catalogue_find({}, o)}
            </Button>
          )}
    </div>
  );
}

function ParentContents({ scope, origin }: { scope: Scope; origin?: string | undefined }) {
  const parents = usePlacements(scope, true);
  const { items, more, pending, status } = parents;
  const [selected, setSelected] = useState<string>();
  const wanted = selected ?? chapterFocus(origin);
  const index = useFindPlacement(parents, wanted);
  const parent = items[index] ?? (!wanted || (!more && !pending) ? items[0] : undefined);
  const o = { locale: scope.locale as Locale };
  const missingOrigin = origin && chapterFocus(origin) && index < 0 && !selected;
  if (!parent && !more && !missingOrigin) return status;
  return (
    <nav aria-label={m.subject_contents({}, o)} className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {missingOrigin && (
          <a className="underline underline-offset-4" href={origin}>
            {m.literary_visit_return({}, o)}
          </a>
        )}
        {parent && (
          <a
            className="inline-flex min-h-9 min-w-0 items-center gap-2 underline underline-offset-4 wrap-anywhere"
            href={subjectAddress(parent, scope, 'contents', parent.statement)}
          >
            <BookOpen className="size-4 shrink-0" aria-hidden />
            <span>
              <bdi lang={parent.lang}>{parent.label || m.subject_value_unlabelled({}, o)}</bdi> ·{' '}
              {m.subject_contents({}, o)}
            </span>
          </a>
        )}
        {parent && items.length > 1 && (
          <NativeSelect
            className="max-w-full min-w-0"
            aria-label={m.book_catalogue_parent({}, o)}
            value={parent?.statement}
            onChange={(event) => setSelected(event.target.value)}
          >
            {items.map((item) => (
              <NativeSelectOption key={item.statement} value={item.statement}>
                {[item.label, item.position].filter(Boolean).join(' · ')}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        {more && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={more}>
            {m.disclosure_show_more({}, o)}
          </Button>
        )}
      </div>
      {status}
      {parent && <Neighbours key={parent.statement} scope={scope} parent={parent} />}
    </nav>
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
  return { title: query.data, pending: !unavailable && query.isPending, retry: query.refetch };
}

function LinkedChapter({ href, locale, workReturn }: { href: string; locale: Locale; workReturn: string | undefined }) {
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
  return (
    <a
      className={buttonVariants({ className: 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere' })}
      href={hostedBookHref(chapter.input.catalogueId, locale, {
        ...chapter.input.search,
        ...(workReturn ? { workReturn } : {}),
      })}
    >
      <BookOpen aria-hidden />
      {m.book_subject_read({}, o)} · <bdi>{title}</bdi>
      {chapter.selection.bodyLanguage && <bdi>{chapter.selection.bodyLanguage}</bdi>}
    </a>
  );
}

export function ChapterOverview({
  subject,
  scope,
  origin,
  workReturn,
  editor,
}: {
  subject: Subject;
  scope: Scope;
  origin?: string | undefined;
  workReturn: string | undefined;
  editor: ReactNode;
}) {
  const locale = scope.locale as Locale;
  const readings = new Set(
    (subject.statements[chapterReading] ?? []).flatMap((row) => {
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
      return [row.value.content];
    }),
  );
  return (
    <section data-slot="chapter-overview" className="grid min-w-0 gap-4">
      <ParentContents scope={scope} origin={origin} />
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {!readings.size && <p className="text-sm text-muted-foreground">{m.book_catalogue_unlinked({}, { locale })}</p>}
        {[...readings].map((href) => (
          <LinkedChapter key={href} href={href} locale={locale} workReturn={bookWorkReturn(workReturn, locale)} />
        ))}
        {editor}
      </div>
    </section>
  );
}
