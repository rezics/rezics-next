import { createPortal } from 'react-dom';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { languageName } from '../../subject/language';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { nativeBodyTarget } from './languages';
import { bodySearch, hostedBookHref, hostedBookLanguageSearch } from './address';
import { withBookCatalogueReturn, type BookCatalogueReturn } from './catalogue-navigation';
import { checkpointPassageChapter } from './passage-bookmarks';
import { ChapterChangeAction } from './chapter-change-action';
import type { BookReaderNavigation } from './reader-state';
import { HostedBookCheckpointControls, type CheckpointDestination } from './checkpoint-controls';
import {
  readNativeHostedCheckpoint,
  writeNativeHostedCheckpoint,
  type CheckpointObservation,
} from './native-checkpoint';
import {
  checkpointBody,
  sameCheckpointPosition,
  type CheckpointAddress,
  type CheckpointCommand,
  type CheckpointView,
  type CheckpointWrite,
  type DeviceCheckpoint,
} from './checkpoint-api';
import { DeviceCheckpointReview, type DeviceCheckpointChoice } from './device-checkpoint-review';
import { subscribeOfflineBookChanges } from './download-host';
import { readDeviceCheckpoint, type DeviceCheckpointObservation } from './device-checkpoint-read';
import { offlineBookHref } from './offline-source';
import {
  captureCheckpointIntent,
  checkpointConfirmsIntent,
  type CheckpointIntent,
  type CheckpointIntentContext,
  type CheckpointLifetime,
  type CheckpointTransport,
} from './checkpoint-intent';
import { canMarkChapter, verifyChapterMark } from './checkpoint-mark';
import type { BookPage } from './source';
import { matchesResolvedCheckpoint, type CheckpointPosition, type ReaderPassagePosition } from './checkpoint-position';

const ChapterReadMark = lazy(async () => ({
  default: (await import('../../library/continue/hosted-checkpoint-books')).ChapterReadMark,
}));

const SavedChapterEnding = lazy(async () => ({
  default: (await import('../../library/continue/hosted-checkpoint-books')).SavedChapterEnding,
}));

const nativeTransport: CheckpointTransport = {
  read: (request) => readNativeHostedCheckpoint(request),
  write: (request) => writeNativeHostedCheckpoint(request),
};
type Outcome = {
  intent: CheckpointIntent;
  state: 'sending' | 'saved' | 'cleared' | 'uncertain' | 'retry' | 'applied' | 'conflict' | 'changed';
};
type Reading = {
  visit: object;
  owner: CheckpointLifetime;
  observation: CheckpointObservation | null;
  outcome: Outcome | null;
  device: DeviceCheckpointObservation | null;
  choice: DeviceCheckpointChoice | null;
  keepingServer?: boolean;
  retryAt?: number | undefined;
  replacement?: {
    command: Extract<CheckpointCommand, { kind: 'save' }>;
    savedExcerpt: string | null;
    nextExcerpt: string | null;
  } | null;
};

function retryDeadline(seconds?: number) {
  return seconds ? Date.now() + seconds * 1000 : undefined;
}

// Keep an authored heading intact before its subtitle. Never derive a number from catalogue order.
function chapterHeading(title: string) {
  return title.split(' · ', 1)[0]?.trim() || title;
}

function needsDeviceReview(local: DeviceCheckpoint, server: CheckpointView, page: BookPage): boolean {
  return (
    server.state !== 'saved' ||
    !matchesResolvedCheckpoint(server, page) ||
    !sameCheckpointPosition(server.address.documentPosition, local)
  );
}
export type HostedBookCheckpointProps = {
  ending?: HTMLElement | null;
  returnToList?: (() => void) | undefined;
  subjectId: string;
  viewer: string;
  page: BookPage;
  locale: Locale;
  isCurrent: () => boolean;
  reload: () => void;
  openChapter?: BookReaderNavigation;
  navigate?: (href: string, keyboard?: boolean) => void;
  position: CheckpointPosition & Partial<Pick<ReaderPassagePosition, 'passageText'>>;
  fromChapterStart?: boolean;
  catalogueReturn?: BookCatalogueReturn | null | undefined;
  workReturn?: string | undefined;
  onSaved?: (() => void) | undefined;
  /** Stories and acceptance use this component with installed native response shapes. */
  transport?: CheckpointTransport;
};

