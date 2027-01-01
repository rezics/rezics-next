import { emptyPartNext, readPartWindows } from '../part-windows';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { ResourceIdentifier } from '../../../resource-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import { countFromLinks } from '../../count';
import { MusicList } from '../music-overview';
import { ResourceDetails } from '../../../resource-details';
import { OverviewContext } from '../../pages/overview-context';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { cn } from '@rezics/ui/utils';
import { TrackPlayback } from '../music-playback';
import { MusicListingRow, musicListingIdentity } from '../music-listing-row';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { contextHref } from '../../pages/context-navigation';
import { correctionProposalAvailability } from '../statement-editor';
import type {
  CandidateViewerActions,
  NativeOperationAvailability,
  ViewerActionComponent,
} from '../../../subject/candidate-contract';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';

import { MusicReleaseFacts, MusicReleaseOccurrenceFacts } from './facts';
import {
  musicReleaseRoute,
  musicReleaseTargetHref,
  type MusicReleaseFocus,
  type MusicReleaseReturn,
} from './navigation';
import {
  acceptMusicReleaseAddress,
  musicReleaseFirstAddress,
  musicReleaseMatchesAddress,
  musicReleaseNavigation,
  musicReleaseNextAddress,
  musicReleaseOccurrenceKey,
  requestMusicReleaseAddress,
  type MusicReleaseAddress,
  type MusicReleaseRead,
  type MusicReleasePending,
  type MusicReleaseTransport,
  type MusicReleaseWindowIntent,
} from './model';

const action = 'ui-control justify-start text-start';
const link = cn(buttonVariants({ variant: 'link' }), action, 'underline');
type Ready = Extract<MusicReleaseRead, { ok: true }>;
type Failure = Extract<MusicReleaseRead, { ok: false }>;
type Props = {
  id: string;
  context: string;
  locale: string;
  realm?: string | undefined;
  transport: MusicReleaseTransport;
  source: object | string;
  reader: string | null;
  initial?: MusicReleaseRead | undefined;
  /** An explicit local address for mounted examples; production parses the existing Subject return query. */
  address?: MusicReleaseAddress;
  /** Re-enter the ordinary Subject loader. Success must supply a replacement source observation. */
  recoverCurrentPage?: (() => Promise<void>) | undefined;
};
type Admission = { source: Props['source']; key: string; retired: boolean; reason?: Failure['reason'] };
type Recovery = {
  token: object;
  source: Props['source'];
  descriptor: string;
  status: 'pending' | 'complete' | 'failed';
};

function correctionAdvice(source: object | string, contextId: string): NativeOperationAvailability {
  if (!source || typeof source !== 'object') return 'unavailable';
  const page = source as {
    actions?: { status?: string; viewerActions?: { action: string; operations: string[] }[] };
    viewer?: { context?: string; actions?: { statementPropose?: string } };
  };
  if (page.actions?.status === 'denied') return 'denied';
  if (
    page.actions?.status !== 'ready' ||
    !Array.isArray(page.actions.viewerActions) ||
    page.viewer?.context !== contextId
  )
    return 'unavailable';
  const advice = page.viewer?.actions?.statementPropose;
  const context: ViewerActionComponent =
    advice === 'allowed'
      ? { state: 'available', actions: [{ action: 'statement:propose', operations: ['subject.propose'] }] }
      : advice === 'denied'
        ? { state: 'available', actions: [] }
        : advice === 'unavailable'
          ? { state: 'unavailable', reason: 'unavailable' }
          : { state: 'not-requested' };
  const subject: ViewerActionComponent = { state: 'available', actions: page.actions.viewerActions };
  const actions: CandidateViewerActions = { subject, context };
  return correctionProposalAvailability(actions);
}

