import { emptyPartNext, readPartWindows } from '../part-windows';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../../search/visited-pages';
import { IdentifierDetail, ResourceIdentifier } from '../../../resource-identifier';
import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import { countFromLinks } from '../../count';
import { MusicList, MusicQualifierLabel } from '../music-overview';
import { ResourceDetails } from '../../../resource-details';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { OverviewContext } from '../../pages/overview-context';
import { musicReleaseRoute, musicReleaseLinkHref } from '../music-release-reader/navigation';
import { musicReleaseOccurrenceKey } from '../music-release-reader/model';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { cn } from '@rezics/ui/utils';
import { TrackPlayback } from '../music-playback';
import { MusicListingRow, musicListingIdentity } from '../music-listing-row';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { CandidateValue } from '../../pages/scalar-value';
import { pageText, type Snak } from '../../pages/shared';
import { contextHref } from '../../pages/context-navigation';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { albumUuid } from '../contract/album';
import type { AlbumTrackAddress, AlbumTrackRead, AlbumTrackTransport } from './model';

const action = 'ui-control justify-start text-start aria-disabled:opacity-50';
const link = cn(buttonVariants({ variant: 'link' }), action, 'underline');
type Ready = Extract<AlbumTrackRead, { ok: true }>;
type Failure = Extract<AlbumTrackRead, { ok: false }>;
type Props = {
  id: string;
  context: string;
  locale: string;
  realm?: string | undefined;
  transport: AlbumTrackTransport;
  source: object | string;
  reader: string | null;
  initial?: AlbumTrackRead;
};

/** Observe existing viewer/disclosure caches; a retired source never revives after an away/back transition. */
export function AlbumTrackReader(props: Props) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  const reading = useSubjectCommunityReading({
    source: props.source,
    reader: props.reader,
    descriptor: JSON.stringify([props.id, props.context, props.locale, props.realm]),
  });
  const currentSubjectHref = contextHref(subjectHref({ id: props.id, label: '' }, props.locale).href, props.realm);
  useLayoutEffect(() => {
    if (focused.current instanceof Element && !focused.current.isConnected && document.activeElement === document.body)
      heading.current?.focus();
  }, [reading.key, reading.available]);
  const o = { locale: props.locale as never };
  return (
    <OverviewSection
      data-slot="album-track-reader"
      className="has-[[data-empty=true]]:[&>[data-slot=subject-section-heading]]:sr-only"
      headingId={headingId}
      title={m.album_tracks_title({}, o)}
      headingClassName="scroll-mt-32"
      headingProps={{ ref: heading, tabIndex: -1 }}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {reading.available ? (
        <AlbumTrackWindow
          key={reading.key}
          {...props}
          current={reading.isCurrent}
          focusHeading={() => heading.current?.focus()}
        />
      ) : (
        <div role="status" className="space-y-2">
          <p>{m.album_tracks_unavailable({}, o)}</p>
          <a className={link} href={currentSubjectHref}>
            {m.album_tracks_subject_recovery({}, o)}
          </a>
        </div>
      )}
    </OverviewSection>
  );
}

