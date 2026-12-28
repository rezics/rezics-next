import { useLayoutEffect, useRef, useState } from 'react';
import { parseJournalDateText } from '@rezics/progress';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ImportAction as Button } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { useLibraryWorkspaceAdmission } from '../application';
import type { VndbVisit } from '../personal-list-import/visit';
import { useGoodreadsPort } from './port';
import {
  readReading,
  saveReading,
  type DateSource,
  type Reading,
  type Receipt,
  type Recovery,
  type Result,
} from './reading-session';

const operations = [
  'library_import_goodreads.preview',
  'progress_session.list',
  'progress_session.read',
  'progress_session_journal.read',
  'progress_session_journal.update',
] as const;
type Props = {
  item: Receipt;
  source: DateSource;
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

type Phase = 'loading' | 'ready' | 'blocked' | 'saving' | Result;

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
  const working = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      lock(false);
    };
  }, [lock]);
  const current = () => live.current && admitted();
  const context = { port, item, source, visit, current };
  const retry = phase === 'uncertain' || phase === 'acknowledged';
  const busy = phase === 'saving' || phase === 'loading';
  const recorded = phase === 'verified' || phase === 'observed';
  const applicable =
    reading && !reading.finish && (!reading.start || (reading.start.length === 10 && reading.start <= day));
  const save = phase === 'ready' && applicable;
  useLayoutEffect(() => {
    if (open && !busy) {
      if (phase === 'ready') heading.current?.focus();
      else actions.current?.querySelector('button')?.focus();
    }
  }, [phase, open, busy]);

  async function check() {
    if (!current() || working.current) return;
    working.current = true;
    pending.current = null;
    setReading(undefined);
    setPhase('loading');
    const found = await readReading(context).catch(() => null);
    working.current = false;
    if (!current()) return;
    setReading(found ?? undefined);
    setPhase(found ? 'ready' : 'blocked');
  }
  async function submit() {
    if (!current() || working.current || !reading) return;
    if (save)
      pending.current = {
        review: reading,
        acknowledged: false,
        command: {
          sessionId: reading.id,
          key: crypto.randomUUID(),
          body: { revision: reading.journalRevision, finishDate: parseJournalDateText(day)! },
        },
      };
    if (!pending.current || (!save && !retry)) return;
    working.current = true;
    lock(true);
    setPhase('saving');
    const outcome = await saveReading(context, pending.current);
    working.current = false;
    lock(false);
    if (current()) setPhase(outcome);
  }
  function changeOpen(next: boolean) {
    if (working.current) return;
    setOpen(next);
    if (next) void check();
  }
  const label = m.library_goodreads_date_review({ day });
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" disabled={disabled} />}>{label}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto p-4 wrap-anywhere sm:p-6"
      >
        <div className="space-y-1">
          <DialogTitle tabIndex={-1} ref={heading}>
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
              {m.library_progress_state_completed()} · <bdi>{reading.completedAt}</bdi>
            </p>
            {reading.start && (
              <p>
                {m.library_occurrence_start_date()} · {reading.start}
              </p>
            )}
            <p className="font-medium">
              {m.library_occurrence_finish_date()} · {recorded ? day : reading.finish || m.library_journal_no_value()}
            </p>
          </div>
        )}
        <div role="status" className="text-sm">
          {phase === 'loading'
            ? m.library_film_dates_loading()
            : phase === 'saving'
              ? m.library_annotation_saving()
              : phase === 'uncertain'
                ? m.library_journal_draft_navigation_uncertain()
                : phase === 'acknowledged'
                  ? m.library_journal_draft_navigation_acknowledged()
                  : phase === 'verified'
                    ? m.library_journal_saved()
                    : phase === 'observed' || reading?.finish
                      ? m.library_goodreads_date_present()
                      : save
                        ? m.library_journal_reported_dates()
                        : m.library_goodreads_date_blocked()}
        </div>
        <div ref={actions} className="flex flex-wrap gap-2">
          {save || retry ? (
            <Button type="button" onClick={submit}>
              {save ? m.library_goodreads_date_save({ day }) : m.library_progress_retry()}
            </Button>
          ) : null}
          {(phase === 'changed' || phase === 'blocked') && (
            <Button type="button" onClick={check}>
              {m.library_goodreads_date_check()}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={() => changeOpen(false)}>
            {m.library_menu_back()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
