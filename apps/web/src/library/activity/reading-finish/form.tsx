import { formatJournalDate, MAX_JOURNAL_REFLECTION_BYTES, MAX_JOURNAL_REFLECTION_CHARACTERS } from '@rezics/progress';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { RecordAudienceField, audienceLabel, type RecordAudience } from '../../record-audience';
import { LibraryTitle } from '../../title';
import { ProgressChoice } from '../progress/progress-actions';
import { progressRecord } from '../progress/progress-label';
import type { ProgressSessionCore } from '../progress/progress-reads';
import type { Shelf } from './port';
import { initialDraft, propose, today, type Issue, type Proposal, type Selection } from './proposal';

export function SessionIdentity({ session }: { session: ProgressSessionCore }) {
  const locale = getLocale();
  const version = session.versionSubject;
  const started = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(session.startedAt),
  );
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <p className="font-medium">
        {progressRecord(session, locale).text} · {m.library_progress_started()}{' '}
        <time dateTime={session.startedAt}>{started}</time>
      </p>
      {session.versionSubjectId && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-muted-foreground">{m.library_diary_version_subject()} · </span>
          {version?.id === session.versionSubjectId ? (
            <LibraryTitle label={version.label} locale={locale} />
          ) : (
            m.library_diary_version_unavailable()
          )}
          <ResourceIdentifier value={session.versionSubjectId} label={m.library_diary_version_subject()} />
        </div>
      )}
      <div className="flex items-center gap-1 text-muted-foreground">
        {m.library_progress_address_session()}
        <ResourceIdentifier value={session.id} label={m.library_progress_address_session()} />
      </div>
    </div>
  );
}

export function FinishForm({
  subjectId,
  selection,
  shelf,
  defaultAudience,
  submit,
  back,
}: {
  subjectId: string;
  selection: Selection;
  shelf: Shelf | null;
  defaultAudience: RecordAudience;
  submit: (proposal: Proposal) => void;
  back?: (() => void) | undefined;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => initialDraft(selection, shelf, defaultAudience));
  const [issue, setIssue] = useState<Issue>();
  const [year = '', month = '', day = ''] = draft.date.split('-');
  const current = shelf?.entry;
  const audience = current?.audience ? ' · ' + audienceLabel(current.audience) : '';
  const shelfLabel = current ? (shelf?.entryStateLabel ?? current.state) + audience : m.library_entry_review_absent();
  const state = shelf?.stateOptions?.find((option) => option.id === draft.state);
  const changing = state && (state.id !== current?.state || current?.audience !== draft.audience);
  function edit(change: Partial<typeof draft>) {
    setIssue(undefined);
    setDraft({ ...draft, ...change });
  }
  return (
    <div className="grid min-w-0 gap-4 pb-2 text-sm wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 border-b pb-3">
        {selection ? <SessionIdentity session={selection.session} /> : <p>{m.reading_finish_new()}</p>}
        {back && (
          <Button type="button" variant="link" className="px-0" onClick={back}>
            {m.library_menu_back()}
          </Button>
        )}
      </div>
      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-1 font-medium">{m.library_occurrence_finish_date()}</legend>
        {selection?.journal.startDate && (
          <p className="text-muted-foreground">
            {m.library_occurrence_start_date()} · {formatJournalDate(selection.journal.startDate)}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          {[m.correction_year(), m.correction_month(), m.correction_day()].map((label, i) => (
            <label key={label} className={i === 0 ? 'grid min-w-20 flex-[1.3] gap-1' : 'grid min-w-14 flex-1 gap-1'}>
              <span className="text-xs text-muted-foreground">{label}</span>
              <Input
                id={id + '-date-' + i}
                inputMode="numeric"
                className="ui-control tabular-nums"
                maxLength={i === 0 ? 4 : 2}
                autoComplete="off"
                value={[year, month, day][i]}
                aria-invalid={issue === 'date'}
                onChange={(event) => {
                  if (!/^[0-9]*$/.test(event.target.value)) return;
                  const parts = [year, month, day];
                  parts[i] = event.target.value;
                  edit({ date: parts.join('-') });
                }}
              />
            </label>
          ))}
          <Button type="button" variant="outline" className="ui-control" onClick={() => edit({ date: today() })}>
            {m.notes_daily_today()}
          </Button>
        </div>
        {issue === 'date' ? (
          <p role="alert" className="text-destructive">
            {m.library_occurrence_date_invalid()}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{m.reading_finish_precision()}</p>
        )}
      </fieldset>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3">
        <label className="grid gap-1.5 font-medium">
          {m.library_occurrence_reflection()}
          <Textarea
            value={draft.reflection}
            aria-invalid={issue === 'reflection'}
            onChange={(event) => edit({ reflection: event.target.value })}
            className="min-h-16 font-normal"
            placeholder={m.library_journal_reflection_placeholder()}
          />
        </label>
        <label className="grid gap-1.5 font-medium">
          {m.reading_finish_score()}
          <Input
            inputMode="decimal"
            placeholder="0 – 10"
            value={draft.score}
            aria-invalid={issue === 'score'}
            onChange={(event) => edit({ score: event.target.value })}
            className="ui-control font-normal"
          />
        </label>
      </div>
      {issue === 'reflection' && (
        <p role="alert" className="text-destructive">
          {draft.reflection
            ? m.library_journal_reflection_limit({
                characters: MAX_JOURNAL_REFLECTION_CHARACTERS,
                bytes: MAX_JOURNAL_REFLECTION_BYTES,
              })
            : m.reading_finish_remove()}
        </p>
      )}
      {issue === 'score' && (
        <p role="alert" className="text-destructive">
          {draft.score ? m.reading_finish_scale() : m.reading_finish_remove()}
        </p>
      )}
      <div className="grid gap-2 border-t pt-3">
        {shelf?.stateOptions?.length ? (
          <>
            <ProgressChoice
              label={m.library_subject_entry()}
              options={[
                { value: '', label: m.reading_finish_keep({ state: shelfLabel }) },
                ...shelf.stateOptions.map((option) => ({ value: option.id, label: option.label.text })),
              ]}
              value={draft.state}
              onValueChange={(state) => edit({ state })}
            />
            {state && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {m.library_subject_entry_visibility()}
                <RecordAudienceField value={draft.audience} onChange={(audience) => edit({ audience })} />
              </div>
            )}
          </>
        ) : (
          <p>{m.reading_finish_unchanged()}</p>
        )}
        {issue === 'shelf' && <p role="alert">{m.library_conflict()}</p>}
        <p className="text-xs text-muted-foreground">
          {changing && draft.audience === 'public' ? m.reading_finish_public() : m.reading_finish_private()}
        </p>
      </div>
      <Button
        type="button"
        className="ui-control h-auto whitespace-normal"
        onClick={() => {
          const date = [
            year,
            ...(month || day ? [month.padStart(2, '0')] : []),
            ...(day ? [day.padStart(2, '0')] : []),
          ].join('-');
          const result = propose(subjectId, selection, shelf, { ...draft, date, score: draft.score.replace(',', '.') });
          if (typeof result === 'string') setIssue(result);
          else submit(result);
        }}
      >
        {changing && draft.audience === 'public' ? m.reading_finish_publish() : m.reading_finish_save()}
      </Button>
    </div>
  );
}
