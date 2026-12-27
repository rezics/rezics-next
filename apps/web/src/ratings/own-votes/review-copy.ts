import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { audienceLabel, type RecordAudience } from '../../library/record-audience';
import { citationScore, recordedUnits } from '../../threads/review-rating-display';
import { grainLabel } from '../question-presentation';
import { ownVoteSubjectLabel, ownVoteValue } from './presentation';
import { readOwnVotesForViewer } from './actions';
import { readCopyOpenings, type Opening } from './review-copy-read';
import type { OwnVoteEntry } from './types';

export type Source = { kind: 'ratings' | 'reviews'; cursor: string | null; target: string | null };
export type Item = {
  key: string;
  target: string;
  heading: string;
  detail: string;
  description: string;
  references: string;
  version: string;
};
export type Window = { rows: Item[]; next: string | null; skipped: boolean };
export type CopyReader = (source: Source, signal: AbortSignal) => Promise<Window | 'denied' | 'unavailable'>;
export const copyLimit = 12;

function lines(...values: (string | undefined)[]) {
  return values.filter(Boolean).join('\n');
}

export function ratingItem(row: OwnVoteEntry, locale: string): Item {
  const { question, own, targetId, questionId } = row;
  const exact =
    row.subject.id === targetId && !(row.actions.state === 'unavailable' && row.actions.reason === 'merged_source');
  return {
    key: targetId + '/' + questionId,
    target: targetId,
    heading: exact ? ownVoteSubjectLabel(row, locale) : m.own_classifications_subject(),
    detail: [ownVoteValue(row, locale), audienceLabel(own.audience), grainLabel(question.grain)].join(' · '),
    description: lines(
      exact && question.grain === 'release' ? row.subject.description?.value : undefined,
      question.label,
      question.meaning !== question.label ? question.meaning : undefined,
      row.realmTitle,
    ),
    references: lines(
      own.at,
      m.home_card_kind_subject() + ' ' + targetId,
      m.rating_population_source_question() + ' ' + questionId,
      question.realmId && m.realm_resource_label() + ' ' + question.realmId,
    ),
    version: [own.revision, question.revision, row.actions.state, row.subject.id].join('/'),
  };
}

export function reviewItem(row: Opening, locale: string): Item {
  const place =
    row.place === PAGE_GLOBAL_CONTEXT
      ? m.review_rating_global()
      : m.realm_resource_label() + ' ' + shortenIdentifier(row.place);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(row.at));
  return {
    key: row.id,
    target: row.target,
    heading: row.name || row.title || m.subject_value_unlabelled(),
    detail: [row.protected ? m.realm_setup_protected() : m.library_logs_published(), place, date].join(' · '),
    description: lines(row.edition, row.name ? row.title : undefined, row.prose),
    references: lines(
      ...row.citations.map((vote) =>
        [
          m.review_rating_published(),
          citationScore(vote, undefined, locale) ?? recordedUnits(vote.units, locale),
          vote.questionId,
          m.rating_question_revision({ revision: String(vote.revision) }),
        ].join(' · '),
      ),
      row.at,
      row.place === PAGE_GLOBAL_CONTEXT ? undefined : m.realm_resource_label() + ' ' + row.place,
      m.home_card_kind_subject() + ' ' + row.target,
      m.board_directory_reviews() + ' ' + row.id,
    ),
    version: row.revision,
  };
}

export function copyReader(reader: string, locale: string, audience?: RecordAudience): CopyReader {
  return async ({ kind, cursor, target }, signal) => {
    if (kind === 'reviews') {
      const result = await readCopyOpenings({ data: { reader, cursor, target }, signal });
      if (typeof result === 'string') return result;
      return { ...result, rows: result.rows.map((row) => reviewItem(row, locale)) };
    }
    const result = await readOwnVotesForViewer({ data: { cursor, ...(audience && { audience }) }, signal });
    if (result.state === 'unavailable') return 'unavailable';
    if (
      result.state !== 'ready' ||
      result.subject !== reader ||
      result.locale !== locale ||
      result.cursor !== cursor ||
      result.audience !== audience
    )
      return 'denied';
    return { rows: result.page.votes.map((row) => ratingItem(row, locale)), next: result.page.next, skipped: false };
  };
}

export type Choice = { source: Source; item: Item };

export function copyText({ source, item }: Choice) {
  const kind = source.kind === 'reviews' ? m.thread_review_mine() : m.library_my_ratings_heading();
  return lines(kind + ' · ' + item.heading, item.detail, item.description, item.references);
}

// Missing from its original window, or visibly different even through another scope.
export function staleChoices(choices: Choice[], source: Source, page: Window) {
  const stale = new Set<string>();
  for (const choice of choices) {
    const { item } = choice;
    const current = page.rows.find((other) => item.key === other.key);
    const original =
      choice.source.kind === source.kind &&
      choice.source.cursor === source.cursor &&
      choice.source.target === source.target;
    if (current ? JSON.stringify(current) !== JSON.stringify(item) : original) stale.add(item.key);
  }
  return stale;
}

// Reopen only the contributing windows. A moved row also needs a fresh selection.
export async function changedChoices(choices: Choice[], read: CopyReader, signal: AbortSignal) {
  const groups = new Map<string, Choice[]>();
  for (const choice of choices) {
    const key = JSON.stringify(choice.source);
    const group = groups.get(key) ?? [];
    group.push(choice);
    groups.set(key, group);
  }
  const changed = new Set<string>();
  for (const group of groups.values()) {
    signal.throwIfAborted();
    const page = await read(group[0]!.source, signal);
    if (typeof page === 'string') return page;
    for (const key of staleChoices(choices, group[0]!.source, page)) changed.add(key);
  }
  return changed;
}
