import { PageContent } from '../../shell/page-content';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { useLibraryWorkspaceAdmission } from '../application';
import { PassageNotebookDownload } from '../passage-notebook/controls';
import { createExportJourney, type ExportJourney, type ExportJourneySnapshot } from './controller';
import type { ExportFileDelivery } from './contract';
import { ExportAction } from './controls';
import { ExportCoverage } from './coverage';
import { bindArchiveCustodyOwner } from './custody';
import { ArchiveRecoveryDestinations } from './destinations';
import { ExportDeparture } from './departure';
import { exportFailureLabel, exportTerminalLabel } from './meaning';
import { useLibraryExportPort } from './port';
import type { ExportNoteSelection } from './preview';
import { ExportProgress } from './progress';
import { ExportReady } from './ready';
import { LibraryReturnLink } from '../workspace/library-return-link';
import { ExportSignedOut, ExportTerminal, ExportUnavailable } from './states';
import { useExportVisit, type ExportVisit } from './visit';

function noticeText(notice: ExportJourneySnapshot['notice']): string | null {
  if (!notice) return null;
  if (notice.kind === 'unknown' && notice.command.kind === 'page') return m.library_export_page_interrupted();
  if (notice.kind === 'unknown')
    return notice.command.kind === 'cancel' ? m.library_export_cancel_uncertain() : m.library_export_uncertain();
  if (notice.kind === 'saved') return m.library_export_downloaded();
  if (notice.kind === 'bytes-lost') return m.library_export_bytes_lost();
  return exportFailureLabel(notice.kind, 'detail' in notice ? notice.detail : undefined);
}

function stageHeading(snap: ExportJourneySnapshot): string {
  if (snap.notice?.kind === 'unknown')
    return snap.notice.command.kind === 'page' ? m.library_export_paused() : m.library_export_confirm_heading();
  if (snap.notice?.kind === 'bytes-lost') return m.library_export_replay_heading();
  if (snap.stage === 'coverage') return m.library_export_review_heading();
  if (snap.stage === 'preparing') return m.library_export_preparing();
  if (snap.stage === 'capturing') return m.library_export_progress_heading();
  if (snap.stage === 'cancelling') return m.library_export_cancelling();
  if (snap.stage === 'save-failed') return m.library_export_save_heading();
  if (snap.stage === 'ready' || snap.stage === 'empty') return m.library_export_completed_heading();
  return m.library_export_stopped_heading();
}

function announcement(snap: ExportJourneySnapshot): string {
  const notice = noticeText(snap.notice);
  if (notice) return notice;
  if (snap.stage === 'coverage') return '';
  if (
    snap.busy &&
    !snap.savingNotes &&
    (snap.stage === 'ready' || snap.stage === 'empty' || snap.stage === 'save-failed')
  )
    return m.library_export_saving();
  if (snap.stage === 'preparing') return m.library_export_preparing();
  if (snap.stage === 'capturing') return m.library_export_progress({ records: snap.records, pages: snap.pages });
  if (snap.stage === 'cancelling') return m.library_export_cancelling();
  if (snap.stage === 'save-failed') return m.library_export_save_failed();
  if (snap.stage === 'ready') return m.library_export_ready();
  if (snap.stage === 'empty') return m.library_export_empty();
  if (snap.stage === 'conflict' || snap.stage === 'denied' || snap.stage === 'unavailable')
    return exportFailureLabel(snap.stage);
  return exportTerminalLabel(snap.stage);
}

/** An explicit action owns only its immediate render, never a later response. */
function useExportTransitionFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  const intent = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const revoke = () => {
      intent.current = null;
    };
    const moved = (event: FocusEvent) => {
      if (event.target !== intent.current) revoke();
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', revoke, true);
    document.addEventListener('keydown', revoke, true);
    return () => {
      revoke();
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', revoke, true);
      document.removeEventListener('keydown', revoke, true);
    };
  }, []);

  useLayoutEffect(() => {
    const source = intent.current;
    intent.current = null;
    if (!source) return;
    // A still-available control keeps its keyboard position (for example Download).
    if (source.isConnected && !source.disabled) return;
    const active = document.activeElement;
    if (active === source || active === document.body) heading.current?.focus({ preventScroll: true });
  });

  return {
    heading,
    begin(event: MouseEvent<HTMLButtonElement>) {
      intent.current =
        event.detail === 0 && document.activeElement === event.currentTarget ? event.currentTarget : null;
      // Scroll on activation, before replacing a tall Settings review with a short in-flight state.
      const task = heading.current?.parentElement;
      if (task && task.getBoundingClientRect().top < 80) task.scrollIntoView?.({ block: 'start' });
    },
  };
}

