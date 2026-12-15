import type { Pool } from 'pg';
import {
  isProjectionCommandDeclined,
  runProjectionReservation,
  type CommandOutcome,
  type CommandTransaction,
} from '../command/command.ts';
import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LINKS_CHANGED, SUBJECT_PAGE_DEPENDENCIES_CHANGED } from './events.ts';
import { subjectBirthOriginal } from './subject-birth-original.ts';
import { labelOrderKey } from './link-keys.ts';
import {
  linksUnaffected,
  mayHaveMinimizedRelationPublication,
  relationRelayFootprint,
} from './link-projection-inputs.ts';
import { RelationPublicationSourceUnavailableError, type RelationSourceEvent } from './relation-publication.ts';
import type { ReceivedDependency } from './subject-page-publication-store.ts';
import readHolders from './links-initial-holders.sql';
import claimInverse from './links-claim-initial-inverse.sql';

/** An entire ordered slice has exactly one holder and one inverse duty.
 * An unrelated maintenance tail is common after the holder has committed. */
export function initialLink(slice: readonly Envelope[]) {
  if (slice.some(mayHaveMinimizedRelationPublication)) return;
  const affected = slice.filter((e) => !linksUnaffected([e]));
  const origin = affected[0];
  if (!origin || affected.length !== 1 || !relationRelayFootprint(origin)?.ordinary) return;
  const original = subjectBirthOriginal(origin);
  if (!original) return;
  const { route, subject, ids } = original;
  const [, changed, dependencies] = origin.events;
  if (
    origin.events.length !== 3 ||
    changed?.type !== LINKS_CHANGED ||
    dependencies?.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED
  )
    return;
  const { subject: holder, changes, revision, security_revision } = changed.data as RelationSourceEvent;
  const [edge] = changes;
  if (
    holder !== subject ||
    revision !== 1 ||
    security_revision !== 0 ||
    changes.length !== 1 ||
    !edge?.target ||
    edge.target === subject ||
    !edge.present ||
    !edge.project_outbound ||
    !edge.slot_id ||
    routeOf(edge.slot_id) !== route ||
    routeOf(edge.statement) !== route ||
    edge.outbound_order !== 'name' ||
    edge.context_id !== undefined ||
    edge.suppressed ||
    edge.value !== 'value' ||
    edge.external !== null ||
    edge.filter_value !== '00000000-0000-0000-0000-000000000000' ||
    !edge.source_type ||
    edge.source_type === 'schema:Quotation'
  )
    return;
  return { ...original, edge, target: edge.target, eventId: ids[0]!, after: slice[0]!.position - 1n };
}

type Initial = NonNullable<ReturnType<typeof initialLink>>;

/** Bind the entire dependency event, including the received event ID. A
 * relation with a second owner, a fence or another component stays separate. */
export function initialLinkDependency(link: Initial) {
  const event = link.origin.events[2]!;
  const { deltas } = event.data as { deltas: (ReceivedDependency & { changeId: string })[] };
  const [delta] = deltas;
  if (
    deltas.length !== 1 ||
    !delta?.present ||
    delta.sourceVersion !== '1' ||
    delta.subject.id !== link.subject ||
    delta.subject.route !== link.route ||
    delta.owner.kind !== 'subject' ||
    delta.owner.key !== link.target ||
    delta.owner.route !== routeOf(link.target) ||
    delta.component.kind !== 'relation' ||
    delta.component.key !== link.edge.statement ||
    delta.time.evidence !== 'known' ||
    !delta.time.effectiveAt
  )
    return;
  return { ...delta, eventId: event.id };
}

export type InitialTarget =
  | { id: string; order: string; type: string }
  | { id: string; claim: (tx: CommandTransaction, transactionId: string) => Promise<ReceivedDependency[]> };

/** Only the target has been written. Prove every original and its actual
 * receiving row inside that transaction. No holder or checkpoint is lent. */
