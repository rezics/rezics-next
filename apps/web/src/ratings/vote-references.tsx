import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { identityPeers } from '@rezics/ui/short-identifier';

type VoteLabel = { subjectId: string; title: string; questionId: string; caption: string };

/** Compare the visible pair together. Scores and audiences can change independently. */
export function voteReferences(rows: VoteLabel[]) {
  const visible = (row: VoteLabel) => [row.title, row.caption];
  return {
    subjects: identityPeers(rows, (row) => row.subjectId, visible),
    questions: identityPeers(rows, (row) => row.questionId, visible),
  };
}

export type VoteReferences = ReturnType<typeof voteReferences>;

export function VoteReference({
  references,
  subject,
  question,
  locale,
}: {
  references: VoteReferences;
  locale: string;
} & ({ subject: string; question?: never } | { question: string; subject?: never })) {
  const peers = subject !== undefined ? references.subjects.get(subject) : references.questions.get(question);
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
