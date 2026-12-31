import { ImportTarget } from '../personal-list-import/catalogue-target';
import { PreviewScope } from '../../threads/subject-boards/preview-scope';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ShellPathLink } from '../../shell/path-link';
import { ArchiveIntake } from '../private-export/archive-intake';
import { UPLOAD_BYTES } from './native';
import { ImportFileField } from '../../features/import-review/file-field';
import { useArchiveRouteLifetime } from '../recovery-lifetime';
import { useEffect, useReducer, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { localizeHref, getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import type { ProgressChoices } from '../activity/progress/progress-profile';
import { ArchiveRecoveryDeparture } from '../archive-collection-recovery/departure';
import { archiveFileFromCustody, bindArchiveCustodyOwner, completedArchiveFor } from '../private-export/custody';
import { ArchiveRecoveryDestinations } from '../private-export/destinations';
import { ProgressRecoveryJourney, type Snapshot } from './controller';
import { browserProgressRecoveryPort } from './port';
import { RecoveryReview, RecoveryResult, EvidenceDetails, progressModeLabel, progressStateLabel } from './review';

import { MappingPanel, Pager } from './mapping-panel';
import { ProgressWorkspace } from './progress-workspace';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

export { Pager };
export const action = 'ui-control shrink';
type Journey = ProgressRecoveryJourney<ProgressChoices>;
type View = Snapshot<ProgressChoices>;

export function ArchiveProgressRecoveryPage() {
  const scope = useArchiveRouteLifetime();
  const [failed, setFailed] = useState<typeof scope | null>(null);
  const [connectionAttempt, retry] = useState(0);
  const [, update] = useReducer((n) => n + 1, 0);
  const [owned, setJourney] = useState<{ scope: typeof scope; journey: Journey } | null>(null);
  const journey = owned?.scope === scope ? owned.journey : null;
  useEffect(() => {
    if (!scope.subject || !scope.csrfToken || !scope.current()) return;
    let active = true;
    let mounted: Journey | undefined;
    const current = () => active && scope.current();
    const stop = scope.onRetire(() => mounted?.dispose());
    void browserProgressRecoveryPort({ expectedReader: scope.subject, expectedCredential: scope.csrfToken }).then(
      (port) => {
        if (!current()) return;
        mounted = new ProgressRecoveryJourney(port, crypto.randomUUID(), current, update);
        setJourney({ scope, journey: mounted });
      },
      () => {
        if (current()) setFailed(scope);
      },
    );
    return () => {
      active = false;
      stop();
      mounted?.dispose();
    };
  }, [scope, connectionAttempt]);
  if (scope.current() && failed === scope)
    return (
      <div className="space-y-4 p-6">
        <PageHeading>{m.library_archive_progress_title()}</PageHeading>
        <p role="status">{m.library_archive_unavailable()}</p>
        <Button
          className="ui-control"
          variant="outline"
          onClick={() => {
            setFailed(null);
            retry((attempt) => attempt + 1);
          }}
        >
          {m.library_progress_retry()}
        </Button>
      </div>
    );
  const snap = journey?.snapshot();
  if (!scope.current() || !journey || !snap)
    return (
      <div className="p-6">
        <p role="status">{m.library_archive_progress_preparing()}</p>
      </div>
    );
  return <RecoveryJourney key={scope.address + scope.csrfToken} journey={journey} snap={snap} owner={scope.subject} />;
}

export function RecoveryJourney({ journey, snap, owner }: { journey: Journey; snap: View; owner: string | null }) {
  if (owner) bindArchiveCustodyOwner(owner);
  const completed = owner ? completedArchiveFor(owner) : null;
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const removalStatus = useRef<HTMLParagraphElement>(null);
  const removing = useRef(false);
  useEffect(() => {
    if (!removing.current || snap.busy) return;
    removing.current = false;
    if (document.activeElement === document.body) removalStatus.current?.focus();
  }, [snap.busy, snap.notice, snap.removing]);
  function remove() {
    setConfirmRemoval(false);
    removing.current = true;
    void journey.remove();
  }
  const planFocus = useRef<HTMLDivElement>(null);
  const opening = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const trigger = opening.current;
    if (!trigger || !snap.selected) return;
    opening.current = null;
    if (document.activeElement === trigger || document.activeElement === document.body) planFocus.current?.focus();
  }, [snap.selected, snap.application]);
  const resultFocus = useRef<HTMLDivElement>(null);
  const resultTrigger = useRef<HTMLButtonElement | null>(null);
  const submitted = snap.pendingApply || !!snap.application;
  useEffect(() => {
    const trigger = resultTrigger.current;
    if (!trigger || snap.busy) return;
    resultTrigger.current = null;
    if (document.activeElement === trigger || document.activeElement === document.body) {
      resultFocus.current?.focus();
    }
  }, [snap.busy, submitted, snap.result, snap.notice]);
  const [consent, setConsent] = useState('');
  useEffect(() => {
    if (!snap.review) setConsent('');
  }, [snap.review]);
  const locked = snap.busy || snap.pending;
  useLoadingFeedback(snap.busy);
  useEffect(() => {
    if (!snap.upload || snap.notice === 'expired') return;
    const timer = setTimeout(() => journey.expire(), Math.max(0, Date.parse(snap.upload.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [journey, snap.upload, snap.notice === 'expired']);
  const notices = {
    ready: m.library_archive_progress_ready,
    uncertain: snap.pending ? m.library_archive_progress_uncertain : m.av_uncertain,
    recoverable: m.library_archive_progress_recoverable,
    refused: m.library_archive_progress_refused,
    expired: m.library_archive_progress_expired,
    oversize: m.library_archive_progress_oversize,
    'file-read-failed': m.library_archive_recovery_upload_read_failed,
    cancelled: m.library_archive_progress_cancelled,
    removed: m.library_archive_progress_removed,
  };
  const retryable = snap.pending;
  const intake = !snap.upload ? (
    <section className="min-w-0 max-w-3xl space-y-4" aria-label={m.library_archive_progress_file()}>
      {snap.refusal ? <EvidenceDetails value={{ status: snap.refusal }} /> : null}
      {retryable ? (
        <Button variant="outline" className={action} disabled={snap.busy} onClick={() => void journey.retry()}>
          {m.library_archive_progress_retry()}
        </Button>
      ) : null}
      <div className="space-y-3">
        <ArchiveIntake
          source={snap.originalName !== null ? { originalName: snap.originalName } : completed}
          disabled={locked}
          tooLarge={snap.originalName === null && !!completed && completed.bytes.byteLength > UPLOAD_BYTES}
          onReuse={() => {
            if (snap.originalName !== null) void journey.adoptOriginal();
            else if (completed && completed.bytes.byteLength <= UPLOAD_BYTES)
              void journey.upload(archiveFileFromCustody(completed));
          }}
        >
          <ImportFileField
            label={m.library_archive_progress_file()}
            guidance={m.rw_portability_file_limit({ limit: UPLOAD_BYTES / 1024 / 1024 })}
            {...(snap.notice === 'oversize' || snap.notice === 'file-read-failed'
              ? { error: notices[snap.notice]() }
              : {})}
            accept="application/json,.json"
            disabled={locked}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void journey.upload(file);
            }}
          />
        </ArchiveIntake>
      </div>
    </section>
  ) : null;
  const sourceContext =
    snap.upload && !snap.removing ? (
      <section className="min-w-0 space-y-3" aria-label={m.library_archive_recovery_coverage_title()}>
        {!snap.cancelled && snap.notice !== 'expired' ? (
          <p className="text-sm text-muted-foreground">
            {m.library_archive_progress_expiry({
              at: new Date(snap.upload.expiresAt).toLocaleString(getLocale(), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </p>
        ) : null}
        <NativeDisclosure label={m.library_archive_recovery_coverage_title()}>
          <div className="space-y-3">
            <p>{m.library_archive_progress_holdings()}</p>
            {snap.holdings ? (
              <>
                <p>{m.library_archive_recovery_manifest_rows({ rows: snap.holdings.manifest.rows })}</p>
                <EvidenceDetails value={snap.holdings} />
                <Pager
                  next={snap.holdings.next}
                  disabled={locked}
                  section={m.library_archive_progress_holdings()}
                  pages={snap.pages?.holdings}
                  read={(after, pages) => void journey.page('holdings', after, pages)}
                />
              </>
            ) : snap.notice !== 'expired' ? (
              <Button
                variant="outline"
                className={action}
                disabled={locked}
                onClick={() => void journey.page('holdings')}
              >
                {m.library_archive_progress_inspect()}
              </Button>
            ) : null}
          </div>
        </NativeDisclosure>
      </section>
    ) : null;
  const occurrenceBrowser =
    snap.upload && !snap.removing && snap.notice !== 'expired' ? (
      <section className="min-w-0 space-y-3" aria-label={m.library_archive_progress_occurrences()}>
        <h2 className="text-xl font-semibold">{m.library_archive_progress_occurrences()}</h2>
        {!snap.occurrences ? (
          <Button variant="outline" className={action} disabled={locked} onClick={() => void journey.inspect()}>
            {m.library_archive_progress_inspect()}
          </Button>
        ) : (
          <>
            {!snap.occurrences.occurrences.length ? (
              <p>{m.library_archive_progress_empty()}</p>
            ) : (
              <ul role="list" className="min-w-0 divide-y divide-border">
                {snap.occurrences.occurrences.map(({ ordinal, evidence }) => (
                  <li className="min-w-0 space-y-2 py-3" key={ordinal}>
                    <p>
                      {m.library_archive_present_item({ number: ordinal + 1 })} · {progressStateLabel(evidence.state)}
                    </p>
                    <p className="text-sm">
                      {m.library_progress_started()} · <bdi dir="ltr">{evidence.started_at.slice(0, 10)}</bdi>
                    </p>
                    <p>
                      {progressModeLabel(evidence.mode)}
                      {evidence.mode === 'scalar_amount' ? (
                        <>
                          {' · '}
                          {evidence.amount ?? m.library_progress_measure_absent()} /{' '}
                          {evidence.total ?? m.library_progress_measure_absent()}
                        </>
                      ) : evidence.mode === 'cursor_position' ? (
                        <> · {evidence.position ?? evidence.locator ?? m.library_progress_measure_absent()}</>
                      ) : null}
                    </p>
                    {evidence.mode === 'completed_units' ? (
                      <div className="text-sm">
                        <p>
                          {m.library_archive_progress_local_count()}: {evidence.completed_unit_count}
                        </p>
                        <p>
                          {m.library_archive_progress_episode_count()}:{' '}
                          {evidence.episode_completed_count ?? m.library_archive_progress_count_unknown()}
                        </p>
                      </div>
                    ) : null}
                    <EvidenceDetails value={{ ordinal, evidence }} />
                    <Button
                      variant="outline"
                      className={action}
                      disabled={locked || snap.cancelled}
                      aria-pressed={!submitted && snap.selected?.session_id === evidence.session_id}
                      onClick={(event) => {
                        opening.current = event.currentTarget;
                        setConsent('');
                        void journey.select(evidence);
                      }}
                    >
                      {m.library_archive_progress_select()}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Pager
              next={snap.occurrences.next}
              disabled={locked}
              section={m.library_archive_progress_occurrences()}
              pages={snap.pages?.occurrences}
              read={(after, pages) => void journey.page('occurrences', after, pages)}
            />
          </>
        )}
      </section>
    ) : null;
  const plan =
    snap.selected && !snap.cancelled && !submitted ? (
      <div
        ref={planFocus}
        tabIndex={-1}
        role="region"
        aria-label={m.library_archive_progress_mapping()}
        className="min-w-0 scroll-mt-24 space-y-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <MappingPanel key={snap.selected.session_id} journey={journey} snap={snap} />
        {snap.review ? <RecoveryReview review={snap.review} operands={snap.operands!} /> : null}
      </div>
    ) : null;
  const applyAction =
    snap.review?.applicable && !submitted && !snap.cancelled ? (
      <div className="space-y-3 border-t pt-4">
        <label className="flex items-center gap-3">
          <NativeCheckbox
            checked={consent === snap.review.reviewId}
            disabled={locked}
            onChange={(event) => setConsent(event.target.checked ? snap.review!.reviewId : '')}
          />
          {m.library_archive_progress_consent()}
        </label>
        <Button
          className={action}
          disabled={locked || consent !== snap.review.reviewId}
          onClick={(event) => {
            resultTrigger.current = event.currentTarget;
            setConsent('');
            void journey.confirm(snap.review!.reviewId);
          }}
        >
          {m.library_archive_progress_confirm()}
        </Button>
      </div>
    ) : null;
  const restoredSession =
    !snap.pending && snap.result?.progressSession?.id ? (
      <section className="min-w-0" aria-label={m.library_archive_progress_open_session()}>
        <a
          className={buttonVariants({ variant: 'outline' })}
          target="_blank"
          rel="noopener noreferrer"
          href={localizeHref(`/library/progress/${snap.result.progressSession.id}`)}
        >
          {m.library_archive_progress_open_session()}
        </a>
        <p className="text-sm text-muted-foreground">{m.books_catalogue_new_tab()}</p>
      </section>
    ) : null;
  const operation =
    snap.upload && !snap.removing && (snap.refusal || retryable || applyAction || snap.application || snap.result) ? (
      <div
        ref={resultFocus}
        tabIndex={-1}
        className="min-w-0 scroll-mt-24 space-y-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {snap.refusal ? <EvidenceDetails value={{ status: snap.refusal }} /> : null}
        {retryable ? (
          <Button
            variant="outline"
            className={action}
            disabled={snap.busy}
            onClick={(event) => {
              if (snap.pendingApply) resultTrigger.current = event.currentTarget;
              void journey.retry();
            }}
          >
            {m.library_archive_progress_retry()}
          </Button>
        ) : null}
        {snap.review ? (
          <ImportTarget target={snap.result?.progressSession?.subjectId ?? snap.review.subjectId} />
        ) : null}
        {applyAction}
        <RecoveryResult application={snap.application} result={snap.result} pending={snap.pending} />
        {restoredSession}
        {snap.application && snap.review && !snap.pending ? (
          <Button variant="outline" className={action} disabled={locked} onClick={() => void journey.readResult()}>
            {m.library_archive_progress_readback()}
          </Button>
        ) : null}
        {submitted && snap.review && snap.operands ? (
          <NativeDisclosure label={m.library_archive_progress_review()}>
            <RecoveryReview review={snap.review} operands={snap.operands} />
          </NativeDisclosure>
        ) : null}
      </div>
    ) : null;
  const archiveActions = snap.upload ? (
    <section
      className="flex min-w-0 flex-wrap items-center gap-3 border-t border-border pt-4"
      aria-label={m.library_archive_progress_remove()}
    >
      <p className="basis-full text-sm">{m.library_archive_progress_accepted()}</p>
      {snap.removing ? (
        <Button variant="outline" className={action} disabled={locked} onClick={remove}>
          {m.library_archive_progress_retry_remove()}
        </Button>
      ) : (
        <AlertDialog open={confirmRemoval} onOpenChange={setConfirmRemoval}>
          <AlertDialogTrigger render={<Button variant="outline" className={action} disabled={locked} />}>
            {m.library_archive_progress_remove()}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.library_archive_progress_remove()}</AlertDialogTitle>
              <AlertDialogDescription>{m.library_archive_progress_remove_help()}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={action}>{m.action_cancel()}</AlertDialogCancel>
              <AlertDialogAction className={action} variant="destructive" disabled={locked} onClick={remove}>
                {m.library_archive_progress_remove()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {!snap.cancelled && snap.notice !== 'expired' && !snap.removing ? (
        <Button variant="outline" className={action} onClick={() => void journey.cancel()}>
          {m.library_archive_recovery_confirm_cancel()}
        </Button>
      ) : null}
      {snap.cancelled && !snap.removing ? (
        <Button variant="outline" className={action} disabled={locked} onClick={() => journey.restart()}>
          {m.library_archive_progress_restart()}
        </Button>
      ) : null}
    </section>
  ) : null;
  return (
    <div className="h-auto mx-auto w-full max-w-7xl space-y-6 px-4 py-6 [overflow-wrap:anywhere]">
      <PageHeading>{m.library_archive_progress_title()}</PageHeading>
      {!snap.upload ? <p className="max-w-prose">{m.library_archive_progress_intro()}</p> : null}
      <p role="status" aria-live="polite" ref={removalStatus} tabIndex={-1} className="scroll-mt-24">
        {snap.removing
          ? snap.busy
            ? m.library_archive_progress_removing()
            : m.library_archive_progress_remove_incomplete()
          : snap.notice === 'oversize' ||
              snap.notice === 'file-read-failed' ||
              (snap.notice === 'ready' && (!snap.upload || snap.selected || snap.application))
            ? null
            : notices[snap.notice]()}
      </p>
      {intake}
      {snap.upload ? (
        <PreviewScope identity={snap.upload.uploadId}>
          <ProgressWorkspace
            sourceContext={sourceContext}
            occurrenceBrowser={occurrenceBrowser}
            plan={plan}
            operation={operation}
            outcomeFirst={submitted || retryable}
            archiveActions={archiveActions}
          />
        </PreviewScope>
      ) : null}
      <ArchiveRecoveryDestinations current="progress" />
      <ShellPathLink
        path="/library"
        href={localizeHref('/library')}
        className={buttonVariants({ variant: 'link', className: action })}
      >
        {m.library_archive_return()}
      </ShellPathLink>
      <ArchiveRecoveryDeparture
        active={!!snap.upload || snap.pending}
        locked={snap.pending}
        busy={false}
        canCancel={false}
        onCancel={() => void journey.cancel()}
        onLeave={() => journey.retire()}
      />
    </div>
  );
}
