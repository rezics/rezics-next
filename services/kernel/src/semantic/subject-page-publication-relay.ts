import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import {
  currentCommand,
  runCommand,
  noEffect,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import { projectBatch } from '../events/log.ts';
import type { Relay } from '../events/relays.ts';
import { SEMANTIC_LOCATOR_ADVANCED } from './erasure-locator-receipt.ts';
import { createRelationDestinations, type RelationDestinations } from './relation-destinations.ts';
import { partitionOf } from '../route/route.ts';
import type { SourceFenceEventData } from '../content/source-fence-events.ts';
import { advanceLinkDate } from './link-date.ts';
import { fenceKey } from './fences.ts';
import {
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_REPAIR_REQUESTED,
  SUBJECT_PAGE_REPAIR_QUEUED,
  SUBJECT_PAGE_WORK_COMMITTED,
} from './events.ts';
import {
  applySubjectPageDependencyDelta,
  applySubjectPageDependencyPage,
  confirmInitialDependencies,
  type ReceivedDependency,
  applySubjectPageOwnerChange,
  enqueueSubjectPageRepair,
  type OwnerKey,
  type SubjectKey,
  type EvidenceTime,
} from './subject-page-publication-store.ts';
type Delta = ReceivedDependency;
type Delivery = { subject: SubjectKey; owner: OwnerKey; changeId: string; eventId: string; time: EvidenceTime };
const FENCE = 'com.rezics.content.source_fence.taken_down.v1' as const;

function interested({ type }: { type: string }) {
  return (
    type === FENCE ||
    (type.startsWith('com.rezics.semantic.subject_page.') &&
      type !== SUBJECT_PAGE_REPAIR_QUEUED &&
      type !== SUBJECT_PAGE_WORK_COMMITTED)
  );
}

/** Private to the basis-free reverse membership command below. Its only write before this point
 * is subject_page_owner_dependency, which has no role, deferred capture or producer callback.
 * A general source cannot use an empty read before its deferred role capture runs. */
async function dependencyProgress(tx: CommandTransaction): Promise<CommandEvent[]> {
  const { partition, basis, authorization } = currentCommand(tx);
  const events: CommandEvent[] = [{ type: SUBJECT_PAGE_WORK_COMMITTED, data: { partition, kind: 'dependency' } }];
  if (basis || authorization) return events;
  // This serializable command must advance this very row once or roll back with its receipt.
  // Never replace an existing frontier. The ordinary registered effect handles every miss.
  const receipt = await tx.query<{ position: string }>(
    `INSERT INTO semantic.erasure_delivery(partition_no,source_position,complete)
       SELECT h.partition_no,h.position+1,true FROM core.partition h
        WHERE h.partition_no=$1 AND h.write_state='active'
          AND NOT EXISTS (SELECT FROM semantic.erasure_source_commit c
                           WHERE c.partition_no=$1 AND c.epoch=h.epoch AND c.position=h.position+1)
          AND NOT EXISTS (SELECT FROM semantic.erasure_locator l
                           WHERE l.partition_no=$1 AND l.delivery_position=h.position+1)
     ON CONFLICT (partition_no,source_position) DO NOTHING
     RETURNING lpad(source_position::text,19,'0') AS position`,
    [partition],
  );
  const terminal = receipt.rows[0];
  if (terminal) events.push({ type: SEMANTIC_LOCATOR_ADVANCED, data: { position: terminal.position } });
  return events;
}

/** projectBatch releases the source checkout before any idempotent destination commit. */
export function createSubjectPagePublicationRelay({
  pool,
  clock,
  destinations = createRelationDestinations(),
}: {
  pool: Pool;
  clock: KernelClock;
  destinations?: RelationDestinations;
}): Relay {
  const write = async (partition: number, rows: readonly ReceivedDependency[]) => {
    if (await confirmInitialDependencies(pool, partition, rows)) return;
    await runCommand(pool, { maintenance: true, partition, clock }, async (tx) => {
      const { installed, outbox } = await applySubjectPageDependencyPage(tx, rows);
      if (!installed) return noEffect(null);
      return { value: null, events: outbox.length ? outbox : await dependencyProgress(tx) };
    });
  };
  return {
    consumer: 'semantic_subject_page_publication',
    projectionPage: {
      unaffected: (envelopes) => envelopes.every(({ events }) => !events.some(interested)),
      async receive(sources) {
        // Never split the ordered duties of one source. Pick at most one
        // destination for this grant and return the others to normal rotation.
        const groups = new Map<number, Map<number, Delta>>();
        for (const [home, slice] of sources) {
          const duties = slice.flatMap((e) => e.events.filter(interested));
          if (duties.length !== 1 || duties[0]!.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED) continue;
          const event = duties[0]!;
          const { deltas } = event.data as { deltas: Delta[] };
          if (deltas.length !== 1 || partitionOf(deltas[0]!.subject.route) !== home) continue;
          const delta = deltas[0]!;
          const target = partitionOf(delta.owner.route);
          const group = groups.get(target) ?? new Map<number, Delta>();
          group.set(home, { ...delta, eventId: event.id });
          groups.set(target, group);
        }
        const page = [...groups].sort((a, b) => b[1].size - a[1].size)[0];
        if (!page || page[1].size < 2) return new Set<number>();
        const [partition, group] = page;
        await destinations.dependencies(partition, [...group.values()], write);
        return new Set(group.keys());
      },
    },
    run(partition) {
      return projectBatch(pool, {
        partition,
        consumer: 'semantic_subject_page_publication',
        async apply(envelopes) {
          for (const envelope of envelopes)
            for (const event of envelope.events) {
              if (event.type === SUBJECT_PAGE_DEPENDENCIES_CHANGED) {
                const { deltas } = event.data as { deltas: Delta[] };
                if (deltas.length === 1) {
                  const delta = deltas[0]!;
                  const receiver = partitionOf(delta.owner.route);
                  const rows = [{ ...delta, eventId: event.id }];
                  if (partitionOf(delta.subject.route) === partition)
                    await destinations.dependencies(receiver, rows, write);
                  else await write(receiver, rows);
                  continue;
                }
                for (const delta of deltas)
                  await runCommand(
                    pool,
                    { maintenance: true, partition: partitionOf(delta.owner.route), clock },
                    async (tx) => {
                      const outbox: CommandEvent[] = [];
                      // Retain the admitted envelope identity for replay of this exact membership version.
                      await applySubjectPageDependencyDelta(tx, { ...delta, eventId: event.id, outbox });
                      return { value: null, events: outbox.length ? outbox : await dependencyProgress(tx) };
                    },
                  );
              } else if (event.type === SUBJECT_PAGE_REPAIR_REQUESTED) {
                const delivery = event.data as Delivery;
                await runCommand(
                  pool,
                  { maintenance: true, partition: partitionOf(delivery.subject.route), clock },
                  async (tx) => {
                    const first = await enqueueSubjectPageRepair(tx, { subject: delivery.subject, cause: 'owner', delivery });
                    const outbox = first && delivery.owner.kind === 'source-fence'
                      ? await advanceLinkDate(tx, delivery.subject.id, delivery.owner.key)
                      : [];
                    return {
                      value: null,
                      events: [
                        ...outbox,
                        {
                          type: SUBJECT_PAGE_WORK_COMMITTED,
                          data: { partition: partitionOf(delivery.subject.route), kind: 'delivery' },
                        },
                      ],
                    };
                  },
                );
              } else if (event.type === FENCE) {
                const data = event.data as SourceFenceEventData<typeof FENCE>;
                const owner: OwnerKey = { kind: 'source-fence', route: data.route, key: fenceKey(data) };
                const known = !!data.takenDownAt && !!data.takedownId;
                await runCommand(
                  pool,
                  { maintenance: true, partition: partitionOf(owner.route), clock },
                  async (tx) => {
                    await applySubjectPageOwnerChange(tx, {
                      owner,
                      changeId: known ? data.takedownId! : event.id,
                      time: known
                        ? { effectiveAt: data.takenDownAt!, evidence: 'known' }
                        : { effectiveAt: null, evidence: 'missing' },
                    });
                    return {
                      value: null,
                      events: [
                        {
                          type: SUBJECT_PAGE_WORK_COMMITTED,
                          data: { partition: partitionOf(owner.route), kind: 'owner' },
                        },
                      ],
                    };
                  },
                );
              } else if (
                event.type.startsWith('com.rezics.semantic.subject_page.') &&
                event.type !== SUBJECT_PAGE_REPAIR_QUEUED &&
                event.type !== SUBJECT_PAGE_WORK_COMMITTED
              ) {
                throw new Error(`Unsupported subject page publication event: ${event.type}`);
              }
            }
        },
      });
    },
  };
}
