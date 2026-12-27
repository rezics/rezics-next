import type { Release } from '@rezics/definitions';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { recordSemanticSourceCommit } from './erasure-producer.ts';
import { factDataTypes, type FactRow } from './item.ts';
import { linkChangeEvents, linkChanges } from './link-changes.ts';
import readRetracted from './read-retracted-relation.sql';
import { recordRelationPublication } from './relation-publication.ts';
import { candidateFact, type Candidate } from './slots.ts';

type VisibilityOrigin = {
  subject: string;
  slot: string;
  revision: number;
  securityRevision: number;
  release: Release;
};

/** Keep only the addresses of one candidate. Restore obtains current public
 * evidence and sort keys at delivery, even with an intact History event. */
export async function publishCandidateVisibility(
  tx: CommandTransaction,
  input: VisibilityOrigin & {
    fact: FactRow;
    type: string;
    action: 'withdraw' | 'restore';
  } & ({ scope: 'local'; through: string } | { scope: 'global'; through: string | null }),
) {
  const { subject, slot, revision, securityRevision, release, type, fact, action, through } = input;
  const changes = linkChanges([fact], [], factDataTypes(release, [fact]), { subject, release, type }).map((key) => {
    if (!key.relation || key.slot_id !== slot || !key.filter_value || key.statement !== fact.statement_id)
      throw new Error('Invalid candidate visibility repair key');
    return {
      property: key.property,
      statement: key.statement,
      target: key.target,
      present: input.scope === 'global' && action === 'restore',
      project_outbound: key.project_outbound ?? false,
      ...(key.character_target !== undefined && { character_target: key.character_target }),
      relation: true,
      slot_id: slot,
      outbound_order: key.outbound_order ?? null,
      filter_value: key.filter_value,
    };
  });
  if (!changes.length) throw new Error('Missing candidate visibility repair keys');
  const marker = await recordRelationPublication(tx, {
    subject,
    slot,
    revision,
    securityRevision,
    changes,
    ...(input.scope === 'local'
      ? { localCredit: { through: input.through, action } }
      : { globalVisibility: { through, action } }),
  });
  if (!marker) throw new Error('Missing candidate visibility registration');
  return linkChangeEvents(subject, revision, securityRevision, changes, marker);
}

/** Bulk retraction can have an active local pin even outside the Global display.
 * The caller has already captured this exact candidate in its source set. */
export async function withdrawRelationCandidate(
  tx: CommandTransaction,
  input: VisibilityOrigin & { property: string; candidate: string },
) {
  const { subject, slot, property, candidate, revision } = input;
  const row = await readRetracted.run(tx, {
    route: routeOf(subject)!,
    subject_id: subject,
    slot_id: slot,
    candidate_id: candidate,
    property,
    revision,
  });
  if (!row) throw new Error('Missing relation retraction');
  if (!row.adopted || row.erasure_private) return [];
  // Bind the retraction revision to its exact publication position. An earlier
  // pending adoption can then leave just this candidate to the newer absence.
  await recordSemanticSourceCommit(tx, currentCommand(tx).transactionId);
  return publishCandidateVisibility(tx, {
    ...input,
    fact: candidateFact(property, row as Candidate, 'normal'),
    type: row.type,
    action: 'withdraw',
    scope: 'global',
    through: row.through,
  });
}
