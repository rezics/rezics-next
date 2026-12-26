import type { Pool, PoolClient } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import {
  BATCH_ENVELOPES,
  readCommittedProjectionEnvelope,
  readProjectorEnvelopePage,
  type Envelope,
} from '../events/log.ts';
import { RELATION_PUBLICATION_PROGRESS } from './events.ts';
import { relationRelayFootprint } from './link-projection-inputs.ts';
import readWaits from './links-blocked-publication-homes.sql';
import refreshBasis from './links-refresh-sparse-basis.sql';
import completeScan from './links-complete-sparse-scan.sql';
import lockDispatch from './links-lock-sparse-dispatch.sql';
import deferPublication from './links-defer-sparse-publication.sql';
import readDeferred from './links-read-sparse-deferred.sql';
import acknowledgeDeferred from './links-ack-sparse-deferred.sql';
import finishDeferred from './links-finish-sparse-deferred.sql';
import saveScan from './links-save-sparse-scan.sql';
import directSubjects from './links-sparse-direct-subjects.sql';
import overlapsEarlier from './links-sparse-overlap.sql';
import { withReadTransaction } from './read.ts';
import { readRelationPublication } from './relation-publication.ts';
import { readOrdinaryLinkDeliveries } from './ordinary-link-delivery.ts';

export function readRelationWaits(client: PoolClient, consumer: string, homes: number[]) {
  return readWaits.run(client, { consumer, homes });
}

type IdentityBasis = Record<string, [epoch: number, generation: string]>;
type Deferred = (typeof readDeferred)['~reylo']['input'];
type ScanPlan = {
  refresh?: (typeof refreshBasis)['~reylo']['input'];
  save?: (typeof saveScan)['~reylo']['input'];
  dispatch?: Envelope;
  ordinary?: boolean;
  subjects?: string[];
  deferred?: Deferred;
  checkDeferred?: Deferred & { ordered: boolean };
  finished?: (typeof finishDeferred)['~reylo']['input'];
  proof?: (typeof lockDispatch)['~reylo']['input'];
};

