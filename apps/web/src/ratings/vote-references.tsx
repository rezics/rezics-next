import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { identityPeers } from '@rezics/ui/short-identifier';

type VoteLabel = { subjectId: string; title: string; questionId: string; caption: string };

export type VoteReferences = {
  subjects?: readonly string[];
  questions?: readonly string[];
};

/** A question can be ambiguous on one work and unambiguous on the next. Keep the two IDs together. */
export function voteReferences(rows: VoteLabel[]): VoteReferences[] {
  const pair = (row: VoteLabel) => JSON.stringify([row.subjectId, row.questionId]);
  const pairs = new Map(rows.map((row) => [pair(row), row]));
  const matches = identityPeers(rows, pair, (row) => [row.title, row.caption]);
  return rows.map((row) => {
    const peers = matches.get(pair(row));
    if (!peers) return {};
    const group = peers.map((key) => pairs.get(key)!);
    const subjects = new Set(group.map((item) => item.subjectId));
    const questions = new Set(group.map((item) => item.questionId));
    return {
      ...(subjects.size > 1 && { subjects: [...subjects] }),
      ...(questions.size > 1 && { questions: [...questions] }),
    };
  });
}

export function VoteReference({
  references,
  subject,
  question,
  locale,
}: {
  references: VoteReferences;
  locale: string;
} & ({ subject: string; question?: never } | { question: string; subject?: never })) {
  const peers = subject !== undefined ? references.subjects : references.questions;
  return peers ? (
    <>
      {' '}
      <ResourceIdentifier
        label={subject !== undefined ? m.home_card_kind_subject() : m.rating_population_source_question()}
        value={subject !== undefined ? subject : question}
        peers={peers}
        locale={locale}
      />
    </>
  ) : null;
}
