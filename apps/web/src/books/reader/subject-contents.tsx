import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { QueryClientContext } from '@tanstack/react-query';
import { GitBranch } from 'lucide-react';
import { useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { languageName } from '../../subject/language';
import { contentsCopy } from '../../narrata/contents/copy';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { AnonymousSessionContext, useSession } from '../../session/query';
import { bookWorkReturn } from './address';
import { BookPublicationsList, PublicationChoices } from './book-publications-list';
import { withBookCatalogueReturn } from './catalogue-navigation';
import { ChapterSearch, type ChapterSearchEntry } from './chapter-search';
import { ChapterContentsList, ChapterContentsRow } from './chapter-contents-list';
import { ContentsProgress } from './contents-progress';
import { ContentsDisclosure, contentsPreviewSize } from './contents-disclosure';
import { useChapterEntry } from './reading-link';
import type { HostedFailure, HostedOccurrence, HostedRead } from './native-api';
import {
  appendSubjectContents,
  hostedSubjectChapterHref,
  hostedSubjectRouteHref,
  type HostedSubjectCatalogue,
  type HostedSubjectContentsSource,
  type SubjectContentsItem,
  type SubjectContentsRows,
} from './subject-contents-model';
import { readHostedSubjectCatalogues, readHostedSubjectChildren } from './subject-contents-read';

export type { HostedSubjectContentsSource } from './subject-contents-model';

const depthLimit = 16;
type ContentsPage<T> = { hasStoryRoute?: true; items: readonly T[]; nextCursor: string | null };
type ReadContents<T extends SubjectContentsItem> = (
  cursor: string | null,
  signal: AbortSignal,
) => Promise<HostedRead<ContentsPage<T>>>;
type ContentsState<T extends SubjectContentsItem> = {
  read: ReadContents<T>;
  phase: HostedFailure['state'] | 'loading' | 'ready';
  data: SubjectContentsRows<T> | null;
  visible: number;
  sparse?: boolean;
};

function useContentsRows<T extends SubjectContentsItem>(
  read: ReadContents<T>,
  publication?: { omit: string | undefined; resume: string | undefined },
) {
  const omit = publication?.omit;
  const resume = publication?.resume;
  const initial = useMemo<ContentsState<T>>(() => ({ read, phase: 'loading', data: null, visible: 0 }), [read]);
  const [stored, setStored] = useState(initial);
  const current = stored.read === read ? stored : initial;
  const { phase, data, visible } = current;
  const pending = phase === 'loading';
  useLoadingFeedback(pending && !!data);
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    const accept = (result: HostedRead<ContentsPage<T>>) => {
      if (controller.signal.aborted) return;
      if (result.state !== 'ready') {
        // Temporary failures can retry the same continuation. Retire rows on a disclosure or release change.
        setStored({ ...(result.state === 'unavailable' ? current : initial), phase: result.state });
        return;
      }
      const next = appendSubjectContents(data, result.value);
      if (!next) {
        setStored({ ...current, phase: 'unavailable' });
        return;
      }
      // A search return can point past the eight-row preview in its exact twenty-row publication page.
      const requested =
        !data && resume ? next.rows.findIndex(({ item }) => 'catalogueId' in item && item.catalogueId === resume) : -1;
      setStored({
        read,
        phase: 'ready',
        data: next,
        sparse: result.value.items.every((item) => !!omit && 'catalogueId' in item && item.catalogueId === omit),
        visible: Math.min(next.rows.length, Math.max(visible + contentsPreviewSize, requested + 1)),
      });
    };
    void read(data?.nextCursor ?? null, controller.signal).then(accept, () => accept({ state: 'unavailable' }));
    return () => controller.abort();
  }, [current, data, initial, pending, read, visible, omit, resume]);

  const rows = data?.rows.slice(0, visible) ?? [];
  const canReveal = data && (visible < data.rows.length || data.nextCursor !== null);
  const retry = () => setStored({ ...current, phase: 'loading' });
  const more = () => {
    if (!data || pending) return;
    const count = visible + contentsPreviewSize;
    if (count > data.rows.length && data.nextCursor) retry();
    else setStored({ ...current, visible: Math.min(count, data.rows.length) });
  };
  const less = () => setStored({ ...current, phase: 'ready', visible: contentsPreviewSize });
  return {
    rows,
    phase,
    pending,
    scanning: current.sparse && (phase === 'ready' || pending) ? data?.nextCursor : null,
    hasStoryRoute: data?.hasStoryRoute,
    retry,
    empty: phase === 'ready' && !rows.length && !canReveal,
    sole: data?.cursors.length === 0 && !canReveal && rows.length === 1,
    onMore: canReveal && (phase === 'ready' || pending) ? more : undefined,
    onLess: visible > contentsPreviewSize ? less : undefined,
  };
}