/** A private checkpoint belongs to one admitted reading, never to a replacement visit. */
export function HostedBookCheckpoint({
  ending,
  returnToList,
  subjectId,
  viewer,
  page,
  locale,
  isCurrent,
  reload,
  openChapter,
  navigate,
  position,
  fromChapterStart = false,
  catalogueReturn,
  workReturn,
  onSaved,
  transport = nativeTransport,
}: HostedBookCheckpointProps) {
  const [reading, setReading] = useState<Reading | null>(null);
  const waiting = useRetryWait(reading?.retryAt);
  const controls = useRef<HTMLElement>(null);
  const active = useRef<CheckpointLifetime | null>(null);
  const visit = useMemo(
    () => ({}),
    [subjectId, viewer, locale, page, isCurrent, position, transport, fromChapterStart],
  );
  const committedVisit = useRef<object | null>(null);
  const [controlVisit, setControlVisit] = useState({ visit, key: 0 });
  if (controlVisit.visit !== visit) setControlVisit({ visit, key: controlVisit.key + 1 });
  useLayoutEffect(() => {
    // A suspended replacement cannot retire the controls the reader still sees.
    committedVisit.current = visit;
  }, [visit]);
  const options = { locale };
  const deviceHref =
    page.kind === 'chapter' && page.address.publication.releaseRevisionId
      ? offlineBookHref(page.address, locale)
      : undefined;

  const read = async (owner: CheckpointLifetime, restore: boolean) => {
    if (!owner.current() || owner.read || owner.intent) return;
    const request = {};
    owner.read = request;
    setReading((previous) =>
      previous?.owner === owner
        ? {
            ...previous,
            observation: null,
            replacement: null,
            device: null,
            choice: null,
            outcome:
              previous.outcome?.state === 'saved' || previous.outcome?.state === 'cleared' ? null : previous.outcome,
          }
        : previous,
    );
    const signal = owner.controller.signal;
    const [serverRead, deviceRead] = await Promise.allSettled([
      (async () => transport.read({ data: { subjectId, viewer, locale }, signal }))(),
      readDeviceCheckpoint(deviceHref, viewer, signal),
    ]);
    const observation: CheckpointObservation =
      serverRead.status === 'fulfilled' ? serverRead.value : { state: 'unavailable' };
    const device: DeviceCheckpointObservation =
      deviceRead.status === 'fulfilled' ? deviceRead.value : { state: 'unavailable' };
    if (!owner.current() || owner.read !== request) return;
    owner.read = null;
    // Reading observes current state; it cannot confirm an earlier uncertain command.
    const retryAt = retryDeadline(observation.retryAfterSeconds);
    setReading((previous) => (previous?.owner === owner ? { ...previous, observation, device, retryAt } : previous));
    if (
      restore &&
      !fromChapterStart &&
      observation.state === 'ready' &&
      (device.state !== 'ready' || !device.position || !needsDeviceReview(device.position, observation.value, page))
    ) {
      position.restore(observation.value, controls.current);
    }
  };

  useEffect(() => {
    const owner: CheckpointLifetime = {
      controller: new AbortController(),
      current: () =>
        active.current === owner && committedVisit.current === visit && !owner.controller.signal.aborted && isCurrent(),
      read: null,
      write: null,
      intent: null,
    };
    active.current = owner;
    setReading({ visit, owner, observation: null, outcome: null, device: null, choice: null });
    void read(owner, true);
    const unsubscribe = deviceHref
      ? subscribeOfflineBookChanges((change) => {
          if (change.kind !== 'removed' || change.href !== deviceHref || !owner.current()) return;
          // Drop the superseded read. A previously dispatched save retains its original replay intent.
          owner.read = null;
          setReading((previous) =>
            previous?.owner === owner
              ? { ...previous, device: { state: 'ready', position: null }, choice: null }
              : previous,
          );
          if (!owner.write) void read(owner, false);
        })
      : undefined;
    return () => {
      unsubscribe?.();
      owner.controller.abort();
      owner.intent = null;
      owner.read = null;
      owner.write = null;
      if (active.current === owner) active.current = null;
    };
  }, [visit]);

  const current = () => reading?.visit === visit && reading.owner.current();
  // A replacement gets a fresh control instance, discarding old focus intentions. Within one visit,
  // the loading and ready section stay mounted so the existing restore frame keeps its live inset.
  if (!reading || !current()) {
    if (!isCurrent()) return null;
    return (
      <HostedBookCheckpointControls
        key={controlVisit.key}
        controlsRef={controls}
        locale={locale}
        chapter={page.kind === 'chapter'}
        message={m.book_reader_loading({}, options)}
        saved={false}
        withheld={false}
        resume={null}
        busy
        blocked
        isCurrent={() => false}
      />
    );
  }
  const { owner, observation, outcome } = reading;
  const device = reading.device?.state === 'ready' ? reading.device.position : null;
  const deviceUnavailable = reading.device?.state === 'unavailable';
  const value = observation?.state === 'ready' ? observation.value : null;
  const withheldResume = value?.state === 'saved' && value.resume.availability === 'unavailable' ? value.resume : null;
  const busy = outcome?.state === 'sending' || observation === null || reading.keepingServer === true;
  const needsRecovery = outcome?.state === 'conflict' || outcome?.state === 'changed' || outcome?.state === 'applied';
  const comparison = device && value && needsDeviceReview(device, value, page) ? { device, value } : null;
  const blocked = busy || deviceUnavailable || !observation?.csrfToken || owner.intent !== null || needsRecovery;

  const send = async (intent: CheckpointIntent) => {
    const owning = intent.owner;
    if (!owning.current() || owning.write || (owning.intent !== null && owning.intent !== intent)) return;
    const request = {};
    owning.write = request;
    owning.intent = intent;
    setReading((previous) =>
      previous?.owner === owning ? { ...previous, outcome: { intent, state: 'sending' } } : previous,
    );
    let result: CheckpointWrite;
    try {
      // The BFF still prepares and authorizes the current server session on every dispatch.
      result = await intent.sender(intent.request);
    } catch {
      result = { state: 'uncertain' };
    }
    if (!owning.current() || owning.write !== request) return;
    owning.write = null;
    // A refusal describes this attempt only. It cannot rule out a previous commit with a lost reply.
    const uncertain =
      result.state === 'uncertain' ||
      (outcome?.state === 'uncertain' && result.state !== 'ready' && result.state !== 'applied');
    if (!uncertain && result.state !== 'retry') owning.intent = null;
    const retryAt = retryDeadline(result.retryAfterSeconds);
    const confirmed = result.state === 'ready' && checkpointConfirmsIntent(intent, result.value);
    const saved = confirmed && intent.request.data.command.kind === 'save';
    if (saved) onSaved?.();
    setReading((previous) => {
      if (previous?.owner !== owning) return previous;
      if (result.state === 'ready') {
        return {
          ...previous,
          observation: { ...result, csrfToken: intent.request.headers['X-CSRF-Token'] },
          outcome: {
            intent,
            state: saved ? 'saved' : confirmed ? 'cleared' : 'changed',
          },
        };
      }
      const denied = result.state === 'denied' || !!result.access;
      const observation: CheckpointObservation | null = denied
        ? { state: 'denied', access: result.access ?? 'denied' }
        : result.state === 'applied' || previous.observation?.access
          ? { state: 'unavailable' }
          : previous.observation;
      if (denied && !uncertain && result.state !== 'applied')
        return { ...previous, observation, outcome: null, retryAt };
      const state = uncertain
        ? 'uncertain'
        : result.state === 'retry' || result.state === 'applied' || result.state === 'conflict'
          ? result.state
          : 'changed';
      return { ...previous, observation, retryAt, outcome: { intent, state } };
    });
  };
  const start = (command: CheckpointCommand, context: CheckpointIntentContext) => {
    if (!owner.current() || blocked || owner.write || owner.read || !observation?.csrfToken) return;
    void send(
      captureCheckpointIntent({
        owner,
        command,
        context,
        key: crypto.randomUUID(),
        viewer,
        locale,
        csrfToken: observation.csrfToken,
        sender: transport.write,
      }),
    );
  };
  const sameChapter = value?.state === 'saved' && matchesResolvedCheckpoint(value, page);
  const save = () => {
    if (!owner.current() || blocked || !value || page.kind !== 'chapter') return;
    if (comparison && (reading.choice !== 'device' || !position.hasAnchor(comparison.device))) return;
    const { publication, selection } = page.address;
    const documentPosition = comparison
      ? { blockId: comparison.device.blockId, offset: comparison.device.offset }
      : position.capture(controls.current);
    const command: Extract<CheckpointCommand, { kind: 'save' }> = {
      kind: 'save',
      subjectId,
      expectedRevision: value.revision,
      address: {
        catalogueId: publication.id,
        publicationRevisionId: publication.releaseRevisionId!,
        occurrenceId: selection.occurrenceId,
        ...(selection.bodyLanguage === undefined ? {} : { bodyLanguage: selection.bodyLanguage }),
        ...nativeBodyTarget(selection.body),
        documentPosition,
      },
    };
    // Capture the visible passage before a review can alter the viewport. A normal turn in
    // the same publication still saves in one step. Device reconciliation has its own review.
    if (
      !comparison &&
      value.state === 'saved' &&
      (value.resume.availability === 'unavailable' ||
        value.address.catalogueId !== publication.id ||
        value.address.publicationRevisionId !== publication.releaseRevisionId ||
        (value.address.occurrenceId === selection.occurrenceId && !sameChapter) ||
        (value.address.documentPosition && !documentPosition) ||
        (fromChapterStart &&
          value.address.documentPosition &&
          (!sameChapter || !sameCheckpointPosition(value.address.documentPosition, documentPosition))))
    ) {
      // Capture only visible, admitted prose before the dialog makes the article inert.
      const replacement = {
        command,
        savedExcerpt:
          sameChapter && value.address.documentPosition
            ? (position.passageText?.(value.address.documentPosition) ?? null)
            : null,
        nextExcerpt: documentPosition ? (position.passageText?.(documentPosition) ?? null) : null,
      };
      setReading((previous) => (previous === reading ? { ...previous, replacement } : previous));
      return;
    }
    start(command, { kind: 'save', title: page.title });
  };
  const clear = () => {
    if (value?.state !== 'saved') return;
    start(
      { kind: 'clear', subjectId, expectedRevision: value.revision },
      {
        kind: 'clear',
        title: value.resume.availability === 'available' ? value.resume.title : null,
      },
    );
  };
  const describe = (
    title: string,
    address: CheckpointAddress,
    language = address.bodyLanguage,
    excerpt?: string | null,
  ) => {
    const { catalogueId: catalogue, publicationRevisionId: release, occurrenceId } = address;
    const other =
      release !== page.address.publication.releaseRevisionId &&
      release !== page.currentReleaseRevisionId &&
      page.address.publication.releaseRevisionId !== page.currentReleaseRevisionId;
    const version =
      catalogue !== page.address.publication.id || other
        ? m.book_reader_other_publication({}, options)
        : !page.currentReleaseRevisionId
          ? null
          : page.currentReleaseRevisionId === release
            ? m.book_reader_current_publication({}, options)
            : m.book_reader_earlier_published_version({}, options);
    const languageLabel = language && (languageName(language, locale) ?? language);
    let destination: CheckpointDestination | null = null;
    if (page.kind === 'chapter' && !sameChapter) {
      if (catalogue !== page.address.publication.id || release !== page.address.publication.releaseRevisionId) {
        destination = { kind: 'publication', cue: version ?? m.book_reader_other_publication({}, options) };
      } else if (occurrenceId === page.address.selection.occurrenceId) {
        destination = { kind: 'body', cue: languageLabel || title };
      } else if (chapterHeading(title) !== chapterHeading(page.title)) {
        destination = { kind: 'heading', cue: chapterHeading(title) };
      } else {
        // Only an admitted neighbour can establish direction. A title or body can recur.
        const cue =
          page.previous.state === 'available' && page.previous.address.selection.occurrenceId === occurrenceId
            ? m.book_reader_previous({}, options)
            : page.next.state === 'available' && page.next.address.selection.occurrenceId === occurrenceId
              ? m.book_reader_next({}, options)
              : m.book_reader_checkpoint_other_chapter({}, options);
        destination = { kind: 'relative', cue };
      }
    }
    // A title can identify several rows in one part or recur in another publication.
    const differentRelease =
      catalogue !== page.address.publication.id || release !== page.address.publication.releaseRevisionId;
    const ambiguousRow =
      page.kind === 'contents' &&
      page.rows.some((row) => row.title === title && (row.occurrenceId !== occurrenceId || differentRelease));
    const entry =
      (catalogue !== page.address.publication.id || ambiguousRow) &&
      value?.state === 'saved' &&
      value.resume.availability === 'available' &&
      value.resume.position !== undefined &&
      m.literary_edition_chapters_entry({ number: value.resume.position + 1 }, options);
    const replacingCatalogue =
      value?.state === 'saved' && value.address.catalogueId !== catalogue && catalogue === page.address.publication.id;
    const identity = [
      entry,
      destination?.kind === 'relative' && destination.cue,
      replacingCatalogue ? page.publicationTitle : version,
      languageLabel,
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      destination,
      ...(ambiguousRow && entry && { contentsCue: differentRelease && version ? entry + ' · ' + version : entry }),
      description: identity ? title + ' · ' + identity : title,
      details: (
        <div className="grid min-w-0 gap-1 text-sm wrap-anywhere">
          <bdi lang={language} className="font-medium">
            {title}
          </bdi>
          {identity && <span className="text-muted-foreground">{identity}</span>}
          {excerpt && <bdi lang={language}>{excerpt}</bdi>}
        </div>
      ),
    };
  };
  const resume =
    value?.state === 'saved' && value.resume.availability === 'available'
      ? {
          href: withBookCatalogueReturn(
            hostedBookHref(value.address.catalogueId, locale, {
              subject: subjectId,
              release: value.address.publicationRevisionId,
              occurrence: value.address.occurrenceId,
              ...(value.address.bodyLanguage === undefined ? {} : { bodyLanguage: value.address.bodyLanguage }),
              ...bodySearch(checkpointBody(value.address)),
              ...hostedBookLanguageSearch(page.address, value.address.catalogueId),
              view: 'chapter',
              workReturn,
            }),
            catalogueReturn ?? null,
          ),
          reveal: (keyboard: boolean) =>
            !comparison &&
            sameChapter &&
            !!value.address.documentPosition &&
            position.reveal(value.address.documentPosition, controls.current, { focus: keyboard }),
          title: value.resume.title,
          ...describe(
            value.resume.title,
            value.address,
            value.address.bodyLanguage ?? value.resume.canonicalLanguage,
            reading.replacement?.savedExcerpt,
          ),
        }
      : null;
  const keepServer = async (discard: (signal: AbortSignal) => Promise<boolean>) => {
    if (blocked || !owner.current() || owner.read || owner.write || reading.choice !== 'server') return;
    const request = {};
    owner.write = request;
    setReading((previous) => (previous === reading ? { ...previous, keepingServer: true } : previous));
    try {
      const removed = await discard(owner.controller.signal);
      if (!owner.current() || owner.write !== request) return;
      if (!removed) {
        owner.write = null;
        void read(owner, false);
        return;
      }
      setReading((previous) =>
        previous?.owner === owner
          ? { ...previous, device: { state: 'ready', position: null }, choice: null }
          : previous,
      );
      if (resume && value?.state === 'saved' && !matchesResolvedCheckpoint(value, page)) {
        navigate?.(resume.href);
      }
    } catch {
      if (owner.current() && owner.write === request)
        setReading((previous) =>
          previous?.owner === owner ? { ...previous, device: { state: 'unavailable' }, choice: null } : previous,
        );
    } finally {
      if (owner.write === request) owner.write = null;
      if (owner.current())
        setReading((previous) => (previous?.owner === owner ? { ...previous, keepingServer: false } : previous));
    }
  };
  const command = outcome?.intent.request.data.command;
  const statusMessage = () => {
    switch (outcome?.state) {
      case 'sending':
        return outcome.intent.context.kind === 'save'
          ? m.book_reader_checkpoint_saving({}, options)
          : m.book_reader_checkpoint_clearing({}, options);
      case 'saved':
        return command?.kind === 'save' && !command.address.documentPosition
          ? m.book_reader_checkpoint_chapter_only({}, options)
          : m.book_reader_checkpoint_saved({}, options);
      case 'cleared':
        return m.book_reader_checkpoint_cleared({}, options);
      case 'uncertain':
        return m.book_reader_checkpoint_uncertain({}, options);
      case 'retry':
        return m.book_reader_checkpoint_retryable({}, options);
      case 'applied':
        return m.book_reader_checkpoint_applied({}, options);
      case 'conflict':
      case 'changed':
        return m.book_reader_changed({}, options);
    }
    if (!observation) return m.book_reader_loading({}, options);
    if (observation.access) return null;
    if (observation.state !== 'ready') return m.book_reader_checkpoint_unavailable({}, options);
    return value?.state === 'none' ? m.book_reader_checkpoint_none({}, options) : null;
  };
  const message =
    [
      observation?.access === 'closed' && m.platform_closed_message({}, options),
      observation?.access === 'denied' && m.book_reader_checkpoint_denied({}, options),
      statusMessage(),
      waiting &&
        reading.retryAt &&
        m.route_retry_after({ seconds: Math.max(1, Math.ceil((reading.retryAt - Date.now()) / 1000)) }, options),
    ]
      .filter(Boolean)
      .join(' ') || null;
  const context =
    outcome &&
    (outcome.state === 'sending' || outcome.state === 'uncertain' || outcome.state === 'retry' || needsRecovery)
      ? outcome.intent.context
      : null;
  const originalAction =
    context?.kind === 'save'
      ? m.book_reader_checkpoint_intent_save({ chapter: context.title }, options)
      : context?.kind === 'clear'
        ? context.title === null || observation?.state !== 'ready'
          ? m.book_reader_checkpoint_intent_clear_withheld({}, options)
          : m.book_reader_checkpoint_intent_clear({ chapter: context.title }, options)
        : null;
  const observed =
    context && resume
      ? m.book_reader_checkpoint_observed_saved({ chapter: resume.title }, options)
      : context && value?.state === 'none'
        ? m.book_reader_checkpoint_observed_none({}, options)
        : null;
  const replay = owner.intent
    ? {
        kind: owner.intent.request.data.command.kind,
        run: () => {
          if (owner.intent) void send(owner.intent);
        },
      }
    : undefined;
  const retry =
    observation && (observation.state !== 'ready' || deviceUnavailable) && !owner.intent && !needsRecovery
      ? () => void read(owner, true)
      : undefined;
  const recoverCurrent = needsRecovery
    ? () => {
        if (owner.current()) reload();
      }
    : undefined;
  const discard = reading.device?.state === 'ready' ? reading.device.discard : undefined;
  const positionReview =
    comparison && page.kind === 'chapter' ? (
      <DeviceCheckpointReview
        locale={locale}
        chapterTitle={page.title}
        server={comparison.value}
        choice={reading.choice}
        deviceLocated={position.hasAnchor(comparison.device)}
        blocked={blocked}
        choose={(choice) => {
          if (blocked || !owner.current()) return;
          if (choice === 'device' && !position.reveal(comparison.device, controls.current)) return;
          const server = comparison.value;
          if (
            choice === 'server' &&
            server.state === 'saved' &&
            server.address.documentPosition &&
            matchesResolvedCheckpoint(server, page)
          ) {
            position.reveal(server.address.documentPosition, controls.current);
          }
          setReading((previous) => (previous === reading ? { ...previous, choice } : previous));
        }}
        save={save}
        keep={discard ? () => void keepServer(discard) : undefined}
      />
    ) : deviceUnavailable && observation?.state === 'ready' ? (
      <p className="px-2 text-sm text-muted-foreground" role="status">
        {m.editor_preferences_device({}, options)} · {m.book_reader_checkpoint_unavailable({}, options)}
      </p>
    ) : null;

  const replacement = reading.replacement?.command;
  // Share the live observation with the chapter ending. Never start a second checkpoint owner.
  const updates =
    ending && page.kind === 'chapter' && value && !comparison && !needsRecovery && !owner.intent && !replacement
      ? createPortal(
          <>
            {value.state === 'saved' && !busy && canMarkChapter(value, subjectId, page) && (
              <Suspense fallback={null}>
                <ChapterReadMark
                  key={value.revision}
                  subjectId={subjectId}
                  viewer={viewer}
                  locale={locale}
                  address={page.address}
                  title={page.title}
                  isCurrent={owner.current}
                  refresh={reload}
                  verify={(signal) =>
                    verifyChapterMark(transport.read, { viewer, subjectId, locale }, value.revision, page, signal)
                  }
                />
              </Suspense>
            )}
            {page.next.state === 'end' &&
              (sameChapter && value.state === 'saved' ? (
                <Suspense fallback={null}>
                  <SavedChapterEnding
                    key={value.revision}
                    subjectId={subjectId}
                    viewer={viewer}
                    locale={locale}
                    language={page.address.selection.bodyLanguage}
                    revision={value.revision}
                    isCurrent={owner.current}
                    refresh={reload}
                    returnToList={returnToList}
                    navigate={navigate}
                  />
                </Suspense>
              ) : !blocked ? (
                <p className="text-sm text-muted-foreground">{m.library_serial_save({}, options)}</p>
              ) : null)}
          </>,
          ending,
        )
      : null;
  function reviewChanges() {
    if (
      !openChapter ||
      page.kind !== 'chapter' ||
      value?.state !== 'saved' ||
      busy ||
      blocked ||
      comparison ||
      replacement
    )
      return null;
    const chapter = checkpointPassageChapter(value);
    if (!chapter) return null;
    return (
      <ChapterChangeAction
        page={page}
        viewer={{ kind: 'session', subject: viewer }}
        locale={locale}
        current={owner.current}
        navigate={openChapter}
        chapter={chapter}
        boundary={{ kind: 'checkpoint', subjectId, revision: value.revision }}
      />
    );
  }
  return (
    <>
      {updates}
      <HostedBookCheckpointControls
        key={controlVisit.key}
        {...(replacement && value?.state === 'saved' && page.kind === 'chapter' && !comparison && !blocked
          ? {
              replacement: {
                next: describe(
                  page.title,
                  replacement.address,
                  replacement.address.bodyLanguage,
                  reading.replacement?.nextExcerpt,
                ).details,
                chapterOnly: !replacement.address.documentPosition,
                resolve: (accept: boolean) => {
                  if (!owner.current()) return;
                  setReading((previous) => (previous === reading ? { ...previous, replacement: null } : previous));
                  if (accept) start(replacement, { kind: 'save', title: page.title });
                },
              },
            }
          : {})}
        controlsRef={controls}
        locale={locale}
        chapter={page.kind === 'chapter'}
        message={message}
        passageSaved={outcome?.state === 'saved' && command?.kind === 'save' && !!command.address.documentPosition}
        saved={value?.state === 'saved'}
        withheld={withheldResume !== null}
        resume={resume}
        changes={reviewChanges()}
        navigate={navigate}
        publicContentsHref={withheldResume?.publicContentsHref}
        busy={busy}
        waiting={waiting}
        blocked={blocked}
        isCurrent={current}
        originalAction={originalAction}
        observed={observed}
        positionReview={positionReview}
        {...(value && page.kind === 'chapter' && !comparison ? { save } : {})}
        {...(value?.state === 'saved' && !comparison ? { clear } : {})}
        {...(replay ? { replay } : {})}
        {...(retry ? { retry } : {})}
        {...(recoverCurrent ? { recoverCurrent } : {})}
      />
    </>
  );
}
