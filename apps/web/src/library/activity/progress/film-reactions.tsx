import { useLayoutEffect, useRef, useState } from 'react';
import { formatJournalAssessment, formatJournalDate, type ProgressSessionJournal } from '@rezics/progress';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';

type Selection = { id: string; journalRevision: number; date: string };
type Reaction = Pick<ProgressSessionJournal, 'assessment' | 'reflection' | 'revision'> & { date: string };
type Pair = (Reaction | null)[];
type Reader = {
  choices: Selection[];
  source: object;
  readPair: (signal: AbortSignal) => Promise<(ProgressSessionJournal | null)[]>;
};

function ReactionText({ selected, reaction }: { selected: Selection; reaction: Reaction | null }) {
  if (!reaction) return <p className="py-2 text-muted-foreground">{m.library_occurrence_unavailable()}</p>;
  const { assessment, reflection, date, revision } = reaction;
  const units = assessment?.units;
  const supported =
    assessment?.meaningRevision === 1 && (units === null || (Number.isInteger(units) && units >= 0 && units <= 20));
  return (
    <div className="space-y-1 pt-2">
      {revision > selected.journalRevision && <p className="text-muted-foreground">{m.library_film_notes_changed()}</p>}
      {date !== selected.date && <p className="font-medium">{m.library_film_notes_date({ date })}</p>}
      <p className="font-medium tabular-nums">
        {!supported
          ? m.library_occurrence_assessment_unavailable()
          : units === null
            ? m.library_diary_assessment_cleared()
            : m.library_film_notes_score({ value: formatJournalAssessment(units) })}
      </p>
      {reflection === null ? (
        <p className="text-muted-foreground">{m.library_film_notes_none()}</p>
      ) : reflection === '' ? (
        <p className="text-muted-foreground">{m.library_journal_empty_text()}</p>
      ) : (
        <p dir="auto" className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] [unicode-bidi:plaintext]">
          {reflection}
        </p>
      )}
    </div>
  );
}

// Private text belongs only to this mounted pair. The paging handoff never receives it.
export function useViewingReactions(reader: Reader | null) {
  const [first, second] = reader?.choices ?? [];
  const [pair, setPair] = useState<Pair | 'loading' | null>(null);
  const pending = useRef<AbortController | null>(null);
  const revisions = useRef<number[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    setPair(null);
    revisions.current = [];
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [first, second, reader?.source]);

  function hide() {
    pending.current?.abort();
    pending.current = null;
    setPair(null);
    trigger.current?.focus();
  }
  async function compare() {
    if (!reader || !first || !second || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    // Make room for both readings while the reader is still at the control.
    trigger.current?.scrollIntoView({ block: 'start' });
    setPair('loading');
    try {
      const journals = await reader.readPair(request.signal);
      if (request.signal.aborted) return;
      setPair(
        [first, second].map((choice, index) => {
          const journal = journals[index];
          if (
            !journal ||
            journal.sessionId !== choice.id ||
            !Number.isSafeInteger(journal.revision) ||
            journal.revision < (revisions.current[index] ?? choice.journalRevision)
          )
            return null;
          const date = formatJournalDate(journal.finishDate) || m.library_diary_reported_not_reported();
          if (journal.revision === choice.journalRevision && date !== choice.date) return null;
          revisions.current[index] = journal.revision;
          const { assessment, reflection, revision } = journal;
          return { assessment, reflection, revision, date };
        }),
      );
    } catch {
      if (!request.signal.aborted) setPair([null, null]);
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }
  return {
    controls: first && second && (
      <div className="flex flex-wrap items-center gap-x-3">
        <Button
          ref={trigger}
          className="ui-control scroll-mt-32 sm:scroll-mt-60"
          variant="outline"
          onClick={pair === 'loading' ? hide : compare}
        >
          {pair === 'loading'
            ? m.library_progress_cancel()
            : pair
              ? m.library_film_notes_refresh()
              : m.library_film_notes_compare()}
        </Button>
        {pair === 'loading' && (
          <span className="text-sm" role="status">
            {m.library_occurrence_loading()}
          </span>
        )}
        {Array.isArray(pair) && (
          <Button variant="ghost" className="ui-control" onClick={hide}>
            {m.library_film_notes_hide()}
          </Button>
        )}
      </div>
    ),
    render: (choice: Selection, index: number) =>
      Array.isArray(pair) ? <ReactionText selected={choice} reaction={pair[index] ?? null} /> : null,
  };
}
