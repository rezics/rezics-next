import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { formatJournalDate, formatJournalAssessment } from '@rezics/progress';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { SubjectSlotEntry } from '../../subject-slot-contract';
import { audienceLabel, type RecordAudience } from '../../record-audience';
import type { ProgressSessionCore } from '../progress/progress-reads';
import type { ReadingPage, ReadingPort, Shelf } from './port';
import type { ReadingReceipt } from './server';
import type { Proposal, Selection } from './proposal';
import { FinishForm, SessionIdentity } from './form';

type Phase =
  | { kind: 'loading' | 'failed' | 'saving' }
  | { kind: 'choose'; page: ReadingPage; cursor: string | undefined }
  | { kind: 'edit'; selection: Selection; back: string | null | undefined }
  | { kind: 'receipt'; result: ReadingReceipt; proposal: Proposal; shelf?: SubjectSlotEntry | 'changed' | 'uncertain' };

type Props = {
  subjectId: string;
  port: ReadingPort;
  current: () => boolean;
  session?: ProgressSessionCore | undefined;
  canCreate: boolean;
  canChangeShelf: boolean;
  defaultAudience: RecordAudience;
  feedback?: (target: Pick<ProgressSessionCore, 'subjectId' | 'versionSubjectId' | 'versionSubject'>) => ReactNode;
  onResult: (result: { busy: boolean; attempted: boolean; retry?: boolean; entry?: SubjectSlotEntry }) => void;
};

