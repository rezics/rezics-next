import type { PoolClient } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { snapshotReadActor, type Actor } from './dependencies.ts';
import {
  copyScoredCanonicalRequest,
  copyScoredOpening,
  readScoredCanonicalPartition as seek,
  type RealmRankScoredCanonicalPage,
  type RealmRankScoredOpening,
} from './realm-rank-canonical-order.ts';
import type { RealmRankOrderObservation, RealmRankOrderSource } from './realm-rank.ts';

type Selection = Pick<RealmRankScoredOpening, 'realmId' | 'questionId'>;
type Inventories = Pick<RealmRankOrderObservation, 'scoredHomes' | 'publicationGeneration' | 'canonicalPopulation'>;
export type SelectionEvidence = Omit<RealmRankOrderObservation, keyof Inventories>;

export function checkSelection(current: SelectionEvidence, expected: SelectionEvidence) {
  if (
    current.populationId !== expected.populationId ||
    current.questionIdentity !== expected.questionIdentity ||
    current.questionRevision !== expected.questionRevision ||
    current.questionPublication !== expected.questionPublication ||
    current.questionProvenance !== expected.questionProvenance ||
    current.priorGeneration !== expected.priorGeneration ||
    current.priorEpoch !== expected.priorEpoch ||
    current.priorIdentity !== expected.priorIdentity ||
    current.priorActive !== expected.priorActive ||
    current.priorUpdating !== expected.priorUpdating ||
    current.realmAuthority !== expected.realmAuthority ||
    current.realmRevision !== expected.realmRevision ||
    current.populationHome.partition !== expected.populationHome?.partition ||
    current.populationHome.epoch !== expected.populationHome?.epoch ||
    current.populationHome.position !== expected.populationHome?.position
  )
    throw new ProblemError('search_restart_required');
}

function copyScoredObservation(request: Selection, observation: RealmRankOrderObservation): RealmRankOrderObservation {
  if (
    request.realmId === GLOBAL_CONTEXT ||
    request.realmId !== observation.populationId ||
    request.questionId !== observation.question.id ||
    !observation.priorActive ||
    observation.priorUpdating ||
    observation.priorEpoch === null ||
    observation.priorIdentity !== observation.questionIdentity ||
    !Array.isArray(observation.scoredHomes) ||
    observation.scoredHomes.length > 4096 ||
    !Array.isArray(observation.canonicalPopulation?.homes) ||
    observation.canonicalPopulation.homes.length > 4096
  )
    throw new ProblemError('invalid_request');
  return structuredClone(observation);
}

/** Internal native reads. Each home transaction ends before the next authority check. */
export function createRankObservations(io: {
  selection(actor: Actor, input: Selection, deadline: number): Promise<SelectionEvidence>;
  inventories(input: Selection, deadline: number): Promise<Inventories>;
  withHome(
    partition: number,
    deadline: number,
    read: (client: PoolClient, home: { epoch: number; position: bigint }) => Promise<RealmRankScoredCanonicalPage>,
  ): Promise<RealmRankScoredCanonicalPage>;
}) {
  const observe: RealmRankOrderSource['observe'] = async (actor, input, { deadline }) => {
    const selected = { realmId: input.realmId, questionId: input.questionId };
    const evidence = await io.selection(snapshotReadActor(actor), selected, deadline);
    return { ...evidence, ...(await io.inventories(selected, deadline)) };
  };

  const reobserve = async (actor: Actor, input: Selection, expected: RealmRankOrderObservation, deadline: number) => {
    const current = await observe(actor, input, { deadline });
    checkSelection(current, expected);
    if (
      current.publicationGeneration !== expected.publicationGeneration ||
      JSON.stringify(current.scoredHomes) !== JSON.stringify(expected.scoredHomes) ||
      current.canonicalPopulation.generation !== expected.canonicalPopulation?.generation ||
      JSON.stringify(current.canonicalPopulation.homes) !== JSON.stringify(expected.canonicalPopulation?.homes)
    )
      throw new ProblemError('search_restart_required');
  };

  const readScoredCanonicalHeads: RealmRankOrderSource['readScoredCanonicalHeads'] = async (
    actor,
    input,
    observation,
    { deadline },
  ) => {
    const request = copyScoredOpening(input);
    const expected = copyScoredObservation(request, observation);
    const authority = snapshotReadActor(actor);
    const canonical = new Map(expected.canonicalPopulation.homes.map((home) => [home.partition, home]));
    const publications = new Map(expected.scoredHomes.map((home) => [home.partition, home]));
    const partitions = new Set([...canonical.keys(), ...publications.keys()]);
    if (
      canonical.size !== expected.canonicalPopulation.homes.length ||
      publications.size !== expected.scoredHomes.length ||
      partitions.size > 4096 ||
      [...partitions].some((partition) => !Number.isInteger(partition) || partition < 0 || partition > 4095)
    )
      throw new ProblemError('index_not_ready');

    // Full captures also serve as the first and last selection checks. Nothing leaves
    // the batch before the closing inventory covers even homes absent at opening.
    await reobserve(authority, request, expected, deadline);
    const pages: RealmRankScoredCanonicalPage[] = [];
    for (const partition of partitions) {
      if (pages.length) checkSelection(await io.selection(authority, request, deadline), expected);
      const page = await io.withHome(partition, deadline, (client, home) =>
        seek(
          client,
          { ...request, partition, limit: 1 },
          expected,
          canonical.get(partition),
          publications.get(partition),
          home,
        ),
      );
      pages.push(page);
      if (pages.length < partitions.size) checkSelection(await io.selection(authority, request, deadline), expected);
    }
    await reobserve(authority, request, expected, deadline);
    return pages;
  };

  const readScoredCanonicalPartition: RealmRankOrderSource['readScoredCanonicalPartition'] = async (
    actor,
    input,
    observation,
    { deadline },
  ) => {
    const request = copyScoredCanonicalRequest(input);
    const expected = copyScoredObservation(request, observation);
    const authority = snapshotReadActor(actor);
    await reobserve(authority, request, expected, deadline);
    const canonical = expected.canonicalPopulation.homes.find((home) => home.partition === request.partition);
    const publication = expected.scoredHomes.find((home) => home.partition === request.partition);
    const page = await io.withHome(request.partition, deadline, (client, home) =>
      seek(client, request, expected, canonical, publication, home),
    );
    await reobserve(authority, request, expected, deadline);
    return page;
  };

  return { observe, reobserve, readScoredCanonicalHeads, readScoredCanonicalPartition, selection: io.selection };
}
