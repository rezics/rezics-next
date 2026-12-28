import { useLayoutEffect, useRef, useState } from 'react';
import { parseJournalDateText } from '@rezics/progress';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ImportAction as Button } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { useLibraryWorkspaceAdmission } from '../application';
import type { VndbVisit } from '../personal-list-import/visit';
import type { SourceEvidence, Receipt } from './progress-file';
import { useGoodreadsPort } from './port';
import { readReading, saveReading, type Reading, type Recovery, type Result } from './reading-session';

const operations = [
  'library_import_goodreads.preview',
  'progress_session.list',
  'progress_session.read',
  'progress_session_journal.read',
  'progress_session_journal.update',
] as const;
type Props = {
  item: Receipt;
  source: SourceEvidence;
  visit: VndbVisit;
  disabled: boolean;
  lock: (locked: boolean) => void;
};

export function ReadDate(props: Props) {
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const { source, item, visit } = props;
  const day = source.days.get(item.ordinal);
  if (day === undefined) return null;
  if (!day || !parseJournalDateText(day)?.day)
    return <p className="text-sm text-muted-foreground">{m.library_goodreads_date_incomplete()}</p>;
  const current = () =>
    visit.current() && store.read() === value && store.headers(visit.subject)?.['x-csrf-token'] === visit.csrfToken;
  if (value.subject !== visit.subject || !value.allowed.every(Boolean) || !current())
    return (
      <p className="text-sm">
        {m.library_goodreads_date_review({ day })} · {m.library_occurrence_unavailable()}
      </p>
    );
  return <DateDialog key={value.dispatch.join('-')} {...props} day={day} admitted={current} />;
}

type Phase = 'loading' | 'ready' | 'blocked' | 'empty' | 'multiple' | 'unavailable' | 'saving' | Result;

function notice(phase: Phase, reading?: Reading) {
  switch (phase) {
    case 'loading':
      return m.library_film_dates_loading();
    case 'saving':
      return m.library_annotation_saving();
    case 'uncertain':
      return m.library_goodreads_date_uncertain();
    case 'acknowledged':
      return m.library_goodreads_date_acknowledged();
    case 'verified':
      return m.library_journal_saved();
    case 'observed':
      return m.library_goodreads_date_present();
    case 'multiple':
      return m.library_goodreads_date_multiple();
    case 'empty':
      return m.library_progress_discovery_empty_filtered();
    case 'unavailable':
      return m.library_occurrence_unavailable();
    case 'changed':
      return m.library_occurrence_conflict();
    case 'blocked':
      return m.library_goodreads_date_blocked();
    case 'ready':
      return reading?.finish ? m.library_goodreads_date_present() : m.library_journal_reported_dates();
  }
}