function inverseFirst(links: Initial[]): InitialTarget {
  const target = links[0]!.target;
  const records = links.map(({ origin, route, subject, edge }) => ({
    home: origin.partition,
    epoch: origin.epoch,
    pos: String(origin.position),
    events: origin.events.map(({ id, type, data }) => ({ id, type, data })),
    route,
    holder: subject,
    property: edge.property,
    statement: edge.statement,
    slot: edge.slot_id,
  }));
  return {
    id: target,
    async claim(tx, transactionId) {
      const { rows } = await tx.query<{ partition_no: number; dependency_ready: boolean }>({
        name: 'semantic_links_claim_initial_inverse_v1',
        text: claimInverse.sql,
        values: [JSON.stringify(records), routeOf(target), target, transactionId],
      });
      if (rows.length !== links.length) throw new RelationPublicationSourceUnavailableError();
      const ready = new Set(rows.filter((row) => row.dependency_ready).map((row) => row.partition_no));
      return links.flatMap((link) => (ready.has(link.origin.partition) ? (initialLinkDependency(link) ?? []) : []));
    },
  };
}
type Holder = {
  partition_no: number;
  prepared: boolean;
  order_key: string | null;
  target_type: string | null;
  dependency_ready: boolean;
};
export type InitialHolderCommit =
  | Pick<CommandOutcome<unknown>, 'transactionId' | 'position'>
  | Awaited<ReturnType<typeof runProjectionReservation>>;

/** The target's owner provided the visible name and type for this attempt.
 * A private holder has its own transaction, never the author's position.
 * Only a definite pre-commit refusal can switch to the ordinary writer. */
export async function receiveInitialHolder(
  pool: Pool,
  link: Initial,
  target: { type: string; labels: Record<string, string> },
  ordinary: () => Promise<InitialHolderCommit>,
): Promise<InitialHolderCommit> {
  const { origin, after } = link;
  if (origin.position !== after + 1n || !initialLinkDependency(link)) return ordinary();
  const payload = {
    epoch: origin.epoch,
    position: String(origin.position),
    events: origin.events.map(({ id, type, data }) => ({ id, type, data })),
    order: labelOrderKey(target.labels),
    type: target.type,
  };
  if (Buffer.byteLength(JSON.stringify(payload)) > 256 * 1024) return ordinary();
  try {
    return await runProjectionReservation(pool, {
      partition: origin.partition,
      operation: 'semantic_initial_holder',
      payload,
    });
  } catch (error) {
    if (!isProjectionCommandDeclined(error)) throw error;
    return ordinary();
  }
}
type Candidate = Initial & { commit?: InitialHolderCommit };
type Group = {
  writing: Map<number, { link: Initial; holder: Promise<InitialHolderCommit> }>;
  result?: Promise<Set<number>>;
};

/** Invitations can only split a normal ordered grant after its holder page.
 * They carry no authority. Loss or expiry leaves the native receipt path. */