/** Keep one accepted window, one exact pending address, and a bounded stack of addresses only. */
export function AlbumTrackWindow({
  id,
  context,
  locale,
  realm,
  transport,
  initial,
  current,
  focusHeading,
}: Omit<Props, 'source' | 'reader'> & { current: () => boolean; focusHeading: () => void }) {
  const o = { locale: locale as never };
  const [page, setPage] = useState<Ready | undefined>(initial?.ok ? initial : undefined);
  const [failure, setFailure] = useState<Failure | undefined>(initial && !initial.ok ? initial : undefined);
  const [busy, setBusy] = useState(!initial);
  const [streams, setStreams] = useState<Ready['streams']>(initial?.ok ? initial.streams : []);
  const [selectedStream, setSelectedStream] = useState<string | undefined>(
    initial?.ok ? initial.stream?.key : undefined,
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [trail, setTrail] = useState<PageTrail>(() => startTrail(undefined));
  const inspectionId = useId();
  const inspectionHeading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const base = { id, context };
  const currentHref = useContext(OverviewContext)?.currentHref;
  const route = musicReleaseRoute(currentHref ? new URL(currentHref, 'https://rezics.invalid').search : '', base);
  const initialAddress: AlbumTrackAddress = {
    ...base,
    ...(initial?.ok && initial.stream ? { stream: initial.stream.key } : {}),
  };
  const acceptedAddress = useRef<AlbumTrackAddress>(initialAddress);
  const hasAcceptedAddress = useRef(!!initial?.ok);
  const pending = useRef<AlbumTrackAddress>(initialAddress);
  const pendingIsPrevious = useRef(false);
  const pendingFirst = useRef(false);
  const active = useRef<AbortController | null>(null);
  const keyboardSelection = useRef(false);
  const inspectionHeadingId = `${inspectionId}-heading`;

  const committedAddress = (address: AlbumTrackAddress, result: Ready): AlbumTrackAddress => ({
    id: address.id,
    context: address.context,
    ...(result.stream ? { stream: result.stream.key } : address.stream ? { stream: address.stream } : {}),
    ...(address.cursor ? { cursor: address.cursor } : {}),
  });

  const read = async (
    address: AlbumTrackAddress,
    trigger?: HTMLButtonElement,
    keyboard = false,
    isPrevious = false,
    seed?: AlbumTrackRead,
  ) => {
    if (!mounted.current || !current() || inFlight.current) return;
    inFlight.current = true;
    const turn = ++sequence.current;
    const first = !address.cursor || (address === pending.current && pendingFirst.current);
    pendingFirst.current = first;
    pending.current = address;
    pendingIsPrevious.current = isPrevious;
    setBusy(true);
    setFailure(undefined);
    let result: AlbumTrackRead;
    try {
      active.current = new AbortController();
      const batch = await readPartWindows({
        start: address,
        seed,
        signal: active.current.signal,
        current: () => mounted.current && current() && turn === sequence.current,
        exact:
          isPrevious ||
          (route.address.expectedRevision !== undefined &&
            route.address.cursor === address.cursor &&
            address.expectedRevision === route.address.expectedRevision),
        prior: address.cursor && !isPrevious ? [...trail.prior, acceptedAddress.current.cursor] : [],
        read: transport,
        matches: (page, address) =>
          !page.ok ||
          (page.album.id === address.id &&
            (address.expectedRevision === undefined ||
              (address.expectedRevision === page.album.revision && address.expectedDigest === page.album.digest))),
        pin: (page) => (page.ok ? { expectedRevision: page.album.revision, expectedDigest: page.album.digest } : {}),
      });
      result = batch.value;
      pending.current = address = batch.address;
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (!mounted.current || !current() || sequence.current !== turn) return;
    inFlight.current = false;
    setBusy(false);
    if (result.ok) {
      const nextAddress = committedAddress(address, result);
      const previous = acceptedAddress.current;
      const sameStream = hasAcceptedAddress.current && previous.stream === nextAddress.stream;
      setTrail((trail) =>
        first && !isPrevious
          ? startTrail(undefined)
          : sameStream && nextAddress.cursor
            ? advanceTrail(trail, previous.cursor, nextAddress.cursor, isPrevious ? 'previous' : 'next')
            : startTrail(nextAddress.cursor),
      );
      acceptedAddress.current = nextAddress;
      hasAcceptedAddress.current = true;
      pending.current = nextAddress;
      pendingIsPrevious.current = false;
      setStreams(result.streams);
      setSelectedStream(result.stream?.key);
      const returned =
        address.expectedRevision !== undefined &&
        result.rows.find(
          (row) => row.summary && row.holder === route.focus?.holder && row.statementId === route.focus?.statementId,
        );
      keyboardSelection.current = !!returned;
      setSelectedKey(returned ? musicReleaseOccurrenceKey(returned) : null);
      setPage(result);
      if (
        keyboard &&
        trigger &&
        (trigger === document.activeElement || (!trigger.isConnected && document.activeElement === document.body))
      )
        focusHeading();
    } else {
      setFailure(result);
      if (result.reason !== 'unavailable') {
        keyboardSelection.current = false;
        setSelectedKey(null);
        setPage(undefined);
      }
    }
  };
  useEffect(() => {
    mounted.current = true;
    if (!initial) void read(route.address);
    else if (route.address.expectedRevision === undefined && emptyPartNext(initial))
      void read(initialAddress, undefined, false, false, initial);
    return () => {
      mounted.current = false;
      active.current?.abort();
      inFlight.current = false;
      sequence.current++;
    };
    // The parent remounts this window for every source, address, viewer or locale observation.
  }, []);
  // Keep focus on the initiating button while a page or relation is pending.
  const request =
    (address: AlbumTrackAddress, isPrevious = false) =>
    (event: MouseEvent<HTMLButtonElement>) => {
      if (!busy) void read(address, event.currentTarget, event.detail === 0, isPrevious);
    };
  const selected = page?.rows.find((row) => `${row.holder}:${row.statementId}` === selectedKey);
  const currentSubjectHref = contextHref(subjectHref({ id, label: page?.album.label.text ?? '' }, locale).href, realm);

  const closeInspection = (opener: HTMLButtonElement | null) => {
    setSelectedKey(null);
    if (current() && opener?.isConnected) opener.focus();
    else focusHeading();
  };

  useLayoutEffect(() => {
    if (selectedKey && keyboardSelection.current) {
      keyboardSelection.current = false;
      inspectionHeading.current?.focus();
    }
  }, [selectedKey]);

  const visitHref = (href: string, row: Ready['rows'][number]) =>
    page
      ? musicReleaseLinkHref(href, {
          address: acceptedAddress.current,
          locale,
          ...(realm ? { realm } : {}),
          label: page.album.label.text,
          revision: page.album.revision,
          digest: page.album.digest,
          focus: { holder: row.holder, statementId: row.statementId },
        })
      : href;
  const inspection = (() => {
    if (!page?.stream || !selected?.summary) return null;
    const summary = selected.summary;
    const type = page.types[summary.type];
    const targetHref = visitHref(
      subjectHref({ id: summary.id, label: summary.label?.value ?? '' }, locale).href,
      selected,
    );
    const holderLabel = selected.holder === id ? page.album.label.text : (summary?.label?.value ?? '');
    const holder = contextHref(subjectHref({ id: selected.holder, label: holderLabel }, locale).href, realm);
    const correction = contextHref(`${holder.split('?')[0]}/relation-edit`, realm);
    // Only this membership's disclosed summaries can supply a related destination.
    const evidenceValue = (snak: Snak) => {
      if (snak.property.data_type !== 'wikibase-item' || snak.value.type !== 'value')
        return <CandidateValue snak={snak} related={selected.related} locale={locale} />;
      const target = snak.value.content;
      const related =
        typeof target === 'string' && Object.hasOwn(selected.related, target) ? selected.related[target] : undefined;
      const label = pageText(related?.labels, locale);
      if (!label.text.trim()) return <span className="text-muted-foreground">{m.subject_value_unlabelled({}, o)}</span>;
      if (typeof target !== 'string' || !albumUuid.test(target))
        return <span lang={label.lang ?? undefined}>{label.text}</span>;
      return (
        <a
          className={cn(link, 'gap-1.5 px-0')}
          href={visitHref(subjectHref({ id: target, label: label.text }, locale).href, selected)}
        >
          <span className="min-w-0" lang={label.lang ?? undefined}>
            {label.text}
          </span>
        </a>
      );
    };
    const targetLabel = page.album.label;
    return (
      <section
        data-slot="album-track-inspection"
        id={inspectionId}
        role="region"
        aria-labelledby={inspectionHeadingId}
        className="my-3 min-w-0 space-y-4 border-s-2 border-border ps-4 [overflow-wrap:anywhere]"
      >
        <h3
          id={inspectionHeadingId}
          ref={inspectionHeading}
          tabIndex={-1}
          className="scroll-mt-20 font-semibold [overflow-wrap:anywhere]"
        >
          {musicListingIdentity(selected, page, locale)}
        </h3>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {summary.label?.value.trim() && (
              <a className={cn(link, 'px-0')} href={targetHref}>
                {m.album_tracks_open({}, o)}
              </a>
            )}
            <p className="text-sm">
              <span>{m.album_tracks_kind({}, o)}: </span>
              <span lang={type?.lang ?? undefined}>{type?.text || summary.type}</span>
            </p>
          </div>
        </div>
        {selected.statement ? (
          <div className="space-y-3">
            <h4 className="font-medium">{m.album_tracks_membership({}, o)}</h4>
            <p className="text-sm text-muted-foreground">
              {page.stream.direction === 'forward'
                ? m.work_parts_order_forward({}, o)
                : m.work_parts_order_inverse({}, o)}
            </p>
            {page.stream.direction === 'inverse' && (
              <div>
                <p className="text-sm text-muted-foreground">{m.album_tracks_target({}, o)}</p>
                <p lang={targetLabel.lang ?? undefined}>{targetLabel.text || m.subject_value_unlabelled({}, o)}</p>
              </div>
            )}
            {selected.statement.qualifiers.length ? (
              <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                {selected.statement.qualifiers.map((snak, index) => (
                  <div key={index} className="grid min-w-0 items-baseline sm:col-span-2 sm:grid-cols-subgrid">
                    <dt className="text-sm text-muted-foreground">
                      <MusicQualifierLabel
                        property={snak.property.id}
                        locale={locale}
                        fallback={
                          page.labels[snak.property.id]?.text
                            ? page.labels[snak.property.id]!
                            : { text: snak.property.id }
                        }
                      />
                    </dt>
                    <dd className="min-w-0">{evidenceValue(snak)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <details className="min-w-0 border-t border-border pt-3">
              <NativeDisclosureSummary className={`${action} cursor-pointer`}>
                {m.sources_citations({}, o)}
              </NativeDisclosureSummary>
              {selected.statement.references.length ? (
                selected.statement.references.map((reference, index) => (
                  <dl key={index} className="mt-3 space-y-2">
                    {reference.parts.map((snak, part) => (
                      <div key={part}>
                        <dt lang={page.labels[snak.property.id]?.lang ?? undefined}>
                          {page.labels[snak.property.id]?.text || (
                            <ResourceIdentifier
                              full
                              value={snak.property.id}
                              label={m.identifiers_inspect_property({}, o)}
                              locale={locale}
                            />
                          )}
                        </dt>
                        <dd className="min-w-0">{evidenceValue(snak)}</dd>
                      </div>
                    ))}
                  </dl>
                ))
              ) : (
                <p>{m.music_reader_source_unavailable({}, o)}</p>
              )}
            </details>
          </div>
        ) : (
          <p>{m.work_parts_assertion_unavailable({}, o)}</p>
        )}
        <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
          <dl className="mt-3 space-y-2 text-sm [overflow-wrap:anywhere]">
            <IdentifierDetail label={m.work_parts_holder({}, o)} value={selected.holder} locale={locale} />
            <IdentifierDetail label={m.album_tracks_membership({}, o)} value={selected.statementId} locale={locale} />
            <IdentifierDetail
              label={m.album_tracks_target({}, o)}
              value={page.stream.direction === 'inverse' ? page.album.id : summary.id}
              locale={locale}
            />
            <IdentifierDetail label={m.work_parts_relation({}, o)} value={page.stream.property} locale={locale} />
          </dl>
        </ResourceDetails>
        <a className={link} href={visitHref(correction, selected)}>
          {m.album_tracks_correction({}, o)}
        </a>
      </section>
    );
  })();

  const empty = !!(
    page?.stream &&
    streams.length > 1 &&
    page.stream.key === streams[0]?.key &&
    page.caughtUp &&
    !page.rows.length &&
    !page.next &&
    !trail.prior.length &&
    !busy &&
    !failure
  );
  return (
    <div className="min-w-0 space-y-4" aria-busy={busy} data-empty={empty || undefined}>
      {busy ? <p role="status">{m.candidate_loading({}, o)}</p> : null}
      {failure ? (
        <div role="alert" className="space-y-2">
          <p>
            {failure.reason === 'withheld'
              ? m.album_tracks_withheld({}, o)
              : page
                ? m.album_tracks_next_unavailable({}, o)
                : m.album_tracks_unavailable({}, o)}
          </p>
          <a className={link} href={currentSubjectHref}>
            {m.album_tracks_subject_recovery({}, o)}
          </a>
        </div>
      ) : null}
      {page && !page.stream ? <p role="status">{m.album_tracks_unconfigured({}, o)}</p> : null}
      {page && page.stream && !empty ? (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className="text-sm font-medium"
              lang={page.stream.property === 'schema:track' ? undefined : (page.stream.label.lang ?? undefined)}
            >
              {page.stream.property === 'schema:track' ? m.music_release_occurrences({}, o) : page.stream.label.text}
            </span>
            <OverviewSectionCount count={countFromLinks(page.count, page.rows.length)} locale={locale} />
            <div className="ms-auto">
              <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
                <p lang={page.album.label.lang ?? undefined}>{page.album.label.text}</p>
                <dl className="space-y-3">
                  <IdentifierDetail label={m.album_identity({}, o)} value={page.album.id} locale={locale} />
                  <IdentifierDetail label={m.work_parts_relation({}, o)} value={page.stream.property} locale={locale} />
                </dl>
                <p>
                  {page.stream.direction === 'forward'
                    ? m.work_parts_order_forward({}, o)
                    : m.work_parts_order_inverse({}, o)}
                </p>
                <p>{m.album_tracks_scope({}, o)}</p>
                <p>{m.work_parts_slice({}, o)}</p>
              </ResourceDetails>
            </div>
          </div>
          <p role="status" className={page.caughtUp ? 'sr-only' : 'text-sm text-muted-foreground'}>
            {page.caughtUp ? m.album_tracks_current({}, o) : m.work_parts_pending({}, o)}
          </p>
          {!page.rows.length ? <p role="status">{m.work_parts_empty({}, o)}</p> : null}
          <TrackPlayback page={page} locale={locale}>
            <MusicList
              key={JSON.stringify([page.stream.key, acceptedAddress.current.cursor])}
              rows={page.rows}
              stream={page.stream}
              selected={selected}
              label={m.album_tracks_title({}, o)}
              locale={locale}
            >
              {(row, index) => {
                if (!row.summary)
                  return (
                    <li
                      key={`withheld:${index}`}
                      data-slot="album-track-row"
                      tabIndex={-1}
                      className="py-3 text-muted-foreground"
                    >
                      <p role="status">{m.work_parts_unresolved({}, o)}</p>
                    </li>
                  );
                const key = `${row.holder}:${row.statementId}`;
                return (
                  <li key={key} data-slot="album-track-row" className="min-w-0">
                    <MusicListingRow
                      kind="album"
                      href={visitHref(
                        subjectHref({ id: row.summary.id, label: row.summary.label?.value ?? '' }, locale).href,
                        row,
                      )}
                      row={row}
                      page={page}
                      locale={locale}
                      expanded={selectedKey === key}
                      inspectionId={inspectionId}
                      busy={busy}
                      onClose={closeInspection}
                      onInspect={(event) => {
                        if (!current() || busy) return;
                        keyboardSelection.current = event.detail === 0;
                        setSelectedKey(key);
                      }}
                    >
                      {selectedKey === key ? inspection : null}
                    </MusicListingRow>
                  </li>
                );
              }}
            </MusicList>
          </TrackPlayback>
        </>
      ) : null}
      {streams.length > 1 ? (
        <NativeDisclosure label={empty ? m.album_tracks_title({}, o) : m.subject_relations_more({}, o)}>
          {empty && (
            <p role="status" className="mb-2 text-muted-foreground">
              {m.work_parts_empty({}, o)}
            </p>
          )}
          <nav className="flex min-w-0 flex-wrap gap-2" aria-label={m.work_parts_relation({}, o)}>
            {streams.map((stream) => (
              <button
                key={stream.key}
                type="button"
                aria-pressed={stream.key === selectedStream}
                aria-disabled={busy}
                className={cn(
                  buttonVariants({ variant: stream.key === selectedStream ? 'secondary' : 'outline' }),
                  action,
                )}
                onClick={request({ ...base, stream: stream.key })}
              >
                <span lang={stream.label.lang ?? undefined}>{stream.label.text || stream.property}</span>
              </button>
            ))}
          </nav>
        </NativeDisclosure>
      ) : null}
      {page && !page.next && page.stream ? (
        <p className="sr-only" role="status">
          {m.album_tracks_complete({}, o)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3 empty:hidden">
        {page?.stream && (
          <VisitedPageNavigation
            section={m.album_tracks_title({}, o)}
            locale={locale}
            current={acceptedAddress.current.cursor}
            busy={busy}
            trail={trail}
            offered={failure ? undefined : page.next}
            onSelect={(cursor, direction, trigger, fromKeyboard) => {
              if (!page.stream) return;
              void read(
                { ...base, stream: page.stream.key, ...(cursor ? { cursor } : {}) },
                trigger,
                fromKeyboard,
                direction === 'previous',
              );
            }}
          />
        )}
        {failure && !page?.stream && (
          <button
            type="button"
            disabled={busy}
            className={cn(buttonVariants({ variant: 'outline' }), action)}
            onClick={request({ ...base, ...(selectedStream ? { stream: selectedStream } : {}) })}
          >
            {m.work_parts_restart({}, o)}
          </button>
        )}
        {failure ? (
          <button
            type="button"
            className={cn(buttonVariants({ variant: 'outline' }), action)}
            disabled={busy}
            onClick={(event) =>
              read(pending.current, event.currentTarget, event.detail === 0, pendingIsPrevious.current)
            }
          >
            {m.album_tracks_retry({}, o)}
          </button>
        ) : null}
      </div>
    </div>
  );
}
