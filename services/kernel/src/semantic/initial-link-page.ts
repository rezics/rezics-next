import type { Pool } from 'pg';
import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LINKS_CHANGED, SUBJECT_PAGE_DEPENDENCIES_CHANGED } from './events.ts';
import {
  linksUnaffected,
  mayHaveMinimizedRelationPublication,
  relationRelayFootprint,
} from './link-projection-inputs.ts';
import type { RelationSourceEvent } from './relation-publication.ts';
import readHolders from './links-initial-holders.sql';

/** An entire ordered slice has exactly one holder and one inverse duty.
 * An unrelated maintenance tail is common after the holder has committed. */
export function initialLink(slice: readonly Envelope[]) {
  if (slice.some(mayHaveMinimizedRelationPublication)) return;
  const affected = slice.filter((e) => !linksUnaffected([e]));
  const origin = affected[0];
  if (!origin || affected.length !== 1 || !relationRelayFootprint(origin)?.ordinary) return;
  const [birth, changed, dependencies] = origin.events;
  if (
    origin.events.length !== 3 ||
    birth?.type !== 'com.rezics.subject.created.v1' ||
    changed?.type !== LINKS_CHANGED ||
    dependencies?.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED
  )
    return;
  const { subject, changes, revision, security_revision } = changed.data as RelationSourceEvent;
  const route = routeOf(subject);
  const [edge] = changes;
  if (
    route === null ||
    (birth.data as { id: string }).id !== subject ||
    origin.events.some((event) => event.subject !== subject) ||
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
  return { origin, route, subject, edge, target: edge.target, eventId: birth.id, after: slice[0]!.position - 1n };
}

type Initial = NonNullable<ReturnType<typeof initialLink>>;

export type InitialTarget = { id: string; order: string; type: string };
type Holder = { partition_no: number; prepared: boolean; order_key: string | null; target_type: string | null };

/** Invitations can only split a normal ordered grant after its first page.
 * They carry no authority. Loss or expiry leaves the native receipt path. */
export function initialLinkPage(pool: Pool, receive: (target: InitialTarget, origins: Envelope[]) => Promise<boolean>) {
  const invited = new Map<number, string>();
  return {
    reset() {
      invited.clear();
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
      const { rows } = await pool.query<Holder>({
        name: 'semantic_links_initial_holders_v1',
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
        ],
      });
      const states = new Map(rows.map((r) => [r.partition_no, r]));
      const pending = cohort.filter((i) => states.get(i.origin.partition)?.prepared === false);
      const sample = rows.find((r) => r.prepared);
      const prepared = cohort.filter((i) => {
        const row = states.get(i.origin.partition);
        return row?.prepared && row.order_key === sample?.order_key && row.target_type === sample?.target_type;
      });
      if (
        sample?.order_key != null &&
        sample.target_type !== null &&
        prepared.length >= 2 &&
        (await receive(
          { id: prepared[0]!.target, order: sample.order_key, type: sample.target_type },
          prepared.map((i) => i.origin),
        ))
      ) {
        for (const i of prepared) covered.add(i.origin.partition);
      }
      // Never hold a singleton waiting for arrivals or defer a prepared page.
      if (pending.length >= 4) for (const i of pending) invited.set(i.origin.partition, i.eventId);
      return covered;
    },
  };
}
