import { useQueryClient } from '@tanstack/react-query';
import { useHydrated, useLocation, useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown, ArrowUp, ChevronRight, ExternalLink } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { CopyLink } from '../../media/copy-link';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { readNamedNotebook } from '../../settings/ports/profile-editor';
import { accountHref } from '../../subject/subject-href';
import { PageHeading } from '../../shell/page-heading';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import { sameKnowledgeRequest } from '../public-read';
import { sharedSourceLimit } from '../public-reference';
import { selectionFallbackFocus, usePublicSelectionDeparture } from '../public-selection';
import { publicPasteOrigin } from '../reference-paste';
import { publicSource, sourceHref } from '../research/evidence';
import { SourceLookup } from '../research/lookup';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import {
  readingHash,
  readingPosition,
  seriesEntries,
  seriesHref,
  shelfHref,
  shelfName,
  reviewedSeries,
  type ReadingPosition,
  type SeriesSearch,
} from './address';
import { PublicationLine, SeriesReading } from './reading';
import { address, readNote, selection, type Entry, type Note } from './publications';
import type { Lookup } from './find';
import { FindForm, Matches } from './results';
import { Replacement } from './replacement';
import { currentCopy } from './current-copy';

export function SeriesWorkspace({ search }: { search: SeriesSearch }) {
  const source = readerSessionSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.publicReadSnapshot, source.serverSnapshot);
  const [departed, setDeparted] = useState(false);
  useLayoutEffect(() => {
    const hide = () => flushSync(() => setDeparted(true));
    const restore = () => setDeparted(false);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  if (departed) return null;
  return (
    <AuthoringDepartureBoundary
      key={getLocale() + generation}
      sessionBound={false}
      fallbackFocus={selectionFallbackFocus}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search.start, search.notes, search.shelf])}
      navigationMessages={{
        title: m.knowledge_series_leave(),
        unsaved: m.knowledge_series_lose(),
        pending: m.knowledge_series_lose(),
      }}
    >
      {search.shelf ? <ProfileSeries shelf={search.shelf} /> : <SeriesVisit search={search} />}
    </AuthoringDepartureBoundary>
  );
}

type Mode = 'read' | 'edit' | 'review';

type Recommendation = { handle: string; label: string; latest: string | undefined; edition: string };
type PublishedOrder = { handle: string; account: string; order: string };

function ProfileSeries({ shelf }: { shelf: string }) {
  const locale = getLocale();
  const name = shelfName(shelf)!;
  const [attempt, retry] = useState(0);
  const [opened, setOpened] = useState<PublishedOrder | null>();
  const [live, setLive] = useState<PublishedOrder | null>();
  useEffect(() => {
    let controller: AbortController | undefined;
    async function check() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      setLive(undefined);
      const result = await readNamedNotebook({ data: shelf, signal }).catch(() => null);
      if (signal.aborted) return;
      setOpened((previous) => previous ?? result);
      setLive(result);
    }
    const visibility = () => {
      if (document.visibilityState === 'visible') void check();
    };
    void check();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      controller?.abort();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [shelf, attempt]);

  // A changed recommendation can move the latest link, never the open reading.
  const order = opened && reviewedSeries(opened.order);
  const edition = order && seriesHref(locale, order.requests);
  if (opened && edition) {
    const current = live && live.account === opened.account ? live : undefined;
    const handle = current?.handle ?? opened.handle;
    const latest = current ? shelfHref(locale, '@' + handle + '/' + name.label) : undefined;
    const notes = new URLSearchParams(edition.split('?')[1]).get('notes')!;
    return <SeriesVisit search={{ notes }} recommendation={{ handle, label: name.label, edition, latest }} />;
  }
  return (
    <section className="mx-auto w-full min-w-0 max-w-3xl space-y-4 [overflow-wrap:anywhere]">
      <PageHeading>{m.knowledge_series_title()}</PageHeading>
      <p role="status">{opened === undefined ? m.knowledge_reference_loading() : currentCopy[locale].missing}</p>
      {opened !== undefined && (
        <div className="flex flex-wrap items-center gap-4">
          <Button
            type="button"
            className={knowledgeControl}
            variant="outline"
            onClick={() => {
              setOpened(undefined);
              retry((n) => n + 1);
            }}
          >
            {m.changes_retry()}
          </Button>
          <a className={knowledgeActionLink} href={accountHref(locale, name.handle)}>
            @{name.handle}
          </a>
        </div>
      )}
    </section>
  );
}

