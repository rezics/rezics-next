import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  noEffect,
  runCommand,
  type CommandAuthorization,
  type CommandOutcome,
  type CommandTransaction,
} from '../../command/command.ts';
import type { AccountActor } from '../../request/access.ts';
import { derivedId, partitionOf, routeOf } from '../../route/route.ts';
import {
  PlaceConflictError,
  PlaceInputError,
  PlaceNotFoundError,
  validatePlaceAdoption,
  validatePlaceProposal,
  validatePlaceRetirement,
  type PlaceAdoption,
  type PlaceGeometrySource,
  type PlaceKind,
  type PlaceProposal,
  type PlaceRetirement,
  type PlaceSnapshot,
  type PlaceSource,
  type PlaceVersionRef,
} from './contract.ts';
import { replaceSearchKeys } from './store.ts';
import {
  validPlaceBoundary,
  type PlaceBoundary,
  type PlaceBoundaryCandidateRef,
  type PlaceBoundaryProposal,
  type PlaceGeometryValidator,
} from './boundary-contract.ts';
import { PLACE_BOUNDARY_PROPOSED, PLACE_IMPORT_PROPOSED, PLACE_SELECTION_CHANGED } from './events.ts';

const CANDIDATE_NAMESPACE = 'a61cb986-6474-493d-bca0-3ce845e22fff';
const BOUNDARY_NAMESPACE = '4b22b3c5-f3a5-4d93-95b1-b7bb115067be';
const VERSION_NAMESPACE = '8534e673-80b4-4db3-be98-75019842045f';

export type PlaceCommand = {
  actor: AccountActor;
  authorization: CommandAuthorization;
  idempotencyKey: string;
  digest: Uint8Array;
  deadline?: number;
  record?: (outcome: CommandOutcome<unknown>) => void;
};

export type PlaceSubject = { type: string; redirect: string | null };
export type PlaceWriteEvidence = {
  /** The native adapter checks current visibility and identity for this viewer. */
  inspectSubject(tx: CommandTransaction, subjectId: string): Promise<PlaceSubject | null>;
  isSourceCurrent(tx: CommandTransaction, source: PlaceGeometrySource): Promise<boolean>;
};

function options(input: PlaceCommand, subjectId: string, action: string, kind: string) {
  const route = routeOf(subjectId)!;
  if (input.authorization.action !== action) throw input.authorization.denied();
  const { actor, authorization, deadline, idempotencyKey, digest } = input;
  return {
    partition: partitionOf(route),
    receipt: { actorAccountId: actor.accountId, kind, key: idempotencyKey, digest },
    basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
    authorization,
    ...(deadline === undefined ? {} : { deadline }),
  };
}

const placeTypes = new Set([
  'schema:Place',
  'schema:AdministrativeArea',
  'schema:City',
  'schema:Country',
  'schema:MusicVenue',
]);

function compatible(kind: PlaceKind, type: string): boolean {
  switch (kind) {
    case 'country':
      return type === 'schema:Country' || type === 'schema:AdministrativeArea';
    case 'city':
      return type === 'schema:City' || type === 'schema:AdministrativeArea';
    case 'administrativeArea':
      return type === 'schema:AdministrativeArea';
    case 'venue':
      return type === 'schema:MusicVenue' || type === 'schema:Place';
    case 'address':
      return type === 'schema:Place';
    case 'place':
      return placeTypes.has(type);
  }
}

async function requireSubject(
  tx: CommandTransaction,
  evidence: PlaceWriteEvidence,
  subjectId: string,
  kind: PlaceKind,
): Promise<void> {
  const subject = await evidence.inspectSubject(tx, subjectId);
  if (!subject || !placeTypes.has(subject.type)) throw new PlaceNotFoundError('Place subject is unavailable');
  if (subject.redirect || !compatible(kind, subject.type))
    throw new PlaceConflictError('Source site and current Subject do not correspond');
}

type CandidateReceipt = { subjectId: string; candidateId: string };

