import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import type { NativeCollectionWork } from '../library/collection-native-work.ts';
import { readWithBoundLibraryWork } from '../library/identity-receiving-work.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  classifyIdentityMappings,
  type IdentityControlEvidence,
  type IdentityPendingEvidence,
  type IdentitySourceEvidence,
} from './identity-core/mapping.ts';
import type { IdentityChange } from './identity-adapters/identity-epoch-contract.ts';
import { pendingLibraryMappingSQL as sql } from './identity-pending-library-mapping-statements.ts';
import {
  pendingLibraryMappingInputs,
  type PendingLibrarySourceClaim,
  type PendingLibrarySourceLocator,
} from './identity-pending-library-source.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';

type Locator = PendingLibrarySourceLocator & { deadline: number };
type Unaffected = IdentitySourceEvidence & { recorded_transaction_id: string; xid: string };
type Control = IdentityControlEvidence & IdentityPendingEvidence & { native_owner_epoch: number };
type Mapping =
  | { change: IdentityChange; terminal: string; mappingEpoch: null }
  | { change: null; terminal: string; mappingEpoch: string };

declare const mappingReceipt: unique symbol;
export type PendingLibraryMappingReceipt = Readonly<{ [mappingReceipt]: true }>;
type Proof = { pool: Pool; original: string; source: PendingLibrarySourceClaim; observation: object; mapping: Mapping };
const receipts = new WeakMap<PendingLibraryMappingReceipt, Proof>();

/** Read each admitted input's exact original at its owner, then release the native
 * mapping-home receipt. An absent or moved owner supplies neither membership nor absence. */
export async function readPendingLibraryMapping(
  pool: Pool,
  source: PendingLibrarySourceClaim,
  locator: Locator,
  original: string,
  work: NativeCollectionWork,
) {
  const route = routeOf(original);
  const selected = pendingLibraryMappingInputs(pool, source, locator);
  if (route === null || !selected || currentReadSnapshot(pool)) return null;
  const identity = [locator.job.jobId, locator.job.epoch.toString(), selected.scopeDigest];
  const terminals: string[] = [];
  for (const input of selected.inputs) {
    const member = await readWithBoundLibraryWork(work, () =>
      withReadTransaction(
        pool,
        async (tx) => {
          const [row] = (
            await tx.query<{ present: boolean }>(sql.membership, [
              input.home,
              input.terminal,
              input.generation,
              input.version,
              input.ownerEpoch,
              ...identity,
              original,
            ])
          ).rows;
          return row;
        },
        locator.deadline,
      ),
    );
    if (!member) return null;
    if (member.present) terminals.push(input.terminal);
  }
  const [previousTerminal, ...duplicates] = terminals;
  if (duplicates.some((terminal) => terminal !== previousTerminal)) return null;

  const readAffected = () =>
    readWithBoundLibraryWork(work, () =>
      withReadTransaction(
        pool,
        async (tx) => {
          const { rows } = await tx.query<{ terminal: string }>(sql.affected, [route, original, ...identity]);
          return rows.length === 1 ? rows[0]! : null;
        },
        locator.deadline,
      ),
    );
  const readUnaffected = () =>
    readWithBoundLibraryWork(work, () =>
      withReadTransaction(
        pool,
        async (tx) => {
          const [row] = (await tx.query<Unaffected>(sql.unaffected, [route, original])).rows;
          return row;
        },
        locator.deadline,
      ),
    );
  let mapping: Mapping;
  let observation: object;
  if (previousTerminal) {
    const installed = await readAffected();
    if (!installed || !isDeepStrictEqual(installed, await readAffected())) return null;
    mapping = {
      change: { original, previousTerminal, terminal: installed.terminal },
      terminal: installed.terminal,
      mappingEpoch: null,
    };
    observation = installed;
  } else {
    const sourceHome = partitionOf(route);
    const before = await readUnaffected();
    if (before?.control_partition == null || !before.control_group) return null;
    const controlHome = before.control_partition;
    const controlGroup = before.control_group;
    const readControl = () =>
      readWithBoundLibraryWork(work, () =>
        withReadTransaction(
          pool,
          async (tx) => {
            const [row] = (await tx.query<Control>(sql.unaffectedControl, [controlHome, controlGroup, original])).rows;
            return row;
          },
          locator.deadline,
        ),
      );
    const control = await readControl();
    if (
      !control ||
      !isDeepStrictEqual(before, await readUnaffected()) ||
      !isDeepStrictEqual(control, await readControl())
    )
      return null;
    const [current] = classifyIdentityMappings([{ original, sourceHome }], {
      sourceOwners: [{ partition_no: sourceHome, epoch: before.owner_epoch, write_state: 'active' }],
      controlOwners: [{ partition_no: controlHome, epoch: control.native_owner_epoch, write_state: 'active' }],
      sourceRows: [before],
      pendingRows: [control],
      currentRows: [control],
    });
    if (current?.state !== 'mapped') return null;
    mapping = { change: null, terminal: current.terminal, mappingEpoch: current.epoch.toString() };
    observation = { source: before, control };
  }
  const receipt = Object.freeze({}) as PendingLibraryMappingReceipt;
  receipts.set(receipt, { pool, original, source, observation, mapping });
  return { receipt, ...mapping };
}

/** Consume only in the held Source-local command. The released observation remains
 * private plan provenance and cannot serve as another owner's publication receipt. */
export function holdPendingLibraryMapping(
  tx: CommandTransaction,
  receipt: PendingLibraryMappingReceipt,
  source: PendingLibrarySourceClaim,
  locator: Locator,
  original: string,
): Readonly<{ mapping: Mapping; observation: object }> | null {
  const proof = receipts.get(receipt);
  const { pool, deadline } = currentCommandResources(tx);
  if (
    !proof ||
    proof.pool !== pool ||
    proof.original !== original ||
    proof.source !== source ||
    deadline !== locator.deadline ||
    !pendingLibraryMappingInputs(pool, source, locator) ||
    currentCommand(tx).partition !== partitionOf(locator.sourceIdentity.route)
  )
    return null;
  return proof;
}