function SeriesVisit({ search, recommendation }: { search: SeriesSearch; recommendation?: Recommendation }) {
  const locale = getLocale();
  const [initial] = useState(() => seriesEntries(search, locale));
  const [notes, setNotes] = useState<Note[]>(initial ?? []);
  const keepOrder = usePublicSelectionDeparture(notes, initial);
  const [busy, setBusy] = useState(!!initial?.length);
  const [mode, setMode] = useState<Mode>(initial && search.notes ? 'read' : 'edit');
  const [notice, setNotice] = useState(initial ? '' : m.research_broken());
  const [removed, setRemoved] = useState<{ entry: Entry; index: number } | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const sequence = useRef(0);
  const panel = useRef<HTMLElement>(null);
  const focus = useRef<number | 'heading' | null>(null);
  const moved = useRef<1 | -1 | null>(null);
  const editing = mode === 'edit';
  const router = useRouter();
  const hash = useLocation({ select: (location) => location.hash });
  const [checking, setChecking] = useState<number | null>(null);
  const [preview, setPreview] = useState<ReadingPosition | null>(null);
  const mounted = useHydrated();
  const selected = mode === 'read' ? readingPosition(hash, notes, !!recommendation) : preview;
  const reading = mounted ? (selected?.index ?? null) : null;
  const returning = useRef<number | null>(null);
  // Adjacent navigation can revisit a passage within this reading. Contents starts a fresh visit.
  const stops = useRef(new Map<number, string>());

  function navigate(index: number | null, block?: string) {
    if (mode === 'read' && index !== null && reading !== null && index !== reading) {
      if (selected?.block) stops.current.set(reading, selected.block);
      else stops.current.delete(reading);
      block = stops.current.get(index);
    }
    // A review belongs to the working order. Its address may still describe the original selection.
    if (mode === 'review') setPreview(index === null ? null : { index, ...(block ? { block } : {}) });
    else
      void router.navigate({
        search: true,
        hash: index === null ? '' : readingHash(index, notes[index]!.request, block, !!recommendation),
        resetScroll: false,
        hashScrollIntoView: false,
      });
  }

  const noMatches = lookup && notes.every((row) => row.matches?.count === 0);
  const complete = notes.length >= 2 && notes.every((note) => note.summary);
  const share =
    mode === 'review' && complete
      ? seriesHref(
          locale,
          notes.map((note) => note.request),
        )
      : null;
  const publications = notes.flatMap((row) => (row.summary ? [row.request.citation!.publicationId!] : []));
  const peers = notes.flatMap((row) => (row.summary ? [row.request.revisionId!] : []));

  useLayoutEffect(() => {
    if (busy || focus.current === null) return;
    const selector = focus.current === 'heading' ? 'h1' : '[data-position="' + focus.current + '"]';
    const selectedBlock = lookup?.selected?.index === focus.current ? lookup.selected.block : null;
    focus.current = null;
    const target = panel.current?.querySelector<HTMLElement>(selector);
    const arrow =
      moved.current && target?.querySelector<HTMLButtonElement>('[data-move="' + moved.current + '"]:enabled');
    const control = moved.current ? arrow || target?.querySelector<HTMLButtonElement>('[data-move]:enabled') : null;
    moved.current = null;
    const match = selectedBlock
      ? target?.querySelector<HTMLButtonElement>(`[data-match="${CSS.escape(selectedBlock)}"]`)
      : null;
    const destination =
      match ?? control ?? target?.querySelector<HTMLButtonElement>('h2 button, [data-check-publication]') ?? target;
    destination?.focus({ preventScroll: true });
    (match ?? target)?.scrollIntoView({ block: 'center' });
  });

  // A writer may have withdrawn a note in the editor tab while this page was in the background.
  const onVisibility = useEffectEvent(() => {
    if (document.visibilityState === 'visible' && checking === null && notes.length) void refresh(notes, mode);
  });

  useLayoutEffect(() => {
    if (!mounted) return;
    if (reading !== null) {
      returning.current = reading;
      // Returning must never show an earlier excerpt or an unchecked sharing link.
      setBusy(true);
      setNotes((rows) => rows.map(address));
      return;
    }
    stops.current.clear();
    const position = returning.current;
    returning.current = null;
    document.addEventListener('visibilitychange', onVisibility);
    const id = ++sequence.current;
    if (notes.length)
      queueMicrotask(() => {
        if (sequence.current === id) void refresh(notes, mode, position ?? undefined);
      });
    return () => {
      sequence.current++;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [mounted, reading]);

  async function refresh(rows: Note[], next: Mode, position?: number | 'heading', find = lookup, only?: number) {
    const id = ++sequence.current;
    const pending: Note[] = rows.map((row, index) => (only === undefined || only === index ? address(row) : row));
    setBusy(true);
    setNotice('');
    setNotes(pending);
    // Keep one full document in flight. The ordered list retains only short public summaries.
    const fresh: Note[] = [];
    for (const [index, entry] of pending.entries()) {
      if (only !== undefined && only !== index) {
        fresh.push(entry);
        continue;
      }
      const result = await readNote(entry, find?.phrase, find?.pages[index]);
      if (sequence.current !== id) return;
      fresh.push(result);
    }
    const failed = fresh.findIndex((row) => row.failure);
    if (find?.selected && position !== undefined) {
      const { index, block } = find.selected;
      const row = fresh[index];
      if (row?.matches && !row.matches.hits.some((hit) => hit.block === block)) setNotice(m.knowledge_body_refreshed());
      position = index;
    }
    setNotes(fresh);
    setBusy(false);
    setMode(next === 'review' && failed !== -1 ? 'edit' : next);
    if (position !== undefined) focus.current = failed !== -1 && next === 'review' ? failed : position;
  }

  function searchNotes(phrase: string) {
    const find = phrase ? { phrase, pages: [] } : null;
    setLookup(find);
    if (find) void refresh(notes, mode, undefined, find);
    else {
      setNotice('');
      setNotes(notes.map(({ matches, ...note }) => note));
    }
  }

  function add(link: string, reject: (message: string) => void = setNotice) {
    if (busy || notes.length >= sharedSourceLimit) return false;
    const request = publicSource(link, publicPasteOrigin(link), locale);
    if (!request || notes.some((row) => row.request.documentId === request.documentId)) {
      reject(request ? m.knowledge_series_duplicate() : m.research_invalid());
      return false;
    }
    setRemoved(null);
    void refresh([...notes, { request }], 'edit', notes.length);
    return true;
  }

  function change(index: number, offset: -1 | 0 | 1) {
    const rows = [...notes];
    const [item] = rows.splice(index, 1);
    if (!item || busy) return;
    if (offset === 0) {
      setRemoved({ index, entry: address(item) });
    } else {
      rows.splice(index + offset, 0, item);
      moved.current = offset;
      setRemoved(null);
    }
    setNotes(rows);
    setNotice('');
    focus.current = rows.length ? Math.min(index + offset, rows.length - 1) : 'heading';
  }

  function undo() {
    if (!removed || busy) return;
    const rows = [...notes];
    rows.splice(removed.index, 0, removed.entry);
    setRemoved(null);
    void refresh(rows, 'edit', removed.index);
  }

  function restore(index: number) {
    const rows = [...notes];
    rows[index] = rows[index]!.original!;
    setRemoved(null);
    void refresh(rows, 'edit', index);
  }

  if (checking !== null) {
    return (
      <Replacement
        entries={notes}
        index={checking}
        finish={(request) => {
          const rows = [...notes];
          if (request) {
            const current = rows[checking]!;
            const original = current.original ?? selection(current);
            rows[checking] = sameKnowledgeRequest(original.request, request) ? { request } : { request, original };
            setRemoved(null);
          }
          setChecking(null);
          void refresh(rows, 'edit', checking);
        }}
      />
    );
  }

  if (reading !== null) {
    return (
      <SeriesReading
        key={reading}
        request={notes[reading]!.request}
        index={reading}
        block={selected?.block}
        order={mode === 'read' ? initial : null}
        lookup={lookup}
        count={notes.length}
        navigate={navigate}
      />
    );
  }

  const named = mode === 'read' ? recommendation : undefined;
  return (
    <section ref={panel} className="mx-auto w-full min-w-0 max-w-3xl space-y-5 [overflow-wrap:anywhere]">
      <header className="space-y-2">
        {named && (
          <p className="text-sm text-muted-foreground">
            {m.knowledge_series_title()} ·{' '}
            <a className="underline underline-offset-4" href={accountHref(locale, named.handle)}>
              @{named.handle}
            </a>
          </p>
        )}
        <PageHeading tabIndex={-1}>
          {named ? (
            <bdi>{named.label}</bdi>
          ) : mode === 'review' ? (
            m.knowledge_series_review()
          ) : (
            m.knowledge_series_title()
          )}
        </PageHeading>
        {named && complete && !busy && !lookup ? (
          <>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {named.latest ? currentCopy[locale].guide : currentCopy[locale].missing}
            </p>
            <div className="flex flex-wrap items-start gap-2">
              {named.latest && <CopyLink key={named.latest} href={named.latest} label={currentCopy[locale].latest} />}
              <CopyLink key={named.edition} href={named.edition} label={currentCopy[locale].edition} />
            </div>
          </>
        ) : (
          !lookup && (
            <p className="max-w-prose leading-relaxed text-muted-foreground">
              {editing ? m.knowledge_series_intro() : m.knowledge_series_reader()}
            </p>
          )
        )}
      </header>
      {mounted && mode === 'read' && hash && !selected && <p role="status">{m.knowledge_series_position_changed()}</p>}
      {mode === 'read' && <FindForm phrase={lookup?.phrase ?? ''} busy={busy} apply={searchNotes} />}
      {lookup && !busy && (
        <p role="status" className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <bdi>{m.search_context_query({ query: lookup.phrase })}</bdi>
          <span className="text-muted-foreground">
            {noMatches
              ? m.knowledge_backlinks_none()
              : notes.some((row) => row.failure)
                ? m.knowledge_body_checked({ count: notes.filter((row) => row.matches).length })
                : m.reader_find_count({ count: notes.reduce((total, row) => total + (row.matches?.count ?? 0), 0) })}
          </span>
        </p>
      )}
      {notice && <p role="alert">{notice}</p>}
      {busy && <p role="status">{m.knowledge_publication_preview_loading()}</p>}
      <ol className="divide-y divide-border border-y border-border empty:hidden" aria-busy={busy}>
        {notes.map(({ request, summary, failure, original, matches }, index) => (
          <li
            key={request.documentId}
            tabIndex={-1}
            data-position={index}
            className={
              'relative flex min-w-0 items-start gap-3 py-4 focus-visible:outline-2 focus-visible:outline-ring' +
              (summary && !editing && !lookup ? ' hover:bg-muted/50' : '')
            }
          >
            <span className="w-4 shrink-0 whitespace-nowrap pt-0.5 font-medium tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            <div className="flex min-w-0 grow flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 grow">
                {original && <p className="text-sm font-medium">{m.knowledge_series_changed()}</p>}
                {summary ? (
                  <div
                    className={
                      matches?.count === 0
                        ? 'flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-muted-foreground'
                        : 'min-w-0 space-y-1'
                    }
                  >
                    <h2 className={matches?.count === 0 ? 'text-sm font-medium' : 'text-lg font-semibold leading-snug'}>
                      {lookup ? (
                        <bdi>{summary.title}</bdi>
                      ) : editing ? (
                        <a
                          className={knowledgeActionLink + ' gap-1'}
                          href={sourceHref(request)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <bdi>{summary.title}</bdi>
                          <ExternalLink className="size-4 shrink-0" aria-hidden />
                        </a>
                      ) : (
                        <button
                          type="button"
                          className="cursor-pointer text-start after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
                          onClick={() => navigate(index)}
                        >
                          <span className="sr-only">{index + 1}. </span>
                          <bdi>{summary.title}</bdi>
                        </button>
                      )}
                    </h2>
                    <PublicationLine
                      publishedAt={summary.publishedAt}
                      request={request}
                      peers={peers}
                      {...(original ? { publications } : {})}
                    />
                    {noMatches ? null : matches && lookup ? (
                      <Matches
                        result={matches}
                        selected={lookup.selected?.index === index ? lookup.selected.block : undefined}
                        phrase={lookup.phrase}
                        busy={busy}
                        select={(block) => {
                          setLookup({ ...lookup, selected: { index, block } });
                          navigate(index, block);
                        }}
                        turn={(page) => {
                          const pages = [...lookup.pages];
                          pages[index] = page;
                          const find = { phrase: lookup.phrase, pages };
                          setLookup(find);
                          void refresh(notes, mode, index, find, index);
                        }}
                      />
                    ) : (
                      summary.excerpt && (
                        <p className="text-sm leading-relaxed">
                          <bdi>{summary.excerpt}</bdi>
                        </p>
                      )
                    )}
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed">
                    {failure === 'missing'
                      ? m.knowledge_series_missing()
                      : failure
                        ? m.knowledge_unavailable()
                        : m.knowledge_reference_loading()}
                  </p>
                )}
              </div>
              {editing && (
                <div className="flex shrink-0 flex-wrap items-center gap-1 sm:max-w-[45%] sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    disabled={busy}
                    data-check-publication
                    onClick={() => {
                      setNotes(notes.map(address));
                      setChecking(index);
                    }}
                  >
                    {m.knowledge_series_check()}
                    <span className="sr-only"> {index + 1}</span>
                  </Button>
                  {notes.length > 1 &&
                    ([-1, 1] as const).map((offset) => (
                      <Button
                        key={offset}
                        data-move={offset}
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-11"
                        disabled={busy || !notes[index + offset]}
                        onClick={() => change(index, offset)}
                        aria-label={
                          (offset < 0 ? m.editor_preferences_move_up() : m.editor_preferences_move_down()) +
                          ' · ' +
                          (index + 1)
                        }
                      >
                        {offset < 0 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                      </Button>
                    ))}
                  <Button
                    type="button"
                    className={knowledgeControl}
                    variant="ghost"
                    disabled={busy}
                    onClick={() => change(index, 0)}
                  >
                    {m.condition_remove()}
                    <span className="sr-only"> {index + 1}</span>
                  </Button>
                  {original &&
                    !notes.some(
                      (other, i) => i !== index && other.request.documentId === original.request.documentId,
                    ) && (
                      <Button
                        type="button"
                        variant="ghost"
                        className={knowledgeControl}
                        disabled={busy}
                        onClick={() => restore(index)}
                      >
                        {m.knowledge_series_undo()}
                        <span className="sr-only"> {index + 1}</span>
                      </Button>
                    )}
                </div>
              )}
            </div>
            {!editing && !lookup && summary && (
              <ChevronRight aria-hidden className="me-2 size-5 shrink-0 self-center text-muted-foreground" />
            )}
          </li>
        ))}
      </ol>
      {editing && removed && (
        <Button type="button" className={knowledgeControl} variant="outline" disabled={busy} onClick={undo}>
          {m.research_undo()}
        </Button>
      )}
      {!busy && notes.some((note) => note.failure) && (
        <Button
          type="button"
          className={knowledgeControl}
          variant="outline"
          onClick={() => void refresh(notes, mode, 'heading')}
        >
          {m.content_edition_retry()}
        </Button>
      )}
      {editing && notes.length < sharedSourceLimit && <SourceLookup onAdd={add} busy={busy} />}
      {editing ? (
        <Button
          type="button"
          className={knowledgeControl}
          disabled={busy || !complete}
          onClick={() => void refresh(notes, 'review', 'heading')}
        >
          {m.knowledge_series_recheck()}
        </Button>
      ) : (
        <div className="space-y-3">
          {share && (
            <p className="max-w-prose text-sm leading-relaxed">
              {notes.some((note) => note.original) ? m.knowledge_series_replaced_share() : m.knowledge_series_share()}
            </p>
          )}
          <div className="flex flex-wrap items-start gap-3">
            {share && <CopyLink key={share} href={share} onCopied={keepOrder} />}
            {share && (
              <a className={knowledgeActionLink} href={share} target="_blank" rel="noreferrer">
                {m.knowledge_series_open()}
              </a>
            )}
            <Button
              type="button"
              className={knowledgeControl}
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (lookup) searchNotes('');
                setMode('edit');
                focus.current = 'heading';
              }}
            >
              {mode === 'read' ? m.knowledge_series_copy() : m.knowledge_series_edit()}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