export async function proposePlaceImport(
  pool: Pool,
  input: PlaceProposal,
  command: PlaceCommand,
  evidence: PlaceWriteEvidence,
): Promise<CandidateReceipt> {
  validatePlaceProposal(input);
  const { subjectId, snapshot } = input;
  const { source, external_id, record_revision, digest } = snapshot.source;
  const candidateId = derivedId(
    CANDIDATE_NAMESPACE,
    JSON.stringify([subjectId, source, external_id, record_revision, digest]),
    routeOf(subjectId)!,
  );
  const receipt = { subjectId, candidateId };
  const result = await runCommand(pool, options(command, subjectId, 'geo:import', 'geo.place.propose'), async (tx) => {
    await requireSubject(tx, evidence, subjectId, snapshot.kind);
    if (!(await evidence.isSourceCurrent(tx, snapshot.source))) throw new PlaceNotFoundError('Source is unavailable');
    const existing = await tx.query<{ snapshot: PlaceSnapshot }>(
      'SELECT snapshot FROM geo.gazetteer_candidate WHERE candidate_id = $1',
      [candidateId],
    );
    if (existing.rows[0]) {
      if (!isDeepStrictEqual(snapshot, existing.rows[0].snapshot))
        throw new PlaceConflictError('Source snapshot is already recorded with a different projection');
      return noEffect(receipt);
    }
    await tx.query(
      `INSERT INTO geo.gazetteer_candidate (candidate_id, subject_id, source, external_id, record_revision, digest, snapshot)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [candidateId, subjectId, source, external_id, record_revision, digest, snapshot],
    );
    return { value: receipt, events: [{ type: PLACE_IMPORT_PROPOSED, subject: subjectId, data: receipt }] };
  });
  command.record?.(result);
  return result.value;
}

export async function proposePlaceBoundary(
  pool: Pool,
  input: PlaceBoundaryProposal,
  command: PlaceCommand,
  evidence: PlaceWriteEvidence,
  validateGeometry: PlaceGeometryValidator,
): Promise<PlaceBoundaryCandidateRef> {
  if (!validPlaceBoundary(input)) throw new PlaceInputError('Invalid administrative boundary evidence');
  const { subjectId, boundary } = input;
  const { source: sourceName, external_id, record_revision, digest } = boundary.source;
  const boundaryCandidateId = derivedId(
    BOUNDARY_NAMESPACE,
    JSON.stringify([subjectId, sourceName, external_id, record_revision, digest]),
    routeOf(subjectId)!,
  );
  await validateGeometry(boundary.geometry);
  const receipt = { subjectId, boundaryCandidateId };
  const result = await runCommand(
    pool,
    options(command, subjectId, 'geo:import', 'geo.place.propose_boundary'),
    async (tx) => {
      const subject = await evidence.inspectSubject(tx, subjectId);
      if (!subject || subject.redirect || !['schema:AdministrativeArea', 'schema:City'].includes(subject.type))
        throw new PlaceNotFoundError('Administrative subject is unavailable');
      if (!(await evidence.isSourceCurrent(tx, boundary.source)))
        throw new PlaceNotFoundError('Boundary source is unavailable');
      const existing = await tx.query<{ snapshot: PlaceBoundary }>(
        'SELECT snapshot FROM geo.gazetteer_boundary_candidate WHERE candidate_id = $1',
        [boundaryCandidateId],
      );
      if (existing.rows[0]) {
        if (!isDeepStrictEqual(boundary, existing.rows[0].snapshot))
          throw new PlaceConflictError('Boundary record is already recorded with a different shape');
        return noEffect(receipt);
      }
      await tx.query(
        'INSERT INTO geo.gazetteer_boundary_candidate (candidate_id, subject_id, snapshot) VALUES ($1, $2, $3)',
        [boundaryCandidateId, subjectId, boundary],
      );
      return { value: receipt, events: [{ type: PLACE_BOUNDARY_PROPOSED, subject: subjectId, data: receipt }] };
    },
  );
  command.record?.(result);
  return result.value;
}

async function selectBoundary(
  tx: CommandTransaction,
  evidence: PlaceWriteEvidence,
  subjectId: string,
  boundaryCandidateId: string,
  place: PlaceSnapshot,
): Promise<void> {
  const { rows } = await tx.query<{ snapshot: PlaceBoundary }>(
    'SELECT snapshot FROM geo.gazetteer_boundary_candidate WHERE candidate_id = $1 AND subject_id = $2',
    [boundaryCandidateId, subjectId],
  );
  const boundary = rows[0]?.snapshot;
  if (!boundary || !(await evidence.isSourceCurrent(tx, boundary.source)))
    throw new PlaceNotFoundError('Boundary candidate is unavailable');
  const { source, wikidataId } = boundary;
  if (
    (place.kind !== 'administrativeArea' && place.kind !== 'city') ||
    wikidataId !== place.source.external_id ||
    !place.japanMunicipalityCodes?.some(({ code }) => code.slice(0, 5) === source.external_id)
  )
    throw new PlaceConflictError('Administrative boundary has no matching municipality reference');

  const recorded = (
    await tx.query<{ wikidata_id: string; record_revision: string; digest: string }>(
      'SELECT wikidata_id, record_revision, digest FROM geo.gazetteer_boundary_binding WHERE source = $1 AND external_id = $2',
      [source.source, source.external_id],
    )
  ).rows[0];
  if (
    recorded &&
    (recorded.wikidata_id !== wikidataId ||
      recorded.record_revision > source.record_revision ||
      (recorded.record_revision === source.record_revision && recorded.digest !== source.digest))
  )
    throw new PlaceConflictError('Boundary correspondence or source revision has changed');

  await tx.query(
    `INSERT INTO geo.gazetteer_boundary_binding (source, external_id, wikidata_id, record_revision, digest)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (source, external_id) DO UPDATE SET record_revision = EXCLUDED.record_revision, digest = EXCLUDED.digest`,
    [source.source, source.external_id, wikidataId, source.record_revision, source.digest],
  );
}

type Head = {
  version_id: string;
  generation: string;
  retirement: PlaceRetirement['transition'] | null;
  external_id: string;
};
type Correspondence = {
  subject_id: string;
  record_revision: string;
  digest: string;
  version_id: string;
  retirement: PlaceRetirement['transition'] | null;
};

async function head(tx: CommandTransaction, subjectId: string): Promise<Head | undefined> {
  return (
    await tx.query<Head>(
      `SELECT h.version_id, h.generation, h.retirement, c.external_id
     FROM geo.gazetteer_head h JOIN geo.gazetteer_version v USING(version_id)
     JOIN geo.gazetteer_candidate c USING(candidate_id) WHERE h.subject_id = $1`,
      [subjectId],
    )
  ).rows[0];
}

async function correspondence(tx: CommandTransaction, source: PlaceSource): Promise<Correspondence | undefined> {
  return (
    await tx.query<Correspondence>(
      'SELECT subject_id, record_revision, digest, version_id, retirement FROM geo.gazetteer_correspondence WHERE source = $1 AND external_id = $2',
      [source.source, source.external_id],
    )
  ).rows[0];
}

async function resolveParents(
  tx: CommandTransaction,
  evidence: PlaceWriteEvidence,
  input: PlaceAdoption,
  snapshot: PlaceSnapshot,
) {
  for (const parent of input.parents) {
    const claim = snapshot.parents.find((entry) => entry.claimId === parent.claimId);
    const subject = await evidence.inspectSubject(tx, parent.subjectId);
    if (!claim || !subject || subject.redirect || !placeTypes.has(subject.type))
      throw new PlaceConflictError('Parent must match current source evidence and a current Place subject');
    const binding = await correspondence(tx, { ...snapshot.source, external_id: claim.externalId });
    const selected = await head(tx, parent.subjectId);
    if (binding?.subject_id !== parent.subjectId || binding.retirement || selected?.version_id !== binding.version_id)
      throw new PlaceConflictError('Parent source has a different or inactive correspondence');
  }
  const parents = input.parents.map(({ subjectId }) => subjectId);
  if (!parents.length) return parents;

  const ancestors = await tx.query<{ subject_id: string }>(
    `WITH RECURSIVE ancestors(subject_id) AS (
       SELECT unnest($1::uuid[])
       UNION
       SELECT unnest(v.parents)
       FROM ancestors a JOIN geo.gazetteer_head h USING(subject_id)
       JOIN geo.gazetteer_version v USING(version_id)
       WHERE h.retirement IS NULL
     ) SELECT subject_id FROM ancestors LIMIT 129`,
    [parents],
  );
  if (ancestors.rows.length > 128 || ancestors.rows.some((row) => row.subject_id === input.subjectId))
    throw new PlaceConflictError('Place hierarchy has a cycle or exceeds the review bound');
  return parents;
}

function selectionEvent(subjectId: string, beforeVersionId: string | null, afterVersionId: string | null) {
  return {
    type: PLACE_SELECTION_CHANGED,
    subject: subjectId,
    data: { kind: 'place', targetId: subjectId, beforeVersionId, afterVersionId },
  };
}

export async function adoptPlaceImport(
  pool: Pool,
  input: PlaceAdoption,
  command: PlaceCommand,
  evidence: PlaceWriteEvidence,
): Promise<PlaceVersionRef> {
  validatePlaceAdoption(input);
  const { subjectId, candidateId, expectedVersionId, previousSourceSubjectId, geometry } = input;
  const result = await runCommand(
    pool,
    options(command, subjectId, 'geo:manage', 'geo.place.adopt'),
    async (tx, { transactionId, time }) => {
      const { rows } = await tx.query<{ snapshot: PlaceSnapshot }>(
        'SELECT snapshot FROM geo.gazetteer_candidate WHERE subject_id = $1 AND candidate_id = $2',
        [subjectId, candidateId],
      );
      const snapshot = rows[0]?.snapshot;
      if (!snapshot) throw new PlaceNotFoundError('Place candidate is unavailable');
      await requireSubject(tx, evidence, subjectId, snapshot.kind);
      if (!(await evidence.isSourceCurrent(tx, snapshot.source))) throw new PlaceNotFoundError('Source is unavailable');

      const current = await head(tx, subjectId);
      if ((current?.version_id ?? null) !== expectedVersionId)
        throw new PlaceConflictError('Place changed since review');
      if (current?.retirement?.kind === 'split' || current?.retirement?.kind === 'merge')
        throw new PlaceConflictError('The historical identity cannot be reselected');

      const source = snapshot.source;
      if (current && current.external_id !== source.external_id && current.retirement?.kind !== 'correction')
        throw new PlaceConflictError('Retire the previous source correspondence as a correction first');
      const binding = await correspondence(tx, source);
      if (binding && binding.subject_id !== subjectId) {
        const transition = binding.retirement;
        const allowed =
          transition?.kind === 'correction' ||
          (transition?.kind === 'merge' && transition.successorId === subjectId) ||
          (transition?.kind === 'split' && transition.successorIds.includes(subjectId));
        if (previousSourceSubjectId !== binding.subject_id || !allowed)
          throw new PlaceConflictError('Source is already bound to a different Subject');
      } else if (previousSourceSubjectId !== undefined) {
        throw new PlaceConflictError('Source correspondence changed since review');
      }
      if (
        binding &&
        (BigInt(source.record_revision) < BigInt(binding.record_revision) ||
          (source.record_revision === binding.record_revision && source.digest !== binding.digest))
      )
        throw new PlaceConflictError('Source revision is stale or conflicts with the recorded digest');

      const parents = await resolveParents(tx, evidence, input, snapshot);
      const pointClaim = geometry && 'claimId' in geometry ? geometry.claimId : null;
      const boundaryCandidateId = geometry && 'boundaryCandidateId' in geometry ? geometry.boundaryCandidateId : null;
      if (pointClaim && !snapshot.points.some(({ claimId }) => claimId === pointClaim))
        throw new PlaceConflictError('Selected geometry is absent from the cited observation');
      if (boundaryCandidateId) await selectBoundary(tx, evidence, subjectId, boundaryCandidateId, snapshot);
      const versionId = derivedId(VERSION_NAMESPACE, transactionId, routeOf(subjectId)!);
      const generation = (BigInt(current?.generation ?? '0') + 1n).toString();
      await tx.query(
        `INSERT INTO geo.gazetteer_version
       (version_id, subject_id, candidate_id, previous_version_id, generation, selected_at, parents, geometry_version_id, parent_claims, geometry_claim_id, boundary_candidate_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)`,
        [
          versionId,
          subjectId,
          candidateId,
          expectedVersionId,
          generation,
          authoritativeTimeValue(time),
          parents,
          geometry ? versionId : null,
          JSON.stringify(input.parents),
          pointClaim,
          boundaryCandidateId,
        ],
      );
      await tx.query(
        `INSERT INTO geo.gazetteer_head (subject_id, version_id, generation) VALUES ($1, $2, $3)
       ON CONFLICT (subject_id) DO UPDATE SET version_id = EXCLUDED.version_id, generation = EXCLUDED.generation, retirement = NULL, retirement_id = NULL`,
        [subjectId, versionId, generation],
      );
      await tx.query(
        `INSERT INTO geo.gazetteer_correspondence (source, external_id, subject_id, version_id, record_revision, digest)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (source, external_id) DO UPDATE SET
         subject_id = EXCLUDED.subject_id, version_id = EXCLUDED.version_id,
         record_revision = EXCLUDED.record_revision, digest = EXCLUDED.digest, retirement = NULL`,
        [source.source, source.external_id, subjectId, versionId, source.record_revision, source.digest],
      );
      await replaceSearchKeys(tx, subjectId, snapshot, input.parents);
      const before = current && !current.retirement ? current.version_id : null;
      return { value: { subjectId, versionId }, events: [selectionEvent(subjectId, before, versionId)] };
    },
  );
  command.record?.(result);
  return result.value;
}

export async function retirePlace(
  pool: Pool,
  input: PlaceRetirement,
  command: PlaceCommand,
  evidence: PlaceWriteEvidence,
): Promise<{ subjectId: string; retiredVersionId: string }> {
  validatePlaceRetirement(input);
  const { subjectId, expectedVersionId, transition } = input;
  const result = await runCommand(
    pool,
    options(command, subjectId, 'geo:manage', 'geo.place.retire'),
    async (tx, { transactionId }) => {
      const current = await head(tx, subjectId);
      if (!current || current.retirement || current.version_id !== expectedVersionId)
        throw new PlaceConflictError('Place changed since review');

      const subject = await evidence.inspectSubject(tx, subjectId);
      if (transition.kind === 'merge') {
        if (subject?.redirect !== transition.successorId)
          throw new PlaceConflictError('Native identity merge is unconfirmed');
        await requireSubject(tx, evidence, transition.successorId, 'place');
      } else {
        if (subject?.redirect || (!subject && transition.kind !== 'withdrawal'))
          throw new PlaceConflictError('Current Subject identity is unavailable');
        if (transition.kind === 'split') {
          for (const successor of transition.successorIds) await requireSubject(tx, evidence, successor, 'place');
        }
      }
      const retirementId = derivedId(VERSION_NAMESPACE, transactionId, routeOf(subjectId)!);
      await tx.query(
        'INSERT INTO geo.gazetteer_retirement (retirement_id, subject_id, version_id, transition) VALUES ($1, $2, $3, $4)',
        [retirementId, subjectId, expectedVersionId, transition],
      );
      await tx.query(
        'UPDATE geo.gazetteer_head SET retirement = $2, retirement_id = $3, generation = generation + 1 WHERE subject_id = $1',
        [subjectId, transition, retirementId],
      );
      await tx.query(
        'UPDATE geo.gazetteer_correspondence SET retirement = $2 WHERE source = $3 AND external_id = $4 AND version_id = $1',
        [expectedVersionId, transition, 'wikidata', current.external_id],
      );
      await replaceSearchKeys(tx, subjectId);
      return {
        value: { subjectId, retiredVersionId: expectedVersionId },
        events: [selectionEvent(subjectId, expectedVersionId, null)],
      };
    },
  );
  command.record?.(result);
  return result.value;
}
