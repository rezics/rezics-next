import { Input } from '@rezics/ui/shadcn/input';
import { TrackCheck } from './track-check';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { loadMusicRelease } from './actions';
import { musicReleaseReturnHref } from './navigation';
import { currentPressing } from './pressing';
import { align, appendListing, settled, startListing, trackMatches, type Entry, type Pressing } from './track-order';

type Visit = { album: string; locale: string; realm: string | undefined; threshold: number; returnTo: string };

const searchPages = 5;

function useListing(edition: Pressing, { album, locale, threshold }: Visit, query: string) {
  const [list, setList] = useState(startListing);
  const [request, setRequest] = useState<{ remaining: number; term: string } | 'failed' | 'ready'>({
    remaining: 1,
    term: '',
  });
  const state = typeof request === 'string' ? request : 'reading';
  const [checked, check] = useState<Entry>();
  const origin = useRef<HTMLButtonElement>(null);
  const search = typeof request !== 'string' && request.term;
  const cancelled = !!search && search !== query;

  useEffect(() => {
    if (typeof request === 'string') return;
    if (cancelled) {
      setRequest('ready');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const data = list.next ? { ...edition.address, cursor: list.next } : edition.address;
    void loadMusicRelease({ data, signal }).then(
      (page) => {
        if (signal.aborted) return;
        if (!page.ok && page.reason === 'unavailable') {
          setRequest('failed');
          return;
        }
        const next =
          page.ok && currentPressing(page, data, edition.membership, album, threshold)
            ? appendListing(list, page, threshold, locale)
            : undefined;
        if (!next) {
          edition.retire();
          return;
        }
        setList(next);
        const more =
          request.remaining > 1 &&
          next.next &&
          !next.limited &&
          !next.entries.slice(list.entries.length).some((entry) => trackMatches(entry, request.term, locale));
        setRequest(more ? { ...request, remaining: request.remaining - 1 } : 'ready');
      },
      () => {
        if (!signal.aborted) setRequest('failed');
      },
    );
    return () => controller.abort();
  }, [album, edition, list, locale, request, threshold, cancelled]);
  const find = query && state === 'ready';
  return {
    edition,
    list,
    state,
    checked,
    check,
    origin,
    find,
    read: () => setRequest({ remaining: find ? searchPages : 1, term: find ? query : '' }),
  };
}

type Side = ReturnType<typeof useListing>;

function destination({ locale, realm, returnTo }: Visit, edition: Pressing, entry?: Entry) {
  const address = entry?.address ?? edition.address;
  const href = musicReleaseReturnHref({
    address,
    locale,
    ...(realm ? { realm } : {}),
    label: edition.label,
    revision: address.expectedRevision!,
    digest: address.expectedDigest!,
    ...(entry ? { focus: { holder: address.id, statementId: entry.statement } } : {}),
  });
  return withSubjectVisitReturn(href, returnTo, locale);
}

function SideHeading({ side, letter, visit }: { side: Side; letter: string; visit: Visit }) {
  const { edition, list, state, read } = side;
  const o = { locale: visit.locale as never };
  const heading = useRef<HTMLAnchorElement>(null);
  const focus = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (focus.current && state !== 'reading') {
      focus.current = false;
      if (document.activeElement === document.body) (button.current ?? heading.current)?.focus();
    }
  }, [state]);
  return (
    <div className="min-w-0">
      <a
        ref={heading}
        href={destination(
          visit,
          list.limited && list.next ? { ...edition, address: { ...edition.address, cursor: list.next } } : edition,
        )}
        className="ui-touch-target inline-flex items-center font-semibold text-destination hover:underline"
      >
        <bdi>
          {letter} · {edition.name}
        </bdi>
      </a>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
        <span role="status">{m.music_trackorder_loaded({ count: list.entries.length }, o)}</span>
        {state === 'failed' && <span role="alert">{m.music_release_unavailable({}, o)}</span>}
        {list.limited ? (
          <span>{m.music_trackorder_limit({}, o)}</span>
        ) : (
          (state !== 'ready' || list.next) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm text-foreground"
              ref={button}
              disabled={state === 'reading'}
              aria-description={edition.name}
              onClick={(event) => {
                focus.current = event.detail === 0;
                read();
              }}
            >
              {state === 'reading'
                ? m.subject_relation_loading({}, o)
                : state === 'failed'
                  ? m.catalogue_create_retry({}, o)
                  : side.find
                    ? m.music_disctrack_next({ count: searchPages }, o)
                    : m.music_trackorder_more({}, o)}
            </Button>
          )
        )}
      </div>
      {list.pendingIndex && <p role="status">{m.work_parts_pending({}, o)}</p>}
      {list.incomplete && <p role="status">{m.music_trackorder_gap({}, o)}</p>}
    </div>
  );
}

