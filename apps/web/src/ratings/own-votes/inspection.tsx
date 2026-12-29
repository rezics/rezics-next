import { ChevronDown } from 'lucide-react';
import { ActivityTime } from '@rezics/ui/relative-time';
import { identityPeers } from '@rezics/ui/short-identifier';
import { meaningExcerpt } from '../question-presentation';
import { voteReferences } from '../vote-references';
import { audienceLabel } from '../../library/record-audience';
import { OwnRatingReviews } from '../../threads/own-rating-reviews';
import { useId, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import type { OwnVoteEntry } from './types';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { ownVoteChangedAt, ownVoteValue, ownVoteSubjectLabel } from './presentation';
import { votePairKey } from './inventory';
import { ownVoteControls } from './intent';
import { OwnVoteQuestion, OwnVoteSubject, FullVoteText, type OwnVoteReferences } from './question';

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
  selectedEditor: (references: OwnVoteReferences, describedBy: string) => ReactNode;
}) {
  const id = useId();
  if (entries.length === 0) return null;
  const byRow = voteReferences(
    entries.map((entry) => ({
      subjectId: entry.targetId,
      title: ownVoteSubjectLabel(entry, locale),
      questionId: entry.questionId,
      caption: entry.question.label,
    })),
  );
  const realms = identityPeers(
    entries.flatMap(({ question, realmTitle }) =>
      question.realmId ? [{ id: question.realmId, title: meaningExcerpt(realmTitle ?? '') }] : [],
    ),
    (realm) => realm.id,
    (realm) => [realm.title],
  );
  return (
    <ol className="@container/ratings min-w-0 divide-y border-y" aria-label={m.library_my_ratings_heading()}>
      {entries.map((entry, index) => {
        const realmPeers = entry.question.realmId && realms.get(entry.question.realmId);
        const references = { ...byRow[index]!, ...(realmPeers && { realms: realmPeers }) };
        const { editable, canClear } = ownVoteControls(entry);
        const pair = votePairKey(entry);
        const selected = selectedPair === pair;
        const destination = subjectHref({ id: entry.subject.id, label: ownVoteSubjectLabel(entry, locale) }, locale);
        const changedAt = ownVoteChangedAt(entry, locale);
        const editorId = `${id}-${index}-editor`;
        const describedBy = [
          editorId + '-title',
          editorId + '-question',
          editorId + '-status',
          editorId + '-value',
        ].join(' ');
        return (
          <li
            key={pair}
            data-own-vote-pair={pair}
            data-own-vote-target={entry.targetId}
            data-own-vote-question={entry.questionId}
            data-selected={selected || undefined}
            className="min-w-0 space-y-2 py-4 [overflow-wrap:anywhere]"
          >
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-x-3 gap-y-1 @min-[34rem]/ratings:gap-x-6">
              <div className="col-span-full flex min-w-0 items-baseline justify-between gap-3 @min-[34rem]/ratings:contents">
                <div id={editorId + '-title'} className="col-start-1 min-w-0 leading-snug wrap-anywhere">
                  <OwnVoteSubject entry={entry} references={references} locale={locale} expanded={false}>
                    <h2 className="inline text-lg leading-snug font-semibold">
                      <Link
                        lang={entry.subject.label?.language ?? undefined}
                        className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                        to={destination.to}
                        params={destination.params}
                        onClick={() => onVisit?.(entry)}
                      >
                        {ownVoteSubjectLabel(entry, locale)}
                      </Link>
                    </h2>
                  </OwnVoteSubject>
                </div>
                <p
                  id={editorId + '-value'}
                  className="col-start-2 row-start-1 min-w-0 shrink-0 max-w-[50%] justify-self-end text-xl leading-tight font-semibold tabular-nums tracking-tight @min-[34rem]/ratings:row-span-3 @min-[34rem]/ratings:max-w-none"
                >
                  <span className="sr-only">{m.library_my_ratings_value()}: </span>
                  {ownVoteValue(entry, locale)}
                </p>
              </div>
              <p
                id={editorId + '-question'}
                className="col-span-full row-start-2 leading-snug wrap-anywhere @min-[34rem]/ratings:col-span-1"
              >
                <OwnVoteQuestion entry={entry} references={references} locale={locale} expanded={false} />
              </p>

              <div
                id={editorId + '-status'}
                className="col-span-full row-start-3 flex @min-[34rem]/ratings:col-span-1 min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm"
              >
                {entry.actions.state === 'retired' || entry.question.lifecycle?.state === 'retired' ? (
                  <span className="text-sm font-medium">{m.library_my_ratings_retired_label()}</span>
                ) : null}
                {!editable && canClear ? (
                  <span className="font-medium">{m.library_my_ratings_clear_only()}</span>
                ) : !editable ? (
                  <span className="text-sm font-medium">{m.library_my_ratings_read_only_label()}</span>
                ) : null}
                <span>{audienceLabel(entry.own.audience)}</span>
                {changedAt ? (
                  <span className="text-muted-foreground">
                    <span className="sr-only @min-[21rem]/ratings:not-sr-only">{m.library_my_ratings_changed()} </span>
                    {selected ? (
                      <time dateTime={entry.own.at}>{changedAt}</time>
                    ) : (
                      <ActivityTime value={entry.own.at} locale={locale} />
                    )}
                  </span>
                ) : null}
              </div>
            </div>
            <Button
              className="ui-control w-full justify-start gap-2 px-1"
              aria-describedby={describedBy}
              variant={selected ? 'secondary' : 'ghost'}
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
                const answer = panel?.querySelector<HTMLElement>('input:enabled, button[data-own-vote-edit]:enabled');
                (answer ?? panel?.querySelector<HTMLElement>('button:enabled, summary'))?.focus();
              }}
            >
              {editable ? m.library_my_ratings_inspect() : m.library_my_ratings_view()}
              <ChevronDown aria-hidden className={selected ? 'rotate-180' : ''} />
            </Button>
            {selected ? (
              <div id={editorId} className="mt-4" data-slot="own-vote-selected">
                <FullVoteText entry={entry} references={references} locale={locale} />
                {selectedEditor(references, describedBy)}
                <OwnRatingReviews subjectId={entry.targetId} questionId={entry.questionId} locale={locale} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