/** Keep the shared session/provider retirement interface; recovery requires a new Subject observation. */
export function MusicReleaseReader(props: Props) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  const base: MusicReleaseAddress = { id: props.id, context: props.context };
  const address = useContext(OverviewContext)?.currentHref;
  const route =
    props.address !== undefined
      ? { address: props.address }
      : typeof window === 'undefined'
        ? { address: base }
        : musicReleaseRoute(address ? new URL(address, 'https://rezics.invalid').search : window.location.search, base);
  const descriptor = JSON.stringify([
    props.id,
    props.context,
    props.locale,
    props.realm,
    props.reader,
    route.address,
    route.focus,
  ]);
  const reading = useSubjectCommunityReading({ source: props.source, reader: props.reader, descriptor });
  const [admission, setAdmission] = useState<Admission>({
    source: props.source,
    key: reading.key,
    retired: !reading.available,
  });
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const recoveryIdle = useRef({});
  const recoveryReading = useSubjectCommunityReading({
    source: recovery?.token ?? recoveryIdle.current,
    reader: props.reader,
    descriptor,
  });
  const allowInitial = useRef(true);
  const activeRecovery = useRef<Recovery | null>(null);
  const mounted = useRef(false);
  const latest = useRef({ source: props.source, descriptor });
  latest.current = { source: props.source, descriptor };
  // A pending recovery belongs to the address that requested it, including away/back transitions.
  if (recovery && recovery.descriptor !== descriptor) {
    activeRecovery.current = null;
    setRecovery(null);
  }
  // A new source may be equal in content. It still invalidates every control from the previous observation.
  if (
    admission.source !== props.source ||
    admission.key !== reading.key ||
    (!reading.available && !admission.retired)
  ) {
    allowInitial.current = false;
    setAdmission({ source: props.source, key: reading.key, retired: true });
  } else if (
    admission.retired &&
    recovery?.status === 'complete' &&
    recovery.source !== props.source &&
    recovery.descriptor === descriptor &&
    reading.available &&
    recoveryReading.available
  ) {
    setAdmission({ source: props.source, key: reading.key, retired: false });
    setRecovery(null);
  }
  const admitted =
    !admission.retired && admission.source === props.source && admission.key === reading.key && reading.available;
  const currentAdmission = useRef(admission);
  currentAdmission.current = admission;
  const current = () => admitted && currentAdmission.current === admission && reading.isCurrent();
  const o = { locale: props.locale as never };
  const currentSubjectUrl = new URL(
    contextHref(subjectHref({ id: props.id, label: '' }, props.locale).href, props.realm),
    'https://rezics.invalid',
  );
  currentSubjectUrl.searchParams.set('context', props.context);
  const currentSubjectHref = `${currentSubjectUrl.pathname}${currentSubjectUrl.search}`;
  const focusHeading = () => heading.current?.focus();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (focused.current instanceof Element && !focused.current.isConnected && document.activeElement === document.body)
      focusHeading();
  }, [admitted, admission]);

  const recover = async (event: MouseEvent<HTMLButtonElement>) => {
    if (activeRecovery.current || !props.recoverCurrentPage) return;
    const trigger = event.currentTarget;
    const keyboard = !event || event.detail === 0;
    const attempt: Recovery = { token: {}, source: props.source, descriptor, status: 'pending' };
    activeRecovery.current = attempt;
    setRecovery(attempt);
    try {
      await props.recoverCurrentPage();
      if (
        !mounted.current ||
        activeRecovery.current?.token !== attempt.token ||
        latest.current.descriptor !== attempt.descriptor
      )
        return;
      // A resolved invalidation without a newly admitted source never rebinds the old request.
      setRecovery({
        ...attempt,
        status: 'complete',
      });
      if (
        keyboard &&
        (document.activeElement === trigger || (!trigger.isConnected && document.activeElement === document.body))
      )
        focusHeading();
    } catch {
      if (
        mounted.current &&
        activeRecovery.current?.token === attempt.token &&
        latest.current.descriptor === attempt.descriptor
      )
        setRecovery({ ...attempt, status: 'failed' });
    } finally {
      if (activeRecovery.current?.token === attempt.token) activeRecovery.current = null;
    }
  };
  return (
    <OverviewSection
      data-slot="music-release-reader"
      headingId={headingId}
      title={m.music_release_title({}, o)}
      headingProps={{ ref: heading, tabIndex: -1 }}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {admitted ? (
        <MusicReleaseWindow
          key={reading.key}
          {...props}
          // An example initial body belongs only to the original observation, never a recovered source.
          initial={allowInitial.current && route.address.expectedRevision === undefined ? props.initial : undefined}
          startingAddress={route.address}
          returnFocus={route.focus}
          correction={correctionAdvice(props.source, props.context)}
          current={current}
          focusHeading={focusHeading}
          retire={(reason) => {
            if (current()) {
              allowInitial.current = false;
              setAdmission({ ...admission, retired: true, reason });
            }
          }}
        />
      ) : (
        <div
          className="min-w-0 space-y-3 border-t border-border pt-4 [overflow-wrap:anywhere]"
          data-slot="music-release-recovery"
          aria-busy={recovery?.status === 'pending'}
        >
          <p role="status">
            {admission.reason === 'changed'
              ? m.music_release_changed({}, o)
              : admission.reason === 'withheld'
                ? m.music_release_withheld({}, o)
                : admission.reason === 'invalid'
                  ? m.music_release_invalid({}, o)
                  : m.music_release_retired({}, o)}
          </p>
          <p className="text-sm text-muted-foreground">{m.music_release_recovery_scope({}, o)}</p>
          {recovery &&
          (recovery.status === 'failed' ||
            (recovery.status === 'complete' && (!recoveryReading.available || recovery.source === props.source))) ? (
            <p role="alert">{m.music_release_recovery_failed({}, o)}</p>
          ) : null}
          {props.recoverCurrentPage ? (
            <button
              type="button"
              className={cn(buttonVariants({ variant: 'outline' }), action)}
              disabled={recovery?.status === 'pending'}
              onClick={recover}
            >
              {recovery?.status === 'pending' ? m.candidate_loading({}, o) : m.music_release_recover({}, o)}
            </button>
          ) : (
            <a className={link} href={currentSubjectHref}>
              {m.music_release_recover({}, o)}
            </a>
          )}
        </div>
      )}
    </OverviewSection>
  );
}

