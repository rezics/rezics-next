import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import { factDataTypes, itemFacts } from '../../../src/semantic/item.ts';
import { linkChanges } from '../../../src/semantic/link-changes.ts';
import type { Population } from '../../support/growth.ts';

type InverseSelection = {
  subject: string;
  role: string;
  arc: string;
  property: 'schema:author' | 'schema:translator';
};

/** Projection locators and authoritative statements must refer to the same holder.
 * Derive ordering, target, slot and filter keys exactly as a Global creation does. */
export function inverseHolders({ subject, role, arc, property }: InverseSelection) {
  const destination = routeOf(subject)!;
  const type = property === 'schema:author' ? 'schema:Book' : 'bf:Instance';
  const filters = ['00000000-0000-0000-0000-000000000000', role, arc];
  const ids: string[] = [];
  const population: Population = {
    name: `scored inverse ${property}`,
    hotPartition: partitionOf(destination + 16),
    hotShare: 1,
    rows({ route, ordinal }) {
      const source = newId(route);
      ids.push(source);
      const facts = itemFacts(
        source,
        {
          labels: { en: `Holder ${String(ordinal).padStart(5, '0')}` },
          statements: {
            [property]: [
              {
                property: { id: property },
                value: { type: 'value', content: subject },
                qualifiers: [
                  { property: { id: 'wdt:P3831' }, value: { type: 'value', content: role } },
                  { property: { id: 'wdt:P518' }, value: { type: 'value', content: arc } },
                ],
                references: [],
              },
            ],
          },
        },
        type,
        bundledRelease,
      );
      const changes = linkChanges([], facts, factDataTypes(bundledRelease, facts), {
        subject: source,
        type,
        release: bundledRelease,
      });
      if (
        changes.length !== filters.length ||
        filters.some(
          (value) =>
            !changes.some(
              (change) =>
                change.filter_value === value &&
                change.present &&
                change.relation &&
                change.target === subject &&
                change.slot_id &&
                change.order_key === '1' &&
                change.outbound_order_key === '1',
            ),
        )
      )
        throw new Error('Expected one unpositioned native credit for each filter');
      const holder = { route, subject_id: source, recorded_transaction_id: randomUUID() };
      const projection = {
        property,
        source_type: type,
        source_revision: 1,
        present: true,
        recorded_transaction_id: randomUUID(),
      };
      return {
        'semantic.subject': [{ ...holder, type, current_release: bundledDigest, current_facts: facts.length }],
        'semantic.revision': [{ ...holder, revision: 1, kind: 'create', release: bundledDigest }],
        'semantic.fact': facts.map((fact) => ({
          ...holder,
          ...fact,
          release: fact.kind === 'statement' ? bundledDigest : null,
          relation: fact.kind === 'statement',
        })),
        'semantic.outbound_link': changes.map((row) => ({
          ...projection,
          route,
          subject_id: source,
          target_subject_id: subject,
          target_revision: 1,
          target_type: 'schema:Person',
          filter_value: row.filter_value,
          order_key: row.outbound_order_key,
          statement_id: row.statement,
          slot_id: row.slot_id,
          relation: row.relation,
          outbound_order: row.outbound_order,
          source_order_key: row.order_key,
          value: row.value,
        })),
        'semantic.inbound_link': changes.map((row) => ({
          ...projection,
          route: destination,
          subject_id: subject,
          source_subject_id: source,
          statement_id: row.statement,
          order_key: row.order_key,
          filter_value: row.filter_value,
        })),
        'semantic.outbound_link_count': filters.map((filter_value) => ({
          route,
          subject_id: source,
          property,
          filter_value,
          value: 1,
        })),
      };
    },
    async finish(admin, range) {
      ids.sort();
      if (ids.length !== range.to) throw new Error('Missing scored relation holder');
      await admin.query(
        `INSERT INTO semantic.inbound_link_count(route,subject_id,property,filter_value,value)
         SELECT $1,$2,$3,filter_value,$4 FROM unnest($5::uuid[]) filter_value
         ON CONFLICT(route,subject_id,property,filter_value) DO UPDATE SET value=excluded.value`,
        [destination, subject, property, range.to, filters],
      );
      await admin.query(
        `INSERT INTO semantic.partition_subjects(partition_no,visible) VALUES($1,$2)
         ON CONFLICT(partition_no) DO UPDATE SET visible=semantic.partition_subjects.visible+EXCLUDED.visible`,
        [population.hotPartition, range.to - range.from],
      );
    },
  };
  return { population, ids };
}
