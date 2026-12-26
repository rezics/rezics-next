import { voteReferences, VoteReference, type VoteReferences } from '../vote-references';
import { OwnRatingReviews } from '../../threads/own-rating-reviews';
import { useId, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import type { OwnVoteEntry } from './types';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { ownVoteChangedAt, ownVoteScale, ownVoteValue, ownVoteSubjectLabel } from './presentation';
import { votePairKey } from './inventory';

/** One original pair per row, even when two summaries open the same merged Subject. */
export function OwnVotesInspection({
  entries,
  locale,
  selectedPair,
  disabled,
  onSelect,
  onVisit,
  selectedEditor,
}: {
  entries: readonly OwnVoteEntry[];
  locale: string;
  selectedPair: string | null;
  disabled: boolean;
  onSelect: (entry: OwnVoteEntry) => void;
  onVisit?: (entry: OwnVoteEntry) => void;
  selectedEditor: (references: VoteReferences) => ReactNode;
}) {
  const id = useId();
  if (entries.length === 0) return null;
  const references = voteReferences(
    entries.map((entry) => ({
      subjectId: entry.targetId,
      title: ownVoteSubjectLabel(entry, locale),
      questionId: entry.questionId,
      caption: entry.question.label,
    })),
  );
  return (
    <ol className="@container/ratings min-w-0 divide-y border-y" aria-label={m.library_my_ratings_heading()}>
      {entries.map((entry, index) => {
        const pair = votePairKey(entry);
        const selected = selectedPair === pair;
        const destination = subjectHref({ id: entry.subject.id, label: ownVoteSubjectLabel(entry, locale) }, locale);
        const changedAt = ownVoteChangedAt(entry, locale);
        const editorId = `${id}-${index}-editor`;
        return (
          <li
            key={pair}
            data-own-vote-pair={pair}
            data-own-vote-target={entry.targetId}
            data-own-vote-question={entry.questionId}
            data-selected={selected || undefined}
            className="min-w-0 space-y-4 py-4 [overflow-wrap:anywhere]"
          >
            <div className="grid min-w-0 gap-3 @min-[34rem]/ratings:grid-cols-[minmax(0,1fr)_minmax(0,auto)] @min-[34rem]/ratings:gap-x-6">
              <div className="min-w-0 space-y-1.5">
                <h2
                  id={editorId + '-title'}
                  lang={entry.subject.label?.language ?? undefined}
                  className="text-lg leading-snug font-semibold wrap-anywhere"
                >
                  <Link
                    className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    to={destination.to}
                    params={destination.params}
                    onClick={() => onVisit?.(entry)}
                  >
                    {ownVoteSubjectLabel(entry, locale)}
                  </Link>
                  <VoteReference references={references} subject={entry.targetId} locale={locale} />
                </h2>
                <p id={editorId + '-question'} className="leading-relaxed wrap-anywhere">
                  {entry.question.label}
                  <VoteReference references={references} question={entry.questionId} locale={locale} />
                </p>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p
                    id={editorId + '-value'}
                    className="min-w-0 text-xl leading-tight font-semibold tabular-nums tracking-tight"
                  >
                    <span className="sr-only">{m.library_my_ratings_value()}: </span>
                    {ownVoteValue(entry, locale)}
                  </p>

                  {!selected ? <p className="text-sm text-muted-foreground">{ownVoteScale(entry, locale)}</p> : null}
                  {entry.actions.state === 'retired' ? (
                    <span className="text-sm font-medium">{m.library_my_ratings_retired_label()}</span>
                  ) : entry.actions.state === 'unavailable' && entry.actions.reason === 'read_only' ? (
                    <span className="text-sm font-medium">{m.library_my_ratings_read_only_label()}</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                  <span>
                    {entry.own.audience === 'public' ? m.library_visibility_public() : m.library_visibility_private()}
                  </span>
                  {changedAt ? (
                    <span className="text-muted-foreground">
                      {m.library_my_ratings_changed()} <time dateTime={entry.own.at}>{changedAt}</time>
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center @min-[34rem]/ratings:justify-end">
                <Button
                  className="ui-control"
                  aria-describedby={editorId + '-title ' + editorId + '-question ' + editorId + '-value'}
                  variant={selected ? 'secondary' : 'outline'}
                  aria-pressed={selected}
                  aria-expanded={selected}
                  aria-controls={selected ? editorId : undefined}
                  disabled={disabled}
                  onClick={(event) => {
                    if (!selected) {
                      onSelect(entry);
                      return;
                    }
                    const panel = event.currentTarget.ownerDocument.getElementById(editorId);
                    panel?.querySelector<HTMLElement>('input:enabled, button:enabled, summary')?.focus();
                  }}
                >
                  {m.library_my_ratings_inspect()}
                </Button>
              </div>
            </div>
            {selected ? (
              <div id={editorId} className="mt-4" data-slot="own-vote-selected">
                {selectedEditor(references)}
                <OwnRatingReviews subjectId={entry.targetId} questionId={entry.questionId} locale={locale} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