function DateDialog({
  visit,
  item,
  source,
  disabled,
  day,
  admitted,
  lock,
}: Props & { day: string; admitted: () => boolean }) {
  const port = useGoodreadsPort();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState<Reading>();
  const [phase, setPhase] = useState<Phase>('loading');
  const pending = useRef<Recovery | null>(null);
  const live = useRef(false);
  const saving = useRef(false);
  const load = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (saving.current) lock(false);
    };
  }, [lock]);
  const current = () => live.current && admitted();
  const context = { port, item, source, visit, current };
  const retry = phase === 'uncertain' || phase === 'acknowledged';
  const busy = phase === 'saving' || phase === 'loading';
  const recorded = phase === 'verified' || phase === 'observed';
  const save = phase === 'ready' && reading && !reading.finish;
  const checkAgain = ['changed', 'blocked', 'multiple', 'empty', 'unavailable'].includes(phase);
  useLayoutEffect(() => {
    if (open && !busy) {
      if (phase === 'ready') heading.current?.focus();
      else actions.current?.querySelector('button')?.focus();
    }
  }, [phase, open, busy]);

  async function check() {
    if (!current() || saving.current) return;
    const request = ++load.current;
    pending.current = null;
    setReading(undefined);
    setPhase('loading');
    const active = () => load.current === request && current();
    const found = await readReading({ ...context, current: active }).catch(() => 'unavailable' as const);
    if (!active()) return;
    if (typeof found === 'string') {
      setPhase(found);
      return;
    }
    setReading(found);
    const conflict = !found.finish && found.start && (found.start.length !== 10 || found.start > day);
    setPhase(conflict ? 'blocked' : 'ready');
  }
  async function submit() {
    if (!current() || saving.current || !reading) return;
    if (save)
      pending.current = {
        review: reading,
        acknowledged: false,
        attempted: false,
        command: {
          sessionId: reading.id,
          key: crypto.randomUUID(),
          body: { revision: reading.journalRevision, finishDate: parseJournalDateText(day)! },
        },
      };
    if (!pending.current || (!save && !retry)) return;
    saving.current = true;
    lock(true);
    setPhase('saving');
    const outcome = await saveReading(context, pending.current);
    saving.current = false;
    if (live.current) lock(false);
    if (current()) setPhase(outcome);
  }
  function changeOpen(next: boolean) {
    if (saving.current) return;
    if (!next) load.current++;
    setOpen(next);
    if (next) void check();
  }
  const label = m.library_goodreads_date_review({ day });
  return (
    <Dialog
      open={open}
      onOpenChange={changeOpen}
      onOpenChangeComplete={(shown) => {
        // Reflow while the dialog is open can put its return target behind phone navigation.
        if (!shown && current()) trigger.current?.scrollIntoView({ block: 'nearest' });
      }}
    >
      <DialogTrigger
        ref={trigger}
        className="scroll-my-24"
        render={<Button type="button" variant="outline" disabled={disabled} />}
      >
        {label}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto p-4 wrap-anywhere sm:p-6"
      >
        <div className="space-y-1">
          <DialogTitle tabIndex={-1} ref={heading} className="outline-none">
            {label}
          </DialogTitle>
          <DialogDescription>
            {m.rwimportjump_position({ position: item.ordinal + 1 })} · <bdi>{item.title}</bdi>
          </DialogDescription>
        </div>
        <div className="space-y-1 text-sm">
          <p className="font-medium">
            <bdi>{item.edition.label}</bdi>
          </p>
          <div className="flex flex-wrap items-center gap-x-2">
            {m.content_edition_id()}{' '}
            <ResourceIdentifier label={m.content_edition_id()} value={item.targetId} preview={item.edition.preview} />
          </div>
        </div>
        {reading && phase !== 'changed' && (
          <div className="space-y-1 border-y py-3 text-sm tabular-nums">
            <div className="flex flex-wrap items-center gap-x-2">
              {m.library_progress_address_session()}{' '}
              <ResourceIdentifier label={m.library_progress_address_session()} value={reading.id} />
            </div>
            <p>
              {m.library_diary_recorded_completion()} ·{' '}
              <bdi>
                {new Intl.DateTimeFormat(getLocale(), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'UTC',
                }).format(new Date(reading.completedAt))}{' '}
                UTC
              </bdi>
            </p>
            {reading.start && (
              <p>
                {m.library_occurrence_start_date()} · {reading.start}
              </p>
            )}
            <p className="font-medium">
              {(retry || phase === 'saving') && <span>{m.library_journal_original_value()} · </span>}
              {m.library_occurrence_finish_date()} · {recorded ? day : reading.finish || m.library_journal_no_value()}
            </p>
          </div>
        )}
        <div role="status" className="text-sm">
          {notice(phase, reading)}
        </div>
        <div ref={actions} className="flex flex-wrap gap-2">
          {save || retry ? (
            <Button type="button" onClick={submit}>
              {save
                ? m.library_goodreads_date_save({ day })
                : phase === 'acknowledged'
                  ? m.library_goodreads_date_check()
                  : m.library_progress_measures_retry()}
            </Button>
          ) : null}
          {checkAgain && (
            <Button type="button" onClick={check}>
              {m.library_goodreads_date_check()}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={phase === 'saving'} onClick={() => changeOpen(false)}>
            {m.library_menu_back()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
