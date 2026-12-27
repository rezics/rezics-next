import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { grainLabel, meaningExcerpt } from '../question-presentation';
import type { VoteReferences } from '../vote-references';
import { ownVoteScale, ownVoteSubjectLabel } from './presentation';
import type { OwnVoteEntry } from './types';

export type OwnVoteReferences = VoteReferences & { realms?: readonly string[] };
type Identity = { entry: OwnVoteEntry; references: OwnVoteReferences; locale: string };

function merged(entry: OwnVoteEntry) {
  return (
    entry.targetId !== entry.subject.id ||
    (entry.actions.state === 'unavailable' && entry.actions.reason === 'merged_source')
  );
}

export function voteDescription(entry: OwnVoteEntry, locale: string) {
  if (merged(entry) || entry.question.grain !== 'release') return;
  const description = entry.subject.description;
  const value = description?.value.trim();
  if (value && value !== ownVoteSubjectLabel(entry, locale).trim()) return description;
}

/** A terminal summary names the destination only. Its details cannot describe the original vote. */
export function OwnVoteSubject({ entry, references, locale, children }: Identity & { children: ReactNode }) {
  const redirected = merged(entry);
  const description = voteDescription(entry, locale);
  return (
    <>
      {redirected && <span className="text-sm font-normal">{m.subject_community_merged_target()} </span>}
      {children}
      {(redirected || entry.question.grain === 'release' || references.subjects) && (
        <span className={redirected ? 'block text-sm font-normal text-muted-foreground' : undefined}>
          {redirected && m.own_classifications_subject()}{' '}
          <ResourceIdentifier
            value={entry.targetId}
            peers={references.subjects}
            label={m.home_card_kind_subject()}
            locale={locale}
          />
        </span>
      )}
      {description && (
        <bdi className="block text-sm font-normal text-muted-foreground" lang={description.language}>
          {meaningExcerpt(description.value)}
        </bdi>
      )}
    </>
  );
}

export function voteMeaning(entry: OwnVoteEntry, references: OwnVoteReferences) {
  const { label, meaning, realmId } = entry.question;
  if ((realmId || references.questions) && meaning && meaning !== label) return meaning;
}

/** Use the same visible distinctions when inspecting a pair and confirming its removal. */
export function OwnVoteQuestion({ entry, references, locale }: Identity) {
  const { label, grain, realmId } = entry.question;
  const meaning = voteMeaning(entry, references);
  const title = entry.realmTitle?.trim();
  const excerpt = title && meaningExcerpt(title);
  return (
    <>
      <bdi>{label}</bdi>
      {meaning && <bdi className="mt-1 block text-sm">{meaningExcerpt(meaning)}</bdi>}
      {realmId && (
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-muted-foreground">{m.realm_resource_label()}</span>
          {excerpt && <bdi className="min-w-0 font-medium">{excerpt}</bdi>}
          {(!title || excerpt !== title || references.realms) && (
            <ResourceIdentifier
              label={m.realm_resource_label()}
              value={realmId}
              peers={references.realms}
              locale={locale}
            />
          )}
        </span>
      )}
      {(references.questions || grain === 'release') && (
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          <span>
            {grainLabel(grain)} · {ownVoteScale(entry, locale)}
          </span>
          <ResourceIdentifier
            label={m.rating_population_source_question()}
            value={entry.questionId}
            peers={references.questions}
            locale={locale}
          />
        </span>
      )}
    </>
  );
}