export function initialLinkPage(
  pool: Pool,
  receive: (target: InitialTarget, origins: Envelope[], dependencies: ReceivedDependency[]) => Promise<boolean>,
  receivePageDependencies = false,
) {
  const invited = new Map<number, string>();
  const active = new Map<string, Group>();
  let priority = false;
  async function deliver(cohort: Candidate[]) {
    const covered = new Set<number>();
    const { rows } = await pool.query<Holder>({
      name: 'semantic_links_initial_holders_v4',
      text: readHolders.sql,
      values: [
        cohort.map((i) => i.origin.partition),
        cohort.map((i) => i.origin.epoch),
        cohort.map((i) => String(i.after)),
        cohort.map((i) => String(i.origin.position)),
        cohort.map((i) => i.eventId),
        cohort.map((i) => `out:${i.route}:0`),
        cohort.map((i) => i.route),
        cohort.map((i) => i.subject),
        cohort.map((i) => i.edge.property),
        cohort.map((i) => i.edge.statement),
        cohort.map((i) => i.target),
        cohort.map((i) => i.edge.slot_id),
        cohort.map((i) => i.commit?.transactionId ?? null),
        cohort.map((i) => i.origin.events[2]!.id),
        cohort.map((i) => (i.commit && 'position' in i.commit ? String(i.commit.position) : null)),
      ],
    });
    const states = new Map(rows.map((r) => [r.partition_no, r]));
    const pending = cohort.filter((i) => states.get(i.origin.partition)?.prepared === false);
    const sample = rows.find((r) => r.prepared);
    const prepared = cohort.filter((i) => {
      const row = states.get(i.origin.partition);
      return row?.prepared && row.order_key === sample?.order_key && row.target_type === sample?.target_type;
    });
    const dependencies = prepared.flatMap((i) =>
      states.get(i.origin.partition)?.dependency_ready ? (initialLinkDependency(i) ?? []) : [],
    );
    if (
      sample?.order_key != null &&
      sample.target_type !== null &&
      (prepared.length >= 2 || (cohort.length === 1 && dependencies.length === 1)) &&
      (await receive(
        { id: prepared[0]!.target, order: sample.order_key, type: sample.target_type },
        prepared.map((i) => i.origin),
        dependencies,
      ))
    ) {
      for (const i of prepared) covered.add(i.origin.partition);
    }
    return { pending, covered, prepared: prepared.length };
  }

  // Close at the first committed holder. Every participant already has its
  // own grant and is writing, bounded by the native command deadline. No
  // source checkout, priority request or future scheduler turn is awaited.
  async function flush(group: Group) {
    const admitted = [...group.writing.values()];
    if (priority || admitted.length < 2) return new Set<number>();
    const results = await Promise.allSettled(admitted.map((entry) => entry.holder));
    const ready = results.flatMap((result, index) =>
      result.status === 'fulfilled' ? [{ ...admitted[index]!.link, commit: result.value }] : [],
    );
    return ready.length < 2 ? new Set<number>() : (await deliver(ready)).covered;
  }

  return {
    async join(
      link: Initial,
      holder: Promise<InitialHolderCommit>,
      invited: boolean,
    ): Promise<'joined' | 'solo' | 'retry'> {
      const group: Group = active.get(link.target) ?? { writing: new Map() };
      const home = link.origin.partition;
      if (priority || group.writing.size >= 32 || group.writing.has(home)) {
        await holder;
        return 'solo';
      }
      active.set(link.target, group);
      group.writing.set(home, { link, holder });
      let commit: InitialHolderCommit;
      try {
        commit = await holder;
      } catch (error) {
        group.writing.delete(home);
        if (!group.writing.size && active.get(link.target) === group) active.delete(link.target);
        throw error;
      }
      if (!group.result) {
        active.delete(link.target);
        // A sole private holder can still share the target commit with its
        // own Page dependency. An invitation reserves the original split.
        if (group.writing.size === 1 && !priority && !invited && receivePageDependencies && 'through' in commit) {
          const { covered } = await deliver([{ ...link, commit }]);
          return covered.has(home) ? 'joined' : 'solo';
        }
        group.result = flush(group);
      }
      if ((await group.result).has(home)) return 'joined';
      return group.writing.size > 1 ? 'retry' : 'solo';
    },
    priority(busy: boolean) {
      priority = busy;
      if (busy) invited.clear();
    },
    take(home: number) {
      const id = invited.get(home);
      invited.delete(home);
      return id;
    },
    async receive(sources: ReadonlyMap<number, readonly Envelope[]>) {
      const covered = new Set<number>();
      if (sources.size > 32) return covered;
      const groups = new Map<string, Initial[]>();
      for (const [home, slice] of sources) {
        invited.delete(home);
        const link = initialLink(slice);
        if (!link || link.origin.partition !== home || partitionOf(routeOf(link.target)!) === home) continue;
        const group = groups.get(link.target) ?? [];
        group.push(link);
        groups.set(link.target, group);
      }
      const cohort = [...groups.values()].sort((a, b) => b.length - a.length)[0];
      if (!cohort || cohort.length < 2) return covered;
      const { pending, covered: received, prepared } = await deliver(cohort);
      // A discovery grant already owns this complete, ordered source set.
      // Take the target once here, instead of depending on the overlap of
      // later scalar grants. Never grant a second receiver in the same turn.
      if (receivePageDependencies && !priority && prepared < 2) {
        const fresh = pending.filter((i) => i.origin.position === i.after + 1n && initialLinkDependency(i));
        if (
          fresh.length >= 2 &&
          (await receive(
            inverseFirst(fresh),
            fresh.map((i) => i.origin),
            [],
          ))
        ) {
          // Ordinary replay owes every holder, even after a lost commit reply.
          return covered;
        }
      }
      // Never hold a singleton waiting for arrivals or defer a prepared page.
      if (pending.length >= 4) for (const i of pending) invited.set(i.origin.partition, i.eventId);
      return received;
    },
  };
}