function ContentsStatus({ state, locale }: { state: HostedFailure['state'] | 'loading'; locale: Locale }) {
  const labels = {
    loading: m.book_reader_loading,
    unavailable: m.book_reader_unavailable,
    denied: m.book_reader_denied,
    'not-found': m.book_reader_not_found,
    changed: m.book_reader_changed,
  };
  return (
    <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
      {labels[state]({}, { locale })}
    </p>
  );
}

function ContentsControls({
  contents,
  locale,
  controls,
}: {
  contents: ReturnType<typeof useContentsRows>;
  locale: Locale;
  controls: string;
}) {
  const { phase, pending, rows, retry, onMore, onLess, scanning } = contents;
  if (scanning) return <ContentsProgress locale={locale} cursor={scanning} pending={pending} read={retry} />;
  return (
    <>
      {phase !== 'ready' && (!pending || rows.length === 0) && (
        <div className="flex flex-wrap items-center justify-center">
          <ContentsStatus state={phase} locale={locale} />
          {!pending && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              onClick={(event) => {
                event.currentTarget.ownerDocument.getElementById(controls)?.focus({ preventScroll: true });
                retry();
              }}
            >
              {m.book_reader_retry({}, { locale })}
            </Button>
          )}
        </div>
      )}
      <ContentsDisclosure
        slot="hosted-contents-disclosure"
        controls={controls}
        locale={locale}
        pending={pending}
        onMore={onMore}
        onLess={onLess}
      />
    </>
  );
}

type Scope = {
  source: HostedSubjectContentsSource;
  subjectId: string;
  locale: Locale;
  workReturn?: string | undefined;
  otherThan?: { catalogueId: string; title: string } | undefined;
  discovery?: Pick<ChapterSearchEntry, 'book' | 'viewer' | 'generation' | 'visit'> | undefined;
};
type HostedLevel = Scope & {
  catalogue: HostedSubjectCatalogue;
  catalogueCursor: string | null;
  parentId: string | null;
  depth: number;
};

function HostedPart({
  level,
  occurrenceId,
  title,
  position,
}: {
  position: number;
  level: HostedLevel;
  occurrenceId: string;
  title: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <ChapterContentsRow
      occurrenceId={occurrenceId}
      branch={{
        title,
        ...(level.otherThan && {
          label: m.literary_edition_chapters_entry({ number: position + 1 }, { locale: level.locale }),
          showLabel: true,
        }),
        expanded,
        disabled: level.depth >= depthLimit,
        indent: level.depth < 4,
        toggle: () => setExpanded((open) => !open),
        children: <HostedBranch {...level} parentId={occurrenceId} depth={level.depth + 1} />,
      }}
    />
  );
}

