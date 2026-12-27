import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { loadMusicRelease } from './actions';
import { musicReleaseReturnHref } from './navigation';
import { currentPressing } from './pressing';
import { align, appendListing, settled, startListing, type Entry, type Pressing } from './track-order';

type Visit = { album: string; locale: string; realm: string | undefined; threshold: number; returnTo: string };

function useListing(edition: Pressing, { album, locale, threshold }: Visit) {
  const [list, setList] = useState(startListing);
  const [state, setState] = useState<'reading' | 'failed' | 'ready'>('reading');
  useEffect(() => {
    if (state !== 'reading') return;
    const controller = new AbortController();
    const { signal } = controller;
    const data = list.next ? { ...edition.address, cursor: list.next } : edition.address;
    void loadMusicRelease({ data, signal }).then(
      (page) => {
        if (signal.aborted) return;
        if (!page.ok && page.reason === 'unavailable') {
          setState('failed');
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
        setState('ready');
      },
      () => {
        if (!signal.aborted) setState('failed');
      },
    );
    return () => controller.abort();
  }, [album, edition, list, locale, state, threshold]);
  return { edition, list, state, read: () => setState('reading') };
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

function Tracks({
  entries,
  edition,
  letter,
  visit,
}: {
  entries: Entry[];
  edition: Pressing;
  letter: string;
  visit: Visit;
}) {
  return (
    <ul aria-label={edition.name} className="min-w-0">
      {entries.map((entry) => (
        <li key={entry.statement}>
          <a
            href={destination(visit, edition, entry)}
            aria-description={edition.name}
            className="ui-touch-target flex items-center gap-2 py-1 text-destination hover:underline"
          >
            <span className="text-muted-foreground" aria-hidden>
              {letter}
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
              <bdi className="font-medium">{entry.title}</bdi>
              <bdi className="text-muted-foreground tabular-nums">{entry.identity}</bdi>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function TrackComparison(props: Visit & { first: Pressing; second: Pressing; onClose: () => void }) {
  const { locale, first, second, onClose } = props;
  const o = { locale: locale as never };
  const a = useListing(first, props);
  const b = useListing(second, props);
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
  const visible = differences ? groups.filter((group) => group.changed) : groups;
  const tracks = (side: Side, entries = side.list.entries) => (
    <Tracks entries={entries} edition={side.edition} letter={side === a ? 'A' : 'B'} visit={props} />
  );
  return (
    <section
      className="min-w-0 space-y-3 pt-4 text-sm wrap-anywhere"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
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
      {!!groups.length && (
        <>
          <p className="text-muted-foreground">{m.music_pressing_slots({}, o)}</p>
          <div className="flex flex-wrap gap-2">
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
          {!visible.length && <p role="status">{m.music_trackorder_none({}, o)}</p>}
        </>
      )}
    </section>
  );
}