function Tracks({ entries, side, letter, visit }: { entries: Entry[]; side: Side; letter: string; visit: Visit }) {
  const { edition, checked, check, origin } = side;
  const o = { locale: visit.locale as never };
  return (
    <ul aria-label={edition.name} className="min-w-0">
      {entries.map((entry) => (
        <li key={entry.statement} className="flex items-center gap-x-1">
          <a
            href={destination(visit, edition, entry)}
            aria-description={edition.name}
            className="ui-touch-target flex min-w-0 flex-1 items-center gap-2 py-1 text-destination hover:underline"
          >
            <span className="text-muted-foreground" aria-hidden>
              {letter}
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
              <bdi className="font-medium">{entry.title}</bdi>
              <bdi className="text-muted-foreground tabular-nums">{entry.identity}</bdi>
            </span>
          </a>
          <Button
            type="button"
            variant={checked === entry ? 'secondary' : 'ghost'}
            size="sm"
            className="ui-control-sm scroll-mt-32 px-2"
            ref={checked === entry ? origin : undefined}
            aria-pressed={checked === entry}
            aria-label={[m.music_disctrack_check({}, o), letter, edition.name, entry.title, entry.identity].join(' · ')}
            onClick={() => check(checked === entry ? undefined : entry)}
          >
            {m.music_disctrack_check({}, o)}
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function TrackComparison(props: Visit & { first: Pressing; second: Pressing; onClose: () => void }) {
  const { locale, first, second, onClose } = props;
  const o = { locale: locale as never };
  const [query, setQuery] = useState('');
  const term = query.trim();
  const a = useListing(first, props, term);
  const b = useListing(second, props, term);
  const search = useRef<HTMLInputElement>(null);
  const [jump, setJump] = useState<{ edition: Pressing; remove: boolean }>();
  useLayoutEffect(() => {
    if (!jump) return;
    const side = jump.edition === first ? a : b;
    const button = side.origin.current;
    if (jump.remove) side.check(undefined);
    setJump(undefined);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'center' });
  }, [jump, a, b, first]);
  const [differences, setDifferences] = useState(false);
  const [native, setNative] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  const groups = align(a.list.entries, b.list.entries);
  const complete = settled(a.list) && settled(b.list);
  const empty = complete && (!a.list.entries.length || !b.list.entries.length);
  const matches = (entry: Entry) => !term || trackMatches(entry, term, locale);
  const visible = groups.filter(
    (group) => (!differences || group.changed) && (!term || group.left.some(matches) || group.right.some(matches)),
  );
  const selection = (side: Side) => {
    const { checked: entry, edition, list } = side;
    if (!entry) return null;
    return (
      <TrackCheck
        key={entry.statement}
        edition={edition}
        entry={entry}
        locale={locale}
        letter={side === a ? 'A' : 'B'}
        href={destination(props, edition, entry)}
        pageNumber={list.cursors.indexOf(entry.address.cursor ?? '') + 1}
        back={(remove) => {
          if (!side.origin.current) {
            setQuery('');
            setDifferences(false);
          }
          setJump({ edition, remove });
        }}
      />
    );
  };
  const tracks = (side: Side, entries = side.list.entries) => (
    <Tracks
      entries={native && term ? entries.filter(matches) : entries}
      side={side}
      letter={side === a ? 'A' : 'B'}
      visit={props}
    />
  );
  return (
    <section
      className="min-w-0 space-y-3 pt-4 text-sm wrap-anywhere"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          if (query && event.target === search.current) setQuery('');
          else onClose();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 className="scroll-mt-32 text-lg font-semibold" tabIndex={-1} ref={heading}>
          {m.music_trackorder_start({}, o)}
        </h3>
        <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={onClose}>
          {m.music_pressing_close({}, o)}
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-6">
        <SideHeading side={a} letter="A" visit={props} />
        <SideHeading side={b} letter="B" visit={props} />
      </div>
      <p role="status" className="font-medium">
        {empty
          ? m.music_trackorder_empty({}, o)
          : complete
            ? m.music_trackorder_summary({ count: groups.filter((group) => group.shared).length }, o)
            : m.music_trackorder_partial({}, o)}
      </p>
      {(!!groups.length || !!a.list.next || !!b.list.next || !!query) && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              className="ui-control flex-[1_1_16rem]"
              maxLength={128}
              value={query}
              ref={search}
              aria-label={m.music_disctrack_find({}, o)}
              placeholder={m.music_disctrack_find({}, o)}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Button
              type="button"
              size="sm"
              className="ui-control-sm"
              variant={differences ? 'default' : 'outline'}
              aria-pressed={differences}
              onClick={() => {
                setNative(false);
                setDifferences(!differences);
              }}
            >
              {m.board_compare_differences({}, o)}
            </Button>
            <Button
              type="button"
              size="sm"
              className="ui-control-sm"
              variant={native ? 'default' : 'outline'}
              aria-pressed={native}
              onClick={() => {
                setDifferences(false);
                setNative(!native);
              }}
            >
              {m.music_trackorder_native({}, o)}
            </Button>
          </div>
          {term && (
            <p role="status" className="text-muted-foreground">
              {m.music_disctrack_hits(
                { a: a.list.entries.filter(matches).length, b: b.list.entries.filter(matches).length },
                o,
              )}
            </p>
          )}
          {(a.checked || b.checked) && (
            <>
              {a.checked && b.checked && (
                <p role="status" className="font-medium">
                  {!a.checked.recording || !b.checked.recording
                    ? m.music_trackorder_unresolved({}, o)
                    : a.checked.recording === b.checked.recording
                      ? m.music_trackorder_same({}, o)
                      : m.music_disctrack_different({}, o)}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-6">
                <div className="min-w-0">{selection(a)}</div>
                <div className="min-w-0">{selection(b)}</div>
              </div>
            </>
          )}
          <p className="text-muted-foreground">{m.music_disctrack_hint({}, o)}</p>
          {native ? (
            <div className="grid gap-2 sm:grid-cols-2 sm:gap-6">
              {tracks(a)}
              {tracks(b)}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {visible.map((group) => {
                const item = group.left[0] ?? group.right[0]!;
                const side = group.left.length ? 'A' : 'B';
                const status = group.shared
                  ? m.music_trackorder_same({}, o)
                  : group.left.length && group.right.length
                    ? undefined
                    : !item.recording
                      ? m.music_trackorder_unresolved({}, o)
                      : complete && !empty
                        ? m.music_trackorder_only({ side }, o)
                        : m.music_trackorder_seen({ side }, o);
                return (
                  <li key={item.recording ?? item.statement} className={group.changed && !empty ? 'py-2' : 'py-1'}>
                    <p className={group.changed && !empty ? 'text-muted-foreground' : 'sr-only'}>
                      {[
                        status,
                        group.moved && m.music_trackorder_moved({}, o),
                        group.renamed && m.music_trackorder_renamed({}, o),
                        group.repeated && m.music_trackorder_repeat({}, o),
                        group.collision && m.music_trackorder_collision({}, o),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <div className="grid sm:grid-cols-2 sm:gap-6">
                      {tracks(a, group.left)}
                      {tracks(b, group.right)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!visible.length && differences && <p role="status">{m.music_trackorder_none({}, o)}</p>}
        </>
      )}
    </section>
  );
}
