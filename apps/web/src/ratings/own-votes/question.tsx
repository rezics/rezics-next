import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { grainLabel, meaningExcerpt } from '../question-presentation';
import type { VoteReferences } from '../vote-references';
import { ownVoteScale, ownVoteSubjectLabel } from './presentation';
import type { OwnVoteEntry } from './types';

export type OwnVoteReferences = VoteReferences & { realms?: readonly string[] };
type Identity = { entry: OwnVoteEntry; references: OwnVoteReferences; locale: string; expanded: boolean };

// Keep ordinary edition notes and prompts intact. A middle ellipsis can hide their only difference.
function detail(text: string, expanded: boolean) {
  return expanded || text.length <= 160 ? text : meaningExcerpt(text);
}

function merged(entry: OwnVoteEntry) {
  return (
    entry.targetId !== entry.subject.id ||
    (entry.actions.state === 'unavailable' && entry.actions.reason === 'merged_source')
  );
}

function voteDescription(entry: OwnVoteEntry, locale: string) {
  if (merged(entry) || entry.question.grain !== 'release') return;
  const description = entry.subject.description;
  const value = description?.value.trim();
  if (value && value !== ownVoteSubjectLabel(entry, locale).trim()) return description;
}

/** Complete the compact identity below the row action without reflowing its link or score. */
export function FullVoteText({ entry, locale, references }: Omit<Identity, 'expanded'>) {
  const description = voteDescription(entry, locale);
  const { label, meaning, realmId } = entry.question;
  const title = realmId && entry.realmTitle?.trim();
  return (
    <div className="mb-3 space-y-1 text-sm empty:hidden">
      {description && detail(description.value, false) !== description.value && (
        <bdi className="block" lang={description.language}>
          {description.value}
        </bdi>
      )}
      {meaning && meaning !== label && ((!realmId && !references.questions) || detail(meaning, false) !== meaning) && (
        <bdi className="block">{meaning}</bdi>
      )}
      {title && meaningExcerpt(title) !== title && (
        <p>
          {m.realm_resource_label()} <bdi>{title}</bdi>
        </p>
      )}
    </div>
  );
}

/** A terminal summary names the destination only. Its details cannot describe the original vote. */
export function OwnVoteSubject({ entry, references, locale, expanded, children }: Identity & { children: ReactNode }) {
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
          {detail(description.value, expanded)}
        </bdi>
      )}
    </>
  );
}

/** Use the same visible distinctions when inspecting a pair and confirming its removal. */
export function OwnVoteQuestion({ entry, references, locale, expanded }: Identity) {
  const { label, grain, realmId, meaning } = entry.question;
  const title = entry.realmTitle?.trim();
  const excerpt = title && meaningExcerpt(title);
  return (
    <>
      <bdi>{label}</bdi>
      {meaning && meaning !== label && (expanded || realmId || references.questions) && (
        <bdi className="mt-1 block text-sm">{detail(meaning, expanded)}</bdi>
      )}
      {realmId && (
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-muted-foreground">{m.realm_resource_label()}</span>
          {excerpt && <bdi className="min-w-0 font-medium">{expanded ? title : excerpt}</bdi>}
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