/** One response body, eight previous addresses and one selected exact occurrence. */
export function MusicReleaseWindow({
  id,
  context,
  locale,
  realm,
  transport,
  initial,
  startingAddress,
  returnFocus: returnLocator,
  correction,
  current,
  focusHeading,
  retire,
}: Omit<Props, 'source' | 'reader'> & {
  startingAddress: MusicReleaseAddress;
  returnFocus?: MusicReleaseFocus | undefined;
  correction: NativeOperationAvailability;
  current: () => boolean;
  focusHeading: () => void;
  retire: (reason: Failure['reason']) => void;
}) {
  const o = { locale: locale as never };
  const [page, setPage] = useState<Ready | undefined>(initial?.ok ? initial : undefined);
  const [failure, setFailure] = useState<Failure | undefined>(initial && !initial.ok ? initial : undefined);
  const [busy, setBusy] = useState(!initial);
  const initialReturn = initial?.ok
    ? initial.rows.find(
        (row) => row.summary && row.holder === returnLocator?.holder && row.statementId === returnLocator?.statementId,
      )
    : undefined;
  const [selectedKey, setSelectedKey] = useState<string | null>(
    initialReturn ? musicReleaseOccurrenceKey(initialReturn) : null,
  );
  // An inverse listing supplies the exact statement but cannot supply a forward cursor.
  // Keep looking only on pages the reader requests, under the original observation.
  const [locator, setLocator] = useState(initialReturn ? undefined : returnLocator);
  const locating =
    locator?.holder === id &&
    startingAddress.stream === 'forward:schema:track' &&
    startingAddress.expectedRevision !== undefined &&
    !startingAddress.cursor;
  const [previousCount, setPreviousCount] = useState(0);
  const inspectionId = useId();
  const listHeading = useId();
  const inspectionHeading = useRef<HTMLHeadingElement>(null);
  const keyboardSelection = useRef(false);
  const mounted = useRef(false);
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const active = useRef<AbortController | null>(null);
  const pendingFirst = useRef(false);
  const base = startingAddress;
  const navigation = useRef(musicReleaseNavigation(base, initial?.ok ? initial : undefined));
  const selected = page?.rows.find((row) => musicReleaseOccurrenceKey(row) === selectedKey);
  const next = page ? musicReleaseNextAddress(navigation.current, page) : undefined;
  const previous = navigation.current.previous.at(-1);

  const currentReturn = (activePage: Ready, focus?: MusicReleaseFocus): MusicReleaseReturn => ({
    address: activePage.address,
    locale,
    ...(realm ? { realm } : {}),
    label: activePage.identity.label.text,
    revision: activePage.public.subject.revision,
    digest: activePage.digest,
    ...(focus ? { focus } : {}),
  });

  const clearSelection = () => {
    keyboardSelection.current = false;
    setSelectedKey(null);
  };
  const read = async (
    address: MusicReleaseAddress,
    intent: MusicReleaseWindowIntent,
    trigger?: HTMLButtonElement,
    keyboard = false,
    seed?: MusicReleaseRead,
  ) => {
    if (!mounted.current || !current() || inFlight.current) return;
    inFlight.current = true;
    const turn = ++sequence.current;
    if (locating && address.stream !== base.stream) setLocator(undefined);
    else if (locating && base.expectedRevision !== undefined && base.expectedDigest) {
      address = { ...address, expectedRevision: base.expectedRevision, expectedDigest: base.expectedDigest };
    }
    const first = !address.cursor || (address === navigation.current.pending?.address && pendingFirst.current);
    pendingFirst.current = first;
    navigation.current = requestMusicReleaseAddress(navigation.current, address, intent);
    if (intent === 'start' && address.stream !== page?.stream?.key) clearSelection();
    setBusy(true);
    setFailure(undefined);
    let result: MusicReleaseRead;
    try {
      active.current = new AbortController();
      const batch = await readPartWindows({
        start: address,
        seed,
        signal: active.current.signal,
        current: () => mounted.current && current() && turn === sequence.current,
        exact:
          intent === 'previous' ||
          !!locator ||
          (intent === 'start' && base.expectedRevision !== undefined && base.cursor === address.cursor),
        prior:
          intent === 'next'
            ? [...navigation.current.previous.map((entry) => entry.cursor), navigation.current.accepted?.cursor]
            : [],
        read: transport,
        matches: (page, address) =>
          !page.ok ||
          (musicReleaseMatchesAddress(page, address) &&
            page.address.cursor === address.cursor &&
            (address.expectedRevision === undefined ||
              (page.public.subject.revision === address.expectedRevision && page.digest === address.expectedDigest))),
        pin: (page) => (page.ok ? { expectedRevision: page.public.subject.revision, expectedDigest: page.digest } : {}),
      });
      result = batch.value;
      address = batch.address;
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (!mounted.current || !current() || sequence.current !== turn) return;
    inFlight.current = false;
    setBusy(false);
    if (result.ok) {
      navigation.current = requestMusicReleaseAddress(navigation.current, address, intent);
      navigation.current = acceptMusicReleaseAddress(navigation.current, result.stream?.key);
      if (intent === 'start' && first && address.cursor) navigation.current.page = 1;
      setPreviousCount(navigation.current.previous.length);
      clearSelection();
      setPage(result);
      if (address.expectedRevision !== undefined && locator) {
        const returned = result.rows.find(
          (row) => row.summary && row.holder === locator.holder && row.statementId === locator.statementId,
        );
        if (returned) {
          setLocator(undefined);
          const key = musicReleaseOccurrenceKey(returned);
          setSelectedKey(key);
          keyboardSelection.current = true;
        }
      }
      if (
        keyboard &&
        trigger &&
        (trigger === document.activeElement || (!trigger.isConnected && document.activeElement === document.body))
      )
        focusHeading();
    } else if (result.reason === 'unavailable') {
      navigation.current = { ...navigation.current, pending: { address, intent } };
      setFailure(result);
    } else {
      clearSelection();
      navigation.current = { previous: [] };
      setPage(undefined);
      retire(result.reason);
    }
  };
  useEffect(() => {
    mounted.current = true;
    if (!initial || (base.expectedRevision === undefined && !returnLocator && emptyPartNext(initial)))
      void read(base, 'start', undefined, false, initial);
    else if (!initial.ok && initial.reason !== 'unavailable') retire(initial.reason);
    return () => {
      mounted.current = false;
      active.current?.abort();
      inFlight.current = false;
      sequence.current++;
    };
    // The parent retires/remounts this window for every source, address, viewer or locale observation.
  }, []);
  const request =
    (address: MusicReleaseAddress, intent: MusicReleaseWindowIntent) => (event: MouseEvent<HTMLButtonElement>) => {
      if (!busy) void read(address, intent, event.currentTarget, event.detail === 0);
    };
  const closeInspection = (opener: HTMLButtonElement | null) => {
    clearSelection();
    if (!current()) return;
    if (opener?.isConnected) opener.focus();
    else focusHeading();
  };
  useLayoutEffect(() => {
    if (selectedKey && keyboardSelection.current && current()) {
      keyboardSelection.current = false;
      inspectionHeading.current?.focus();
    }
  }, [selectedKey]);

  return (
    <div className="min-w-0 space-y-4" aria-busy={busy}>
      {page ? (
        <MusicReleaseFacts
          page={page}
          locale={locale}
          realm={realm}
          current={currentReturn(page)}
          correction={correction}
        />
      ) : null}
      {page && page.admitted && !page.stream ? <p role="status">{m.music_release_unconfigured({}, o)}</p> : null}
      {page?.stream ? (
        <OverviewSection
          className="mt-8"
          headingId={listHeading}
          title={
            page.stream.property === 'schema:track'
              ? m.music_release_occurrences({}, o)
              : page.stream.label.text || m.subject_relations({}, o)
          }
          titleLang={page.stream.property === 'schema:track' ? undefined : (page.stream.label.lang ?? undefined)}
          count={<OverviewSectionCount count={countFromLinks(page.count, page.rows.length)} locale={locale} />}
          action={<MusicReleaseWindowIdentity page={page} locale={locale} previousCount={previousCount} />}
          data-slot="music-release-current-window"
        >
          <p role="status" className={page.caughtUp ? 'sr-only' : 'text-sm text-muted-foreground'}>
            {page.caughtUp ? m.album_tracks_current({}, o) : m.work_parts_pending({}, o)}
          </p>
          {locating && page.rows.length > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.music_edition_track_missing({}, o)}
            </p>
          )}
          {!page.rows.length ? (
            <p role="status">{page.next ? m.music_release_empty_continued({}, o) : m.work_parts_empty({}, o)}</p>
          ) : null}
          <TrackPlayback page={page} locale={locale}>
            <MusicList
              key={JSON.stringify([page.stream.key, page.address.cursor])}
              rows={page.rows}
              stream={page.stream}
              label={
                page.stream.property === 'schema:track' ? m.music_release_occurrences({}, o) : page.stream.label.text
              }
              locale={locale}
              selected={selected}
            >
              {(row, rowIndex) => {
                const key = musicReleaseOccurrenceKey(row);
                const summary = row.summary;
                const chosen = selectedKey === key;
                return (
                  <li
                    key={summary ? key : `withheld:${rowIndex}`}
                    data-slot="music-release-row"
                    tabIndex={summary ? undefined : -1}
                    data-selected={summary && chosen ? true : undefined}
                    className="min-w-0"
                  >
                    {!summary ? (
                      <p role="status" className="py-4">
                        {m.music_release_withheld({}, o)}
                      </p>
                    ) : (
                      <MusicListingRow
                        kind="release"
                        href={musicReleaseTargetHref(
                          { id: summary.id, label: summary.label?.value ?? '' },
                          currentReturn(page, { holder: row.holder, statementId: row.statementId }),
                        )}
                        row={row}
                        page={page}
                        locale={locale}
                        expanded={chosen}
                        inspectionId={inspectionId}
                        busy={busy}
                        onClose={closeInspection}
                        onInspect={(event) => {
                          if (!current() || busy) return;
                          setLocator(undefined);
                          keyboardSelection.current = event.detail === 0;
                          setSelectedKey(key);
                        }}
                      >
                        {chosen && selected ? (
                          <section
                            id={inspectionId}
                            role="region"
                            aria-labelledby={`${inspectionId}-heading`}
                            data-slot="music-release-inspection"
                            className="my-3 min-w-0 space-y-4 border-s-2 border-border ps-4 [overflow-wrap:anywhere]"
                          >
                            <h3
                              id={`${inspectionId}-heading`}
                              ref={inspectionHeading}
                              tabIndex={-1}
                              data-holder={selected.holder}
                              data-statement-id={selected.statementId}
                              className="scroll-mt-20 font-semibold"
                            >
                              {musicListingIdentity(selected, page, locale)}
                            </h3>
                            <MusicReleaseOccurrenceFacts
                              row={selected}
                              page={page}
                              locale={locale}
                              realm={realm}
                              current={currentReturn(page, {
                                holder: selected.holder,
                                statementId: selected.statementId,
                              })}
                              correction={correction}
                            />
                          </section>
                        ) : null}
                      </MusicListingRow>
                    )}
                  </li>
                );
              }}
            </MusicList>
          </TrackPlayback>
          {!page.next ? (
            <p className="sr-only" role="status">
              {m.album_tracks_complete({}, o)}
            </p>
          ) : null}
          {page.streams.length > 1 && (
            <NativeDisclosure label={m.subject_relations_more({}, o)}>
              <nav className="flex min-w-0 flex-wrap gap-2" aria-label={m.work_parts_relation({}, o)}>
                {page.streams.map((stream) => (
                  <button
                    key={stream.key}
                    type="button"
                    data-stream-key={stream.key}
                    aria-pressed={stream.key === page.stream?.key}
                    disabled={busy}
                    className={cn(
                      buttonVariants({ variant: stream.key === page.stream?.key ? 'secondary' : 'outline' }),
                      action,
                    )}
                    onClick={request(musicReleaseFirstAddress(base, stream.key), 'start')}
                  >
                    <span lang={stream.label.lang ?? undefined}>{stream.label.text || stream.property}</span>
                    <span className="sr-only">
                      {' · '}
                      {stream.direction === 'forward' ? m.music_release_forward({}, o) : m.music_release_inverse({}, o)}
                    </span>
                  </button>
                ))}
              </nav>
            </NativeDisclosure>
          )}
        </OverviewSection>
      ) : null}
      {busy || failure || (page?.stream && (previous || next || page.address.cursor)) ? (
        <section className="min-w-0 space-y-3" data-slot="music-release-continuation">
          {busy ? <p role="status">{m.candidate_loading({}, o)}</p> : null}
          {failure ? (
            <div role="alert" className="space-y-2">
              <p>{page ? m.music_release_window_unavailable({}, o) : m.music_release_unavailable({}, o)}</p>
              <MusicReleasePendingWindow pending={navigation.current.pending} page={page} locale={locale} />
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'outline' }), action)}
                disabled={busy}
                onClick={(event) => {
                  const pending = navigation.current.pending;
                  if (pending) void read(pending.address, pending.intent, event.currentTarget, event.detail === 0);
                  else void read(base, 'start', event.currentTarget, event.detail === 0);
                }}
              >
                {m.album_tracks_retry({}, o)}
              </button>
            </div>
          ) : null}
          {page?.stream ? (
            <VisitedPageNavigation
              section={m.music_release_navigation({}, o)}
              locale={locale}
              busy={busy}
              current={page.address.cursor}
              offered={failure ? undefined : next?.cursor}
              trail={{
                page: page.address.cursor ? (navigation.current.page ?? null) : 1,
                prior: navigation.current.previous.map(({ cursor }) => cursor),
              }}
              onSelect={(target, direction, trigger, fromKeyboard) => {
                const address =
                  direction === 'first'
                    ? musicReleaseFirstAddress(base, page.stream?.key)
                    : direction === 'next'
                      ? next
                      : navigation.current.previous.find(({ cursor }) => cursor === target);
                const intent =
                  direction === 'first' ? (previous && !previous.cursor ? 'previous' : 'start') : direction;
                if (address) void read(address, intent, trigger, fromKeyboard);
              }}
            />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** The selected native page is a slice, even when its current frontier is exhausted. */
function MusicReleaseWindowIdentity({
  page,
  locale,
  previousCount,
}: {
  page: Ready;
  locale: string;
  previousCount: number;
}) {
  const o = { locale: locale as never };
  if (!page.stream) return null;
  return (
    <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
      <p>
        <span lang={page.stream.label.lang ?? undefined}>
          {page.stream.label.text && page.stream.label.text !== page.stream.property
            ? page.stream.label.text
            : m.work_parts_relation({}, o)}
        </span>
        {' · '}
        {page.stream.direction === 'forward' ? m.music_release_forward({}, o) : m.music_release_inverse({}, o)}
      </p>
      <p>{m.work_parts_slice({}, o)}</p>
      <p>
        <ResourceIdentifier full label={m.work_parts_relation({}, o)} value={page.stream.property} locale={locale} /> ·{' '}
        {page.stream.direction === 'forward' ? m.work_parts_order_forward({}, o) : m.work_parts_order_inverse({}, o)}
      </p>
      <p>
        {m.music_release_previous_windows({}, o)} · {previousCount}
      </p>
    </ResourceDetails>
  );
}

/** Name the deliberate failed operation when its requested stream differs from the visible accepted window. */
function MusicReleasePendingWindow({
  pending,
  page,
  locale,
}: {
  pending: MusicReleasePending | undefined;
  page: Ready | undefined;
  locale: string;
}) {
  const o = { locale: locale as never };
  if (!pending) return null;
  const requested = page?.streams.find((stream) => stream.key === pending.address.stream);
  return (
    <div
      className="min-w-0 space-y-3 rounded-lg bg-muted/30 p-3 [overflow-wrap:anywhere]"
      data-slot="music-release-pending"
    >
      <h3 className="font-semibold">{m.music_release_pending_request({}, o)}</h3>
      <p>
        {pending.intent === 'previous'
          ? m.music_release_retry_previous({}, o)
          : pending.intent === 'next'
            ? m.music_release_retry_next({}, o)
            : m.music_release_retry_start({}, o)}
      </p>
      {requested ? (
        <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">{m.work_parts_relation({}, o)}</dt>
            <dd lang={requested.label.lang ?? undefined}>{requested.label.text || requested.property}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{m.music_release_direction({}, o)}</dt>
            <dd>
              {requested.direction === 'forward' ? m.music_release_forward({}, o) : m.music_release_inverse({}, o)}
            </dd>
          </div>
        </dl>
      ) : null}
      <p className="text-sm text-muted-foreground">{m.music_release_retry_scope({}, o)}</p>
    </div>
  );
}