function HostedBranch(props: HostedLevel) {
  const { source, subjectId, catalogue, catalogueCursor, locale, parentId, workReturn } = props;
  const openChapter = useChapterEntry(locale);
  const id = useId();
  const read = useMemo(
    () => (cursor: string | null, signal: AbortSignal) =>
      source.children(subjectId, catalogue, parentId, cursor, signal),
    [source, subjectId, catalogue, parentId],
  );
  const contents = useContentsRows<HostedOccurrence>(read);
  const options = { locale };
  return (
    <div id={id} tabIndex={-1} className="min-w-0" aria-busy={contents.pending} data-slot="hosted-contents-branch">
      {!props.otherThan && parentId === null && contents.hasStoryRoute && (
        <a
          className={buttonVariants({ variant: 'secondary', className: 'ui-control my-2' })}
          href={withBookCatalogueReturn(hostedSubjectRouteHref(subjectId, catalogue, locale, workReturn), {
            subjectId,
            cursor: catalogueCursor,
          })}
        >
          <GitBranch aria-hidden />
          {contentsCopy(locale).route}
        </a>
      )}
      {contents.rows.length > 0 && (
        <ChapterContentsList>
          {contents.rows.map(({ item: row, cursor }) => {
            if (row.availability === 'unavailable') {
              return (
                <ChapterContentsRow
                  key={row.occurrenceId}
                  occurrenceId={row.occurrenceId}
                  unavailable={m.book_reader_selection_unavailable({}, options)}
                />
              );
            }
            if (row.kind === 'part') {
              return (
                <HostedPart
                  key={row.occurrenceId}
                  level={props}
                  position={row.position}
                  occurrenceId={row.occurrenceId}
                  title={row.title}
                />
              );
            }
            return (
              <ChapterContentsRow
                key={row.occurrenceId}
                occurrenceId={row.occurrenceId}
                chapter={
                  <a
                    onClick={openChapter}
                    href={withBookCatalogueReturn(
                      hostedSubjectChapterHref(subjectId, catalogue, row, cursor, locale, workReturn),
                      { subjectId, cursor: catalogueCursor },
                    )}
                    className="ui-control-sm flex min-w-0 items-center rounded px-2 py-2 text-sm hover:bg-muted hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {props.otherThan && (
                      <span className="me-3 min-w-6 text-end text-muted-foreground tabular-nums">
                        <span className="sr-only">
                          {m.literary_edition_chapters_entry({ number: row.position + 1 }, options)}
                        </span>
                        <span aria-hidden>{row.position + 1}</span>
                      </span>
                    )}
                    <bdi className="min-w-0 wrap-anywhere">{row.title}</bdi>
                    {props.otherThan && row.selectedLanguage && (
                      <bdi className="ms-auto ps-3 text-xs text-muted-foreground wrap-anywhere">
                        {languageName(row.selectedLanguage, locale) ?? row.selectedLanguage}
                      </bdi>
                    )}
                  </a>
                }
              />
            );
          })}
        </ChapterContentsList>
      )}
      {contents.empty && (
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          {m.book_reader_empty({}, options)}
        </p>
      )}
      <ContentsControls contents={contents} locale={locale} controls={id} />
    </div>
  );
}

function ContentsSession({ source, subjectId, locale, workReturn, discovery, otherThan }: Scope) {
  const id = useId();
  const [resume, setResume] = useState(discovery?.visit);
  const from = resume?.publicationCursor ?? null;
  const read = useMemo(
    () => (cursor: string | null, signal: AbortSignal) => source.discover(subjectId, cursor ?? from, signal),
    [source, subjectId, from],
  );
  const publications = useContentsRows<HostedSubjectCatalogue>(read, {
    omit: otherThan?.catalogueId,
    resume: resume?.source.kind === 'hosted' ? resume.source.catalogueId : undefined,
  });
  const [selection, setSelection] = useState<HostedSubjectCatalogue>();
  const options = { locale };
  const preferred = resume?.source;
  const chosen =
    preferred?.kind === 'hosted'
      ? publications.rows.find(
          ({ item }) =>
            item.catalogueId === preferred.catalogueId &&
            item.revisionId === preferred.revisionId &&
            item.sourceRevisionId === preferred.sourceRevisionId,
        )
      : publications.sole && !otherThan
        ? publications.rows[0]
        : publications.rows.find(({ item }) => item === selection);
  const publicationCursor = chosen?.cursor ?? from;
  const selected = chosen?.item;
  return (
    <section
      aria-label={m.book_reader_contents({}, options)}
      className={otherThan ? 'min-w-0 [&_a]:scroll-mt-[32dvh] [&_button]:scroll-mt-[32dvh]' : 'min-w-0'}
      data-slot="hosted-subject-contents"
    >
      <div
        id={id}
        tabIndex={-1}
        aria-busy={publications.pending}
        className={
          otherThan && selected
            ? 'sticky top-0 z-10 max-h-[30dvh] overflow-y-auto bg-popover shadow-[0_-1.5rem_0_var(--popover)]'
            : undefined
        }
      >
        {resume && (from || (!chosen && !publications.pending)) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-touch-target"
            onClick={() => setResume(undefined)}
          >
            {m.book_reader_catalogues_heading({}, options)}
          </Button>
        )}
        {otherThan ? (
          <>
            {!selected && (
              <p className="mb-3 text-sm text-muted-foreground wrap-anywhere">
                {m.book_reader_current_publication({}, options)} · <bdi>{otherThan.title}</bdi>
              </p>
            )}
            <PublicationChoices
              items={publications.rows
                .map(({ item }) => item)
                .filter((item) => item.catalogueId !== otherThan.catalogueId)}
              locale={locale}
              selected={selected}
              choose={setSelection}
              more={publications.phase !== 'ready' || !!publications.onMore}
            />
          </>
        ) : (
          !publications.sole &&
          publications.rows.length > 0 && (
            <fieldset className="min-w-0 space-y-2 pb-2">
              <legend className="text-sm font-medium">{m.book_reader_catalogues_heading({}, options)}</legend>
              <BookPublicationsList
                items={publications.rows.map(({ item }) => item)}
                locale={locale}
                actionFor={(item) => ({
                  kind: 'select',
                  selected: chosen?.item === item,
                  onClick: () => {
                    setResume(undefined);
                    setSelection(chosen?.item === item ? undefined : item);
                  },
                })}
              />
            </fieldset>
          )
        )}
        {!otherThan && publications.empty && (
          <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
            {m.book_contents_no_chapters({}, options)}
          </p>
        )}
        {(!otherThan || !selected) && <ContentsControls contents={publications} locale={locale} controls={id} />}
      </div>
      {selected?.sourceRevisionId ? (
        <ChapterSearch
          key={selected.catalogueId + selected.revisionId}
          entry={
            discovery && {
              ...discovery,
              publicationCursor,
              visit: resume,
              source: {
                kind: 'hosted',
                catalogueId: selected.catalogueId,
                revisionId: selected.revisionId,
                sourceRevisionId: selected.sourceRevisionId,
              },
            }
          }
        >
          <HostedBranch
            source={source}
            subjectId={subjectId}
            locale={locale}
            workReturn={workReturn}
            otherThan={otherThan}
            catalogue={selected}
            catalogueCursor={publicationCursor}
            parentId={null}
            depth={1}
          />
        </ChapterSearch>
      ) : chosen ? (
        <ContentsStatus state="unavailable" locale={locale} />
      ) : null}
    </section>
  );
}