type ExportRuntime = { now?: () => number; deliver?: ExportFileDelivery };

export function PrivateLibraryExportPage({ visit, ...runtime }: { visit?: ExportVisit | null } & ExportRuntime) {
  useOperation('library_entry.list');
  if (visit === undefined) return <CurrentExportSession {...runtime} />;
  if (!visit) return <ExportSignedOut />;
  return <ExportSession key={`${visit.subject}:${visit.csrfToken}`} visit={visit} {...runtime} />;
}

function CurrentExportSession(runtime: ExportRuntime) {
  const visit = useExportVisit();
  if (!visit) return <ExportSignedOut />;
  return <ExportSession key={visit.key} visit={visit} {...runtime} />;
}

const exportOperations = [
  'library_export.create',
  'library_entry.list',
  'collection.list',
  'progress_session.list',
] as const;

export function SettingsLibraryExport({ accountId, csrfToken }: { accountId: string; csrfToken: string }) {
  const { value } = useLibraryWorkspaceAdmission(exportOperations);
  const visit = useExportVisit();
  if (!value.allowed.every(Boolean) || !visit || visit.subject !== accountId || visit.csrfToken !== csrfToken)
    return <p role="status">{m.library_export_unavailable()}</p>;
  return <ExportSession key={visit.key} visit={visit} embedded />;
}

