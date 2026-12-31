import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { CandidateAdoptionOptions, CandidateDecisionOptions } from './candidate-contract.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { activeRelease, layeredRelease } from './definition-release-read.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import type { FactRow, Statement } from './item.ts';
import { touchFollowsVertices } from './selected-follows-checkpoint.ts';
import { assertSelectedFollowsHoldFree } from './selected-follows-identity-hold.ts';
import readKey from './selected-follows-key.sql';
import { checkSelectedFollowsPaths } from './selected-follows-walk.ts';
import { currentAcceptance } from './slots.ts';

type ChangedSlot = { subject: string; id: string };
type Observer = (candidates: readonly string[]) => Promise<void>;
const observers = new WeakMap<Pool, Observer>();
const unavailable = (tx: CommandTransaction) => new CommandUnavailableError('contention', currentCommand(tx).partition);

/** The mounted race witness can pause a native writer after it reads the hold predicate. */
export function observeFollowsReservation(pool: Pool, observe: Observer) {
  observers.set(pool, observe);
}

async function reserve(
  tx: CommandTransaction,
  slot: ChangedSlot,
  context: string,
  candidates: string[],
  options: { release?: string; restoredCandidate?: string; onCycle?: () => Error; mode?: string },
) {
  const route = routeOf(slot.subject)!;
  const key = (
    await tx.query<{ target: string }>(
      readKey.sql,
      nativeQueryValues(readKey, {
        route,
        subject_id: slot.subject,
        slot: slot.id,
      }),
    )
  ).rows[0];
  // A literal unknown, no-value or external identity has no routed edge.
  if (!key) return;
  if (routeOf(key.target) === null) throw unavailable(tx);
  const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, [slot.subject, key.target]);
  const [source, target] = mappings;
  if (
    source?.state !== 'mapped' ||
    source.original !== slot.subject ||
    target?.state !== 'mapped' ||
    target.original !== key.target
  )
    throw unavailable(tx);
  await assertSelectedFollowsHoldFree(tx, [slot.subject, source.terminal, key.target, target.terminal]);
  await observers.get(currentCommandResources(tx).pool)?.(candidates);
  return async () => {
    await checkSelectedFollowsPaths(
      tx,
      {
        kind: 'selection',
        context,
        slot: { ...slot, target: key.target },
        ...(options.release && { release: options.release }),
        ...(options.restoredCandidate && { restoredCandidate: options.restoredCandidate }),
        basis: [slot.subject, slot.id, key.target, options.mode, candidates, options.restoredCandidate],
      },
      options.onCycle ?? (() => new EditorialConflictError()),
    );
    // A previous walk can skip an original with no routed slot. It always observes
    // the canonical group whose outgoing edges this addition can change.
    await touchFollowsVertices(tx, [slot.subject, source.terminal]);
  };
}

export async function reserveSelectedFollowsAdoption(
  tx: CommandTransaction,
  change: CandidateAdoptionOptions,
  slot: string,
) {
  if (change.property !== 'wdt:P155' || change.release.release.properties[change.property]?.relation?.acyclic !== true)
    return;
  if (change.mode === 'suppress' || (change.mode === 'replace' && change.selection.length === 0))
    return () => touchFollowsVertices(tx, [change.subject]);
  return reserve(
    tx,
    { subject: change.subject, id: slot },
    change.context,
    change.selection.map(({ candidate }) => candidate),
    { release: change.release.digest, mode: change.mode },
  );
}

/** Reaccepting a rejected candidate can restore its inherited Global selection. */
export async function reserveSelectedFollowsDecision(
  tx: CommandTransaction,
  property: string,
  change: CandidateDecisionOptions,
  slot: string,
) {
  if (property !== 'wdt:P155' || change.context === GLOBAL_CONTEXT) return;
  if (change.decision === 'reject') return () => touchFollowsVertices(tx, [change.subject]);
  const previous = await currentAcceptance(tx, change.subject, change.candidate, change.context);
  if (previous?.verdict !== 'reject' || previous.head !== change.expectedHead) return;
  return reserve(tx, { subject: change.subject, id: slot }, change.context, [change.candidate], { mode: 'accept' });
}

export async function reserveSelectedFollowsCandidateRestore(
  tx: CommandTransaction,
  property: string,
  slot: ChangedSlot,
  candidate: string,
  onCycle: () => Error,
) {
  if (property !== 'wdt:P155') return;
  return reserve(tx, slot, GLOBAL_CONTEXT, [candidate], { restoredCandidate: candidate, onCycle });
}

/** A newly allocated original has no incoming edge. All routed targets already passed
 * the native existence and Type checks. No path search is necessary at birth. */
export async function reserveSelectedFollowsCreation(
  tx: CommandTransaction,
  release: CandidateAdoptionOptions['release'],
  facts: readonly FactRow[],
  imported: boolean,
  subject: string,
) {
  if (release.release.properties['wdt:P155']?.relation?.acyclic !== true) return;
  const candidates: string[] = [];
  const targets = new Set<string>();
  for (const fact of facts) {
    if (fact.kind !== 'statement' || fact.operation !== 'assert' || fact.property !== 'wdt:P155' || !fact.statement_id)
      continue;
    const { rank, value } = fact.body as Pick<Statement, 'rank' | 'value'>;
    if (
      (rank === 'normal' || rank === 'preferred') &&
      value.type === 'value' &&
      typeof value.content === 'string' &&
      routeOf(value.content) !== null
    ) {
      candidates.push(fact.statement_id);
      targets.add(value.content);
    }
  }
  if (!candidates.length) return;
  const base = await activeRelease(tx);
  if (!base || (imported ? base : await layeredRelease(tx, base, GLOBAL_CONTEXT)).digest !== release.digest)
    throw unavailable(tx);
  const ids = [...targets];
  for (let i = 0; i < ids.length; i += 64) {
    const page = ids.slice(i, i + 64);
    const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, page);
    for (const mapping of mappings) {
      if (mapping.state !== 'mapped' || mapping.terminal === subject) throw unavailable(tx);
      page.push(mapping.terminal);
    }
    await assertSelectedFollowsHoldFree(tx, page);
  }
  await observers.get(currentCommandResources(tx).pool)?.(candidates);
  return () => touchFollowsVertices(tx, [subject]);
}
