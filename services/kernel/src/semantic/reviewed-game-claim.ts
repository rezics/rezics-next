import { gameWorkPair, isReviewedGameBinding, type ReviewedGameBinding } from '@rezics/definitions/bulk';
import type { CommandTransaction } from '../command/command.ts';
import { readActiveFencesInSnapshot, SourceFenceHomeUnavailableError } from '../content/source-fences.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import type { ReadDecisions } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { importedTupleRouteOf } from './adapters/imported-route.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { relatedReadDecisionEligibility } from './eligibility.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { effectiveGlobalSlotFactsBatch, slotId } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';
import { redirectOf } from './subject-redirect.ts';
import lockClaim from './bulk-lock-claim.sql';
import readClaim from './bulk-read-claim.sql';
import readVisibleSubject from './candidates-read-adoption-subject.sql';

type Claim = Awaited<ReturnType<typeof readClaim.run>>;
type Address = { route: number; source: string; external_id: string };
type Identifier = {
  value: { type: string; content?: unknown };
  rank: string;
  qualifiers: unknown[];
  references: { parts: { property: string; value: { type: string; content?: unknown } }[] }[];
};

export function isGameWorkAddress(source: string, id: string) {
  const pair = gameWorkPair(source);
  return !!pair && (pair.key === 'vndbId' ? /^v[1-9][0-9]{0,30}$/u : /^[1-9][0-9]{0,15}$/u).test(id);
}

function cited(fact: Identifier, url: RegExp) {
  return fact.references.some(({ parts }) =>
    parts.some(
      ({ property, value }) =>
        property === 'schema:url' &&
        value.type === 'value' &&
        typeof value.content === 'string' &&
        url.test(value.content),
    ),
  );
}

/** Only a live, public, unqualified assertion for each exact provider record can bind a second claim.
 * A matching title, a cross-link, a rejected candidate or a selected genre is irrelevant here. */
async function verifyEvidence(tx: CommandTransaction, routeKey: Uint8Array, game: ReviewedGameBinding) {
  const subject = game.subjectId;
  const route = routeOf(subject);
  if (route === null) throw new EditorialConflictError();
  const visible = await readVisibleSubject.run(tx, { route, subject_id: subject });
  if (visible?.type !== 'schema:VideoGame' || (await redirectOf(tx, subject))) throw new EditorialConflictError();
  const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, [subject]);
  const mapping = mappings[0];
  if (mapping?.state !== 'mapped' || mapping.terminal !== subject || mapping.original !== subject)
    throw new EditorialConflictError();

  const identifiers = [
    {
      property: 'wdt:P5732',
      id: game.bangumiId,
      citation: new RegExp(`^https://(?:bgm\\.tv|bangumi\\.tv|chii\\.in)/subject/${game.bangumiId}/?$`, 'u'),
    },
    {
      property: 'wdt:P3180',
      id: game.vndbId,
      citation: new RegExp(`^https://vndb\\.org/${game.vndbId}(?:\\.[1-9][0-9]*)?/?$`, 'u'),
    },
  ];
  const selected = await withPublicStatementReader(() =>
    effectiveGlobalSlotFactsBatch(
      tx,
      identifiers.map(({ property }) => ({ subject, property })),
    ),
  );
  const evidence = [];
  for (const [index, { property, id, citation }] of identifiers.entries()) {
    const { basis, facts } = selected[index]!;
    const width = Array.isArray(basis) ? basis.length : (basis?.selection.length ?? 0);
    // Filtering a hidden conflict into an apparently unanimous selection is unsafe.
    if (!width || width > 32 || facts.length !== width) throw new EditorialConflictError();
    let active = false;
    for (const fact of facts) {
      const statement = fact.body as Identifier;
      if (statement.rank === 'deprecated') continue;
      if (
        !fact.statement_id ||
        statement.value.type !== 'value' ||
        statement.value.content !== id ||
        statement.qualifiers.length ||
        !cited(statement, citation)
      )
        throw new EditorialConflictError();
      active = true;
      evidence.push({
        route,
        subject_id: subject,
        slot_id: slotId(subject, property),
        candidate_id: fact.statement_id,
      });
    }
    if (!active) throw new EditorialConflictError();
  }
  if ((await withoutFencedEntries(tx, routeKey, evidence, 4096)).length !== evidence.length)
    throw new EditorialConflictError();
  return visible.revision;
}

/** The original and secondary keys stay on their own tuple homes. All evidence and both
 * home proofs come from one physical snapshot. Only the requested tuple can be written. */
export async function verifyReviewedGameClaim(
  tx: CommandTransaction,
  routeKey: Uint8Array,
  address: Address,
  current: Claim,
  expected?: ReviewedGameBinding,
  decisions?: ReadDecisions,
) {
  const pair = gameWorkPair(address.source);
  if (!pair) throw new EditorialConflictError();
  const game = expected ?? {
    subjectId: current?.reviewed_game_id,
    [pair.key]: address.external_id,
    [pair.peer]: current?.reviewed_game_peer,
  };
  if (
    !isReviewedGameBinding(game) ||
    game[pair.key] !== address.external_id ||
    (current && (current.subject_id ?? current.reviewed_game_id) !== game.subjectId) ||
    (current?.reviewed_game_id && current.reviewed_game_peer !== game[pair.peer])
  )
    throw new EditorialConflictError();

  const tuple = importedTupleRouteOf();
  const peer = {
    route: tuple(routeKey, pair.source, game[pair.peer]),
    source: pair.source,
    external_id: game[pair.peer],
  };
  if (tuple(routeKey, address.source, address.external_id) !== address.route) throw new EditorialConflictError();
  if (!(await readNativePartitionCoverage(tx))) throw new AccessUnavailableError('contention');
  const original = await readClaim.run(tx, peer);
  if (
    (!current?.subject_id && original?.subject_id !== game.subjectId) ||
    (original && (original.subject_id ?? original.reviewed_game_id) !== game.subjectId) ||
    (original?.reviewed_game_id && original.reviewed_game_peer !== address.external_id)
  )
    throw new EditorialConflictError();
  if (decisions) {
    const allowed = await decisions.decide(tx, {
      action: 'subject:read',
      resourceType: 'semantic.subject',
      ids: [game.subjectId],
      eligibility: relatedReadDecisionEligibility(),
    });
    if (!allowed[game.subjectId]?.allowed) throw new EditorialConflictError();
  }
  try {
    const fences = await readActiveFencesInSnapshot(tx, [
      { ...address, field_group: 'facts' },
      { ...peer, field_group: 'facts' },
    ]);
    if (fences.some((fence) => fence.takenDown)) throw new EditorialConflictError();
    const revision = await verifyEvidence(tx, routeKey, game);
    return { id: game.subjectId, revision, peerId: game[pair.peer] };
  } catch (error) {
    if (error instanceof FencePending || error instanceof SourceFenceHomeUnavailableError)
      throw new AccessUnavailableError('contention');
    throw error;
  }
}

/** Library still authorizes the canonical Subject for the requesting reader. */
export async function importedSubjectId(tx: CommandTransaction, address: Address, routeKey?: Uint8Array, lock = false) {
  const claim = lock ? await lockClaim.run(tx, address) : await readClaim.run(tx, address);
  if (!claim || claim.subject_id) return claim?.subject_id ?? null;
  if (!routeKey) throw new EditorialConflictError();
  return (await verifyReviewedGameClaim(tx, routeKey, address, claim)).id;
}