export function ReadingReview({
  subjectId,
  port,
  current,
  session,
  canCreate,
  canChangeShelf,
  defaultAudience,
  feedback,
  onResult,
}: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const serial = useRef(0);
  const busy = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const locale = getLocale();
  useLayoutEffect(() => {
    if (phase.kind !== 'loading') panel.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    if (phase.kind !== 'receipt' || !phase.result.retryAt) return;
    const deadline = phase.result.retryAt;
    let timer: ReturnType<typeof setTimeout>;
    function checkDelay() {
      const remaining = deadline - Date.now();
      setWaiting(remaining > 0);
      if (remaining > 0) timer = setTimeout(checkDelay, Math.min(remaining, 60_000));
    }
    checkDelay();
    return () => clearTimeout(timer);
  }, [phase]);

  async function choose(row: ProgressSessionCore | null) {
    if (!current() || busy.current || (!row && !canCreate)) return;
    if (row && (row.state !== 'active' || row.subjectId !== subjectId)) {
      setPhase({ kind: 'failed' });
      return;
    }
    const request = ++serial.current;
    const back = phase.kind === 'choose' ? phase.cursor : null;
    setPhase({ kind: 'loading' });
    try {
      const [journal, entry] = await Promise.all([
        row && port.journal(row.id),
        canChangeShelf ? port.shelf().catch(() => null) : null,
      ]);
      if (!current() || request !== serial.current) return;
      setShelf(entry);
      setPhase({ kind: 'edit', back, selection: row && journal ? { session: row, journal } : null });
    } catch {
      if (current() && request === serial.current) setPhase({ kind: 'failed' });
    }
  }
  async function list(cursor?: string) {
    if (!current() || busy.current) return;
    if (session) return choose(session);
    const request = ++serial.current;
    setPhase({ kind: 'loading' });
    const page = await port.list(cursor).catch(() => null);
    if (!current() || request !== serial.current) return;
    if (!page) setPhase({ kind: 'failed' });
    else if (!cursor && !page.next && !page.sessions.length && canCreate) void choose(null);
    else setPhase({ kind: 'choose', page, cursor });
  }
  useEffect(() => {
    if (phase.kind !== 'receipt') void list();
    return () => {
      serial.current++;
    };
  }, [port]);

  // Keep the exact keys and original body. Once the reading verifies, only the shelf can be retried.
  async function save(proposal: Proposal, verified?: ReadingReceipt) {
    if (!current() || busy.current || waiting) return;
    const request = ++serial.current;
    busy.current = true;
    onResult({ busy: true, attempted: true });
    setPhase({ kind: 'saving' });
    const result: ReadingReceipt =
      verified ??
      (await port.finish(proposal.reading).catch(() => ({
        kind: 'uncertain' as const,
        step: 'complete' as const,
        sessionId: proposal.reading.existing?.sessionId ?? null,
      })));
    if (!current() || request !== serial.current) return;
    const saved =
      result.kind === 'verified' && proposal.shelf
        ? await port.change(proposal.shelf).catch(() => 'uncertain' as const)
        : undefined;
    if (!current() || request !== serial.current) return;
    busy.current = false;
    onResult({
      busy: false,
      attempted: true,
      retry: saved === 'uncertain' || result.kind === 'uncertain',
      ...(typeof saved === 'object' && { entry: saved }),
    });
    setPhase({ kind: 'receipt', result, proposal, ...(saved && { shelf: saved }) });
  }

  const link = 'ui-control inline-flex items-center font-medium text-destination underline underline-offset-4';
  const button = 'ui-control h-auto whitespace-normal';
  function receipt({ result, proposal, shelf: saved }: Extract<Phase, { kind: 'receipt' }>) {
    const { finishDate, reflection, assessment } = proposal.reading.journal;
    const success = result.kind === 'verified';
    const retry = result.kind === 'uncertain' || saved === 'uncertain';
    const year = finishDate.year;
    return (
      <>
        {success ? (
          <>
            <p role="status" className="font-medium">
              {m.reading_finish_saved()} · {formatJournalDate(finishDate)}
            </p>
            {result.count === undefined ? (
              <p>{m.library_diary_year_unavailable()}</p>
            ) : (
              <p>
                {m.library_diary_year_heading({ year })} · <strong>{result.count}</strong>
              </p>
            )}
            {typeof saved === 'object' ? (
              <p>
                {m.library_subject_state_saved({
                  state: shelf?.stateOptions?.find((item) => item.id === saved.state)?.label.text ?? saved.state,
                })}
                {saved.audience && ' · ' + audienceLabel(saved.audience)}
              </p>
            ) : saved ? (
              <p role="alert">{m.reading_finish_shelf_failed()}</p>
            ) : (
              <p>{m.reading_finish_unchanged()}</p>
            )}
          </>
        ) : (
          <div role="alert" className="grid gap-2">
            <p>
              {result.kind === 'changed'
                ? m.library_occurrence_conflict()
                : result.kind === 'uncertain'
                  ? m.library_occurrence_uncertain()
                  : m.library_progress_refused()}
            </p>
            {(result.step === 'journal' || result.step === 'verify') && <p>{m.reading_finish_partial()}</p>}
            <p>{m.reading_finish_unchanged()}</p>
          </div>
        )}
        {!success && (
          <NativeDisclosure label={m.library_journal_review()}>
            <p>
              {m.library_occurrence_finish_date()} · {formatJournalDate(finishDate)}
            </p>
            {assessment && (
              <p>
                {m.reading_finish_score()} · {formatJournalAssessment(assessment.units)}
              </p>
            )}
            {reflection && <p className="whitespace-pre-wrap">{reflection}</p>}
          </NativeDisclosure>
        )}
        {retry && proposal.shelf?.audience && (
          <p>
            {m.library_entry_review_proposed()} ·{' '}
            {shelf?.stateOptions?.find((item) => item.id === proposal.shelf?.state)?.label.text ?? proposal.shelf.state}
            {' · '}
            {audienceLabel(proposal.shelf.audience)}
          </p>
        )}
        {retry && (
          <>
            <p className="text-muted-foreground">{m.reading_finish_resume()}</p>
            <Button
              type="button"
              className={button}
              disabled={waiting}
              onClick={() => void save(proposal, success ? result : undefined)}
            >
              {m.library_occurrence_lifecycle_retry()}
              {waiting && result.retryAt && ' · ' + new Date(result.retryAt).toLocaleTimeString(locale)}
            </Button>
          </>
        )}
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {result.sessionId && (
            <a
              className={link}
              href={`/${locale}/library/progress/${encodeURIComponent(result.sessionId)}#reading-journal`}
            >
              {m.reading_finish_correct()}
            </a>
          )}
          {success ? (
            <a className={link} href={`/${locale}/library/insights?year=${year}`}>
              {m.library_insights_title()}
            </a>
          ) : (
            <a className={link} href={`/${locale}/library/history`}>
              {m.library_diary_heading()}
            </a>
          )}
          {typeof saved === 'string' && (
            <a className={link} href={`/${locale}/library/entries/${subjectId}`}>
              {m.library_entry_management_reading()}
            </a>
          )}
        </div>
        {success &&
          !retry &&
          feedback?.({
            subjectId: proposal.reading.subjectId,
            versionSubjectId: proposal.reading.versionSubjectId ?? null,
            versionSubject: proposal.versionSubject,
          })}
      </>
    );
  }
  return (
    <div ref={panel} tabIndex={-1} className="grid min-w-0 gap-3 pb-1 text-sm outline-none wrap-anywhere">
      {phase.kind === 'loading' && <p role="status">{m.library_occurrence_loading()}</p>}
      {phase.kind === 'saving' && <p role="status">{m.library_annotation_saving()}</p>}
      {phase.kind === 'failed' && (
        <>
          <p role="alert">{m.library_occurrence_unavailable()}</p>
          <Button type="button" className={button} onClick={() => void list()}>
            {m.library_progress_retry()}
          </Button>
        </>
      )}
      {phase.kind === 'choose' && (
        <>
          {canCreate && (
            <Button type="button" variant="outline" className={button} onClick={() => void choose(null)}>
              {m.reading_finish_new()}
            </Button>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{m.reading_finish_active()}</h3>
            {phase.page.next && (
              <Button type="button" variant="link" className="px-0" onClick={() => void list(phase.page.next!)}>
                {m.library_diary_next()}
              </Button>
            )}
          </div>
          {phase.page.sessions.length === 0 && <p>{m.library_progress_discovery_empty_filtered()}</p>}
          {phase.page.sessions.map((row) => (
            <div key={row.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-3">
              <SessionIdentity session={row} />
              <Button
                type="button"
                className={button}
                variant="outline"
                disabled={!row.allowedActions?.complete.allowed || !row.allowedActions.open.allowed}
                onClick={() => void choose(row)}
              >
                {m.library_progress_review()}
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {phase.cursor && (
              <Button type="button" variant="outline" onClick={() => void list()}>
                {m.library_entries_first_page()}
              </Button>
            )}
            {phase.page.next && (
              <Button type="button" variant="outline" onClick={() => void list(phase.page.next!)}>
                {m.library_diary_next()}
              </Button>
            )}
          </div>
        </>
      )}
      {phase.kind === 'edit' && (
        <FinishForm
          subjectId={subjectId}
          selection={phase.selection}
          shelf={shelf}
          defaultAudience={defaultAudience}
          submit={(proposal) => void save(proposal)}
          back={phase.back !== null ? () => void list(phase.back ?? undefined) : undefined}
        />
      )}
      {phase.kind === 'receipt' && receipt(phase)}
    </div>
  );
}
