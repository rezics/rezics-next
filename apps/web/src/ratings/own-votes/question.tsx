import { grainLabel, meaningExcerpt } from '../question-presentation';
import { VoteReference, type VoteReferences } from '../vote-references';
import { ownVoteScale } from './presentation';
import type { OwnVoteEntry } from './types';

/** Use the same visible distinctions when inspecting a pair and confirming its removal. */
export function OwnVoteQuestion({
  entry,
  references,
  locale,
}: {
  entry: OwnVoteEntry;
  references: VoteReferences;
  locale: string;
}) {
  const { label, meaning, grain } = entry.question;
  return (
    <>
      <bdi>{label}</bdi>
      {references.questions && (
        <>
          {meaning && meaning !== label && <bdi className="mt-1 block text-sm">{meaningExcerpt(meaning)}</bdi>}
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
            <span>
              {grainLabel(grain)} · {ownVoteScale(entry, locale)}
            </span>
            <VoteReference references={references} question={entry.questionId} locale={locale} />
          </span>
        </>
      )}
    </>
  );
}