function NativeContents({ subjectId, locale, workReturn, discovery, otherThan }: Omit<Scope, 'source'>) {
  const browserSession = useSession();
  const anonymous = useContext(AnonymousSessionContext);
  const client = useContext(QueryClientContext);
  const session = readerSessionSource(client);
  const credentialRevision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = session.read();
  const viewer = !anonymous && observed?.state === 'signed-in' ? (observed.subject ?? null) : null;
  const source = useMemo<HostedSubjectContentsSource>(
    () => ({
      discover: (subjectId, cursor, signal) =>
        readHostedSubjectCatalogues({ data: { subjectId, locale, viewer, cursor }, signal }),
      children: (_subjectId, item, parentId, cursor, signal) => {
        if (!item.sourceRevisionId) return Promise.resolve({ state: 'unavailable' });
        const catalogue = {
          catalogueId: item.catalogueId,
          revisionId: item.revisionId,
          sourceRevisionId: item.sourceRevisionId,
        };
        return readHostedSubjectChildren({ data: { locale, viewer, catalogue, parentId, cursor }, signal });
      },
    }),
    [locale, viewer],
  );
  const [visit, setVisit] = useState({ active: true, generation: 0 });
  useEffect(() => {
    const hide = () => setVisit(({ generation }) => ({ active: false, generation: generation + 1 }));
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) setVisit(({ generation }) => ({ active: true, generation }));
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, []);
  if (!visit.active) return null;
  if (!anonymous && (browserSession.state === 'unavailable' || observed?.state === 'unavailable'))
    return <ContentsStatus state="unavailable" locale={locale} />;
  if (
    !anonymous &&
    (browserSession.state === 'unknown' || (observed?.state !== 'signed-in' && observed?.state !== 'signed-out'))
  )
    return <ContentsStatus state="loading" locale={locale} />;
  return (
    <ContentsSession
      key={`${subjectId}:${locale}:${credentialRevision}:${visit.generation}:${anonymous}`}
      source={source}
      subjectId={subjectId}
      locale={locale}
      workReturn={workReturn}
      otherThan={otherThan}
      discovery={discovery}
    />
  );
}

/** Only expanded parts mount a child list. Closing one cancels its outstanding reads. */
export function HostedSubjectContents({
  subjectId,
  locale,
  source,
  workReturn,
  discovery,
  otherThan,
}: {
  subjectId: string;
  locale: string;
  source?: HostedSubjectContentsSource;
  workReturn?: string | undefined;
  otherThan?: { catalogueId: string; title: string } | undefined;
  discovery?: Pick<ChapterSearchEntry, 'book' | 'viewer' | 'generation' | 'visit'> | undefined;
}) {
  const scope = {
    otherThan,
    discovery,
    subjectId,
    locale: locale as Locale,
    workReturn: bookWorkReturn(workReturn, locale as Locale),
  };
  return source ? (
    <ContentsSession key={`${subjectId}:${locale}`} {...scope} source={source} />
  ) : (
    <NativeContents {...scope} />
  );
}