/** The original checkpoint stays parked. Each page records only skipped dependencies and its own scan position. */
export async function scanRelationPublications(
  pool: Pool,
  consumer: string,
  envelopes: readonly Envelope[],
  { resumeDeferred = true } = {},
) {
  const head = envelopes[0]!;
  const page = await withReadTransaction<ScanPlan | undefined>(pool, async (client) => {
    const [wait] = await readRelationWaits(client, consumer, [head.partition]);
    if (wait?.epoch !== head.epoch || wait.barrier || !wait.generation || wait.basis_state === 'unavailable') return;
    if (!wait.checkpoint_position || BigInt(wait.checkpoint_position) !== head.position - 1n) return;
    const origin = { partition: head.partition, epoch: head.epoch, origin: String(head.position) };
    if (wait.basis_state === 'changed') return { refresh: origin };
    const previous = wait.scanned_through ?? String(head.position);
    const stored = (wait.identity_basis ?? {}) as IdentityBasis;
    if (resumeDeferred && wait.deferred_position && wait.deferred_revision) {
      const deferred = { ...origin, candidate: wait.deferred_position, revision: wait.deferred_revision };
      const state = await readDeferred.run(client, deferred);
      if (!state) return;
      if (state.phase === 'complete') return { finished: deferred };
      const canResume = state.phase === 'armed' || state.phase === 'projected';
      if (state.phase !== 'settling' && (!canResume || state.usable !== true || state.withheld))
        return { checkDeferred: { ...deferred, ordered: !canResume || state.usable !== true } };
      const dispatch = await readCommittedProjectionEnvelope(
        client,
        { partition: head.partition, epoch: head.epoch, position: BigInt(deferred.candidate) },
        BATCH_ENVELOPES,
        'projector',
      );
      if (!dispatch || !relationRelayFootprint(dispatch)?.marked)
        return { checkDeferred: { ...deferred, ordered: true } };
      return {
        dispatch,
        deferred,
        proof: { ...origin, candidate: deferred.candidate, through: previous, basis: stored },
      };
    }
    if (!wait.pending_through) return;
    const barrier = {
      ...origin,
      generation: wait.generation,
      previous,
      through: previous,
      barrier: true,
      subjects: [],
      witnesses: [] as string[],
      redirects: {},
      previous_basis: stored,
      identity_basis: {},
    };
    const footprint = relationRelayFootprint(head);
    if (!footprint?.marked) return { save: barrier };
    const earlier = new Map<string, bigint>();
    if (!wait.scanned_through) for (const subject of footprint.subjects) earlier.set(subject, head.position);
    const after = BigInt(previous);
    const through = BigInt(wait.pending_through);
    const intake =
      after === head.position ? envelopes.filter(({ position }) => position > after && position <= through) : [];
    const candidates = intake.length
      ? intake
      : await readProjectorEnvelopePage(client, { partition: head.partition, epoch: head.epoch, after, through });
    if (!candidates.length) return { save: barrier };
    const delivered = await readOrdinaryLinkDeliveries(client, candidates[0]!, candidates.at(-1)!);

    let scanned = after;
    let dispatch: Envelope | undefined;
    let addressed: string[] = [];
    let ordinary = false;
    let stopped = false;
    let needsWitness = false;
    const witnesses = new Set<string>();
    for (const candidate of candidates) {
      const scope = relationRelayFootprint(candidate);
      if (!scope) {
        stopped = true;
        break;
      }
      if (scope.marked) {
        const publication = await readRelationPublication(client, candidate);
        if (!publication) {
          stopped = true;
          break;
        }
        if (publication.phase === 'complete') {
          scanned = candidate.position;
          for (const subject of scope.subjects) witnesses.add(subject);
          continue;
        }
      } else if (scope.ordinary && delivered.get(String(candidate.position))?.pages.has('complete')) {
        scanned = candidate.position;
        for (const subject of scope.subjects) witnesses.add(subject);
        continue;
      }
      if (scope.marked || scope.ordinary) {
        const subjects = [...scope.subjects];
        if (!subjects.some((subject) => earlier.has(subject))) {
          const overlap = await overlapsEarlier.run(client, { ...origin, subjects });
          if (!overlap?.overlaps) {
            dispatch = candidate;
            addressed = subjects;
            ordinary = scope.ordinary;
            needsWitness = !overlap?.witnessed;
            for (const subject of subjects) witnesses.add(subject);
            break;
          }
        }
      }
      scanned = candidate.position;
      for (const subject of scope.subjects) if (!earlier.has(subject)) earlier.set(subject, candidate.position);
    }
    const direct = await directSubjects.run(client, { subjects: [...new Set([...earlier.keys(), ...witnesses])] });
    if (direct?.state === 'unavailable') return;
    if (direct?.state !== 'direct') return { save: barrier };
    const basis = direct.basis as IdentityBasis;
    const changed = Object.entries(basis).some(
      ([home, [epoch, generation]]) => stored[home]?.[0] !== epoch || stored[home]?.[1] !== generation,
    );
    return {
      ...(stopped || scanned !== after || !wait.scanned_through || changed || needsWitness
        ? {
            save: {
              ...barrier,
              through: String(scanned),
              barrier: stopped,
              subjects: [...earlier].map(([subject_id, position]) => ({ subject_id, blocked_from: String(position) })),
              witnesses: [...witnesses],
              redirects: direct.redirects as Record<string, number>,
              identity_basis: basis,
            },
          }
        : {}),
      ...(dispatch && {
        dispatch,
        ordinary,
        subjects: addressed,
        proof: {
          ...origin,
          candidate: String(dispatch.position),
          through: String(scanned),
          basis: { ...stored, ...basis },
        },
      }),
    };
  });
  if (page?.refresh) {
    await refreshBasis.run(pool, page.refresh);
    return;
  }
  if (page?.checkDeferred) {
    await acknowledgeDeferred.run(pool, page.checkDeferred);
    return;
  }
  if (page?.finished) {
    await finishDeferred.run(pool, page.finished);
    return;
  }
  if (page?.save && (await saveScan.run(pool, page.save)).length !== 1) return;
  if (!page?.dispatch || !page.proof) return;
  const { dispatch: envelope, proof } = page;
  return {
    envelope,
    ordinary: page.ordinary === true,
    deferred: page.deferred !== undefined,
    authorize: async (tx: CommandTransaction) => (await lockDispatch.run(tx, proof))?.current === true,
    async complete(tx: CommandTransaction) {
      await completeScan.run(tx, proof);
    },
    async defer() {
      if (page.deferred) {
        const state = await readDeferred.run(pool, page.deferred);
        if (state?.withheld && (state.phase === 'armed' || state.phase === 'projected')) {
          await acknowledgeDeferred.run(pool, { ...page.deferred, ordered: state.usable !== true });
        }
      } else if (page.subjects) {
        await runCommand(pool, { maintenance: true, partition: proof.partition }, async (tx) => {
          const [publicationId] = await deferPublication.run(tx, { ...proof, subjects: page.subjects! });
          if (!publicationId) return noEffect(undefined);
          return {
            value: undefined,
            events: [
              {
                type: RELATION_PUBLICATION_PROGRESS,
                data: { partition: proof.partition, publication_id: publicationId },
              },
            ],
          };
        });
      }
    },
  };
}