function ExportSession({ visit, embedded, ...runtime }: { visit: ExportVisit; embedded?: boolean } & ExportRuntime) {
  const port = useLibraryExportPort(visit);
  const now = runtime.now ?? port.now ?? Date.now;
  const focus = useExportTransitionFocus();
  const publish = useRef<(snapshot: ExportJourneySnapshot) => void>(() => {});
  const journey = useRef<ExportJourney | null>(null);
  if (!journey.current) {
    journey.current = createExportJourney({
      now,
      ...(port.deliver ? { deliver: port.deliver } : {}),
      ...runtime,
      port,
      visit,
      onChange(current) {
        publish.current(current);
      },
    });
  }
  const [snap, setSnap] = useState<ExportJourneySnapshot>(() => journey.current!.snapshot());
  publish.current = setSnap;
  // StrictMode can reconnect this visit synchronously. Real departure still retires it before the next action.
  const attached = useRef(false);
  useLayoutEffect(() => {
    attached.current = true;
    return () => {
      attached.current = false;
      queueMicrotask(() => {
        if (!attached.current) journey.current?.retire();
      });
    };
  }, [visit]);
  // Paused and in-flight visits can also reach the capture deadline without another response.
  const deadline = snap.previousDisposition === snap.stage ? null : snap.expiresAt;
  useEffect(() => {
    if (!deadline) return;
    const current = journey.current!;
    const delay = Date.parse(deadline) - now();
    const timer = window.setTimeout(current.expire, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [deadline, now]);

  async function act(
    event: MouseEvent<HTMLButtonElement>,
    run: (current: ExportJourney) => Promise<ExportJourneySnapshot> | ExportJourneySnapshot,
  ) {
    focus.begin(event);
    setSnap(await run(journey.current!));
  }

  bindArchiveCustodyOwner(visit.subject);
  return (
    <ExportVisitView
      snapshot={snap}
      previewRecord={journey.current.previewRecord}
      noteSelection={{ owner: visit.subject, download: journey.current.downloadNotes }}
      headingRef={focus.heading}
      onAction={(event, action) => void act(event, (current) => current[action]())}
      onLeave={() => journey.current?.retire()}
      embedded={!!embedded}
      passageNotebook={embedded ? null : <PassageNotebookDownload visit={visit} />}
    />
  );
}

export type ExportVisitAction = 'capture' | 'cancel' | 'retryUnknown' | 'download' | 'replay' | 'restart';

/** The mounted visit and illustrative routed states share the same presentation. */
export function ExportVisitView({
  snapshot: snap,
  headingRef,
  previewRecord,
  noteSelection,
  onAction,
  onLeave,
  passageNotebook,
  embedded = false,
}: {
  snapshot: ExportJourneySnapshot;
  headingRef?: Ref<HTMLHeadingElement>;
  previewRecord?: ExportJourney['previewRecord'] | undefined;
  noteSelection?: ExportNoteSelection | undefined;
  onAction: (event: MouseEvent<HTMLButtonElement>, action: ExportVisitAction) => void;
  onLeave: () => void;
  passageNotebook?: ReactNode;
  embedded?: boolean;
}) {
  const headingId = useId();
  const locked = snap.notice?.kind === 'unknown';
  useLoadingFeedback(snap.busy);
  const complete = snap.stage === 'ready' || snap.stage === 'empty' || snap.stage === 'save-failed';
  const terminal =
    snap.stage === 'cancelled' ||
    snap.stage === 'stale' ||
    snap.stage === 'expired' ||
    snap.stage === 'conflict' ||
    snap.stage === 'limit' ||
    snap.stage === 'denied' ||
    snap.stage === 'unavailable'
      ? snap.stage
      : null;
  const text = noticeText(snap.notice);

  const Wrapper = embedded ? 'div' : PageContent;
  return (
    <Wrapper
      className={
        embedded
          ? '@container min-w-0 space-y-4 [overflow-wrap:anywhere]'
          : '@container mx-auto min-w-0 w-full max-w-4xl space-y-6 px-4 py-5 sm:py-7 [overflow-wrap:anywhere]'
      }
    >
      {!embedded && <PageHeading>{m.library_export_title()}</PageHeading>}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement(snap)}
      </p>
      <section aria-labelledby={headingId} className="scroll-mt-24 space-y-5">
        <h2
          ref={headingRef}
          id={headingId}
          tabIndex={-1}
          className={
            snap.stage === 'coverage' && !locked
              ? 'sr-only focus:not-sr-only focus:text-xl focus:font-semibold'
              : 'text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring'
          }
        >
          {stageHeading(snap)}
        </h2>
        {locked ? (
          <div className="space-y-3 border-l-2 border-primary pl-4" data-export-outcome="unknown">
            <p>{text}</p>
            <ExportAction type="button" disabled={snap.busy} onClick={(event) => onAction(event, 'retryUnknown')}>
              {m.library_export_retry_command()}
            </ExportAction>
          </div>
        ) : text && !complete && !terminal ? (
          <p>{text}</p>
        ) : null}
        {snap.stage === 'coverage' ? (
          <ExportCoverage
            busy={snap.busy}
            locked={locked}
            previousDisposition={snap.previousDisposition}
            onCapture={(event) => onAction(event, 'capture')}
          />
        ) : null}
        {snap.stage === 'preparing' && !locked ? <p>{m.library_export_preparing_help()}</p> : null}
        {snap.stage === 'capturing' ? (
          <ExportProgress
            records={snap.records}
            pages={snap.pages}
            paused={locked}
            onCancel={(event) => onAction(event, 'cancel')}
          />
        ) : null}
        {snap.stage === 'cancelling' && !locked ? <p>{m.library_export_cancelling_help()}</p> : null}
        {complete ? (
          snap.manifest ? (
            <ExportReady
              empty={snap.stage === 'empty' || snap.manifest.rows === 0}
              saveFailed={snap.stage === 'save-failed'}
              bytesLost={snap.notice?.kind === 'bytes-lost'}
              saved={snap.notice?.kind === 'saved'}
              savingNotes={snap.savingNotes}
              manifest={snap.manifest}
              previewRecord={snap.hasArtifact ? previewRecord : undefined}
              noteSelection={noteSelection}
              busy={snap.busy}
              onDownload={(event) => onAction(event, 'download')}
              onReplay={(event) => onAction(event, 'replay')}
            />
          ) : (
            <ExportTerminal stage="unavailable" />
          )
        ) : null}
        {terminal ? (
          <ExportTerminal stage={terminal} notice={text} onRestart={(event) => onAction(event, 'restart')} />
        ) : null}
      </section>
      {(!embedded || complete) && <ArchiveRecoveryDestinations current="export" />}
      {passageNotebook}
      {!embedded && !terminal ? <LibraryReturnLink /> : null}
      <ExportDeparture
        active={snap.stage !== 'coverage' && !terminal}
        locked={locked}
        completed={complete}
        onLeave={onLeave}
      />
    </Wrapper>
  );
}

export { ExportUnavailable };
