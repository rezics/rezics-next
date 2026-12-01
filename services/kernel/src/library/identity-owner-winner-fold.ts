import { createHash } from 'node:crypto';
import type { CommandTransaction } from '../command/command.ts';
import { newestEntryState, type EntryStateCandidate } from './entry-clear-state.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import { currentOwnerState, readOwnerEntryWinnerTruth, readOwnerOriginalTruth } from './owner-index.ts';

type Locator = Readonly<{ original: string; sequence: string; kind: 'entry' | 'clear' }>;
export type OwnerWinnerFrontier = Readonly<{ canonical: string; original: string }>;
export type OwnerWinnerFold = Readonly<{
  generation: string;
  frontier: OwnerWinnerFrontier;
  winner: Locator | null;
  digest: string | null;
}>;
function stateCandidate(locator: Locator): EntryStateCandidate & { locator: Locator } {
  return {
    subjectId: locator.original,
    state: locator.kind === 'clear' ? null : locator.kind,
    ownerWriteSeq: BigInt(locator.sequence),
    locator,
  };
}

export function finishOwnerWinnerGroup(fold: OwnerWinnerFold): string {
  const winner = fold.winner ? [fold.winner.original, fold.winner.sequence, fold.winner.kind] : null;
  return createHash('sha256')
    .update(JSON.stringify([fold.digest, fold.frontier.canonical, winner]))
    .digest('hex');
}

function advanceFold(
  generation: string,
  previous: OwnerWinnerFold | undefined,
  frontier: OwnerWinnerFrontier,
  current: Locator | null,
) {
  const groupChanged = previous !== undefined && previous.frontier.canonical !== frontier.canonical;
  const retained = groupChanged ? null : previous?.winner;
  const winner = newestEntryState([
    ...(retained ? [stateCandidate(retained)] : []),
    ...(current ? [stateCandidate(current)] : []),
  ]);
  if (winner === 'not_proven') return null;
  return {
    generation,
    frontier,
    winner: winner?.locator ?? null,
    digest: groupChanged ? finishOwnerWinnerGroup(previous) : (previous?.digest ?? null),
  };
}

/** Advance one distinct original, reading the actual owner independently on the verification pass. */
export async function readOwnerWinnerFoldPage(
  tx: CommandTransaction,
  input: {
    route: number;
    collectionId: string;
    generation: string;
    accountId: string;
    previous: OwnerWinnerFold | undefined;
    verify: boolean;
    rawMatched?: true;
  },
): Promise<OwnerWinnerFold | 'eof' | 'unavailable'> {
  const { route, collectionId, generation, accountId, previous } = input;
  const args = [
    route,
    collectionId,
    generation,
    previous?.frontier.canonical ?? null,
    previous?.frontier.original ?? null,
  ];
  if (input.verify) {
    const [row] = (await tx.query<OwnerWinnerFrontier>(libraryIdentitySQL.ownerVerificationPage, args)).rows;
    if (!row) return 'eof';
    let truth: Parameters<typeof currentOwnerState>[0][number];
    if (input.rawMatched) {
      truth = await readOwnerEntryWinnerTruth(tx, accountId, row.original);
    } else {
      const original = await readOwnerOriginalTruth(tx, accountId, row.original, { boundedPin: true });
      if (original.families.label === null) return 'unavailable';
      truth = original;
    }
    const state = currentOwnerState([truth]);
    if (state.status !== 'complete') return 'unavailable';
    const current = state.state ?? state.clear;
    return (
      advanceFold(
        generation,
        previous,
        row,
        current
          ? { original: current.original, sequence: current.sequence.toString(), kind: state.state ? 'entry' : 'clear' }
          : null,
      ) ?? 'unavailable'
    );
  }

  const [row] = (
    await tx.query<
      OwnerWinnerFrontier & { live: boolean; sequence: string | null; pinned: boolean; clear_sequence: string | null }
    >(libraryIdentitySQL.ownerStatePage, [...args, accountId])
  ).rows;
  if (!row) return 'eof';
  const candidates: (EntryStateCandidate & { locator?: Locator })[] = [];
  if (row.live)
    candidates.push({
      subjectId: row.original,
      state: 'entry',
      ownerWriteSeq: row.sequence === null ? null : BigInt(row.sequence),
      ...(row.sequence !== null && row.pinned
        ? { locator: { original: row.original, sequence: row.sequence, kind: 'entry' } }
        : {}),
    });
  if (row.clear_sequence !== null)
    candidates.push(stateCandidate({ original: row.original, sequence: row.clear_sequence, kind: 'clear' }));
  const current = newestEntryState(candidates);
  if (current === 'not_proven' || (current && !current.locator)) return 'unavailable';
  return (
    advanceFold(generation, previous, { canonical: row.canonical, original: row.original }, current?.locator ?? null) ??
    'unavailable'
  );
}
