import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { AccountAgentVerificationError } from './agents.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { activeRelease } from './definition-release-read.ts';
import type { IdentityAdmissionSource } from './identity-adapters/identity-epoch-binding.ts';
import {
  identityEpochRemainderTerminal,
  type IdentityAdmissionInput,
} from './identity-adapters/identity-epoch-contract.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { identityEpochChangeTerminal } from './identity-core/index.ts';
import { touchFollowsVertices } from './selected-follows-checkpoint.ts';
import { assertSelectedFollowsHoldFree } from './selected-follows-identity-hold.ts';
import { checkSelectedFollowsPaths } from './selected-follows-walk.ts';
import { selectedFollowsEdge } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import incoming from './selected-follows-incoming.sql';

/**
 * Check the actual proposed transform against current native selections before
 * the binding claim or an identity home reservation can commit.
 */
export async function reserveSelectedFollowsIdentity(
  tx: CommandTransaction,
  input: IdentityAdmissionInput,
  sources: readonly IdentityAdmissionSource[],
  claim: 'new' | 'bound',
): Promise<readonly string[] | null> {
  // Mechanical verification reversal has its own required privacy completion.
  if (input.receipt.kind === 'account-agent.unverify') {
    await touchFollowsVertices(
      tx,
      sources.flatMap((source) => [source.input_original, source.terminal]),
    );
    return null;
  }
  const { intent } = input;
  const verification = input.receipt.kind === 'account-agent.verify';
  const unavailable = () => new CommandUnavailableError('contention', currentCommand(tx).partition);
  const release = await activeRelease(tx);
  if (!release || (!verification && release.digest !== intent.release)) throw unavailable();
  if (release.release.properties['wdt:P155']?.relation?.acyclic !== true) return null;

  const remainder = identityEpochRemainderTerminal(intent, sources);
  const before = new Map(sources.map(({ input_original, terminal }) => [input_original, terminal]));
  if (remainder && intent.kind !== 'merge') before.set(remainder, intent.original);
  const { mappings, evidence } = await readReleasedIdentityMappingsInSnapshot(tx, [...before.keys()]);
  if (
    mappings.length !== before.size ||
    mappings.some((mapping) => mapping.state !== 'mapped' || before.get(mapping.original) !== mapping.terminal) ||
    sources.some(
      (source) =>
        !evidence.currentRows.some(
          (row) =>
            row.requested_original === source.input_original &&
            row.partition_no === source.partition_no &&
            row.generation === source.generation &&
            row.owner_epoch === source.owner_epoch,
        ),
    )
  )
    throw unavailable();
  const affected = new Set(before.values());
  const destinations = new Set(
    [...before].map(([original, terminal]) => identityEpochChangeTerminal(intent, remainder, original, terminal)),
  );
  // Retain the inputs even when every incident slot is still absent.
  const hold = new Set([...before.keys(), ...affected, ...destinations]);
  await assertSelectedFollowsHoldFree(tx, [...hold]);
  const visited = await checkSelectedFollowsPaths(
    tx,
    {
      kind: 'identity',
      affected,
      destinations,
      transform: (original, previous) => identityEpochChangeTerminal(intent, remainder, original, previous),
      basis: [
        intent.kind,
        [...before],
        [...destinations],
        remainder,
        intent.kind === 'merge' ? intent.survivor : intent.original,
      ],
    },
    () => {
      if (!verification) return new EditorialConflictError();
      return claim === 'bound'
        ? unavailable()
        : new AccountAgentVerificationError('Verification would create a selected Follows cycle');
    },
  );

  // Every new path into the affected groups must encounter a held endpoint during
  // its own forward walk. Keep nearby endpoints as early contention checks, without
  // making the job payload proportional to the component.
  for (const id of visited) if (hold.size < 40) hold.add(id);
  for (const target of before.keys()) {
    if (hold.size >= 40) break;
    const rows = await tx.query<{ subject: string; slot: string }>(
      incoming.sql,
      nativeQueryValues(incoming, { target }),
    );
    for (const { subject, slot } of rows.rows) {
      if (hold.size >= 39 || hold.has(subject)) continue;
      const live = await withPublicStatementReader(() =>
        selectedFollowsEdge(tx, subject, slot, GLOBAL_CONTEXT, {}, target),
      );
      if (!live) continue;
      const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, [subject]);
      const mapped = mappings[0];
      if (mapped?.state !== 'mapped') continue;
      hold.add(subject);
      hold.add(mapped.terminal);
    }
  }
  const vertices = [...hold].sort();
  await assertSelectedFollowsHoldFree(tx, vertices);
  await touchFollowsVertices(tx, [...before.keys(), ...affected, ...destinations]);
  return vertices;
}
