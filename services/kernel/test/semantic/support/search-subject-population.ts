import { randomUUID } from 'node:crypto';
import { bundledDigest } from '@rezics/definitions/bundled';
import { newId } from '../../../src/route/route.ts';
import { itemFacts } from '../../../src/semantic/item.ts';
import type { Population } from '../../support/growth.ts';

export function searchSubjectPopulation(name: string, hotPartition: number, label: string): Population {
  const counts = new Map<number, number>();
  return {
    name,
    hotPartition,
    rows: ({ ordinal, route, partition }) => {
      counts.set(partition, (counts.get(partition) ?? 0) + 1);
      const id = newId(route);
      const transactionId = randomUUID();
      const facts = itemFacts(id, { labels: { en: `${label} ${ordinal}` } });
      return {
        'semantic.subject': [
          {
            route,
            subject_id: id,
            type: 'schema:Book',
            recorded_transaction_id: transactionId,
            visibility: 'visible',
            security_revision: 0,
            current_facts: facts.length,
            current_release: bundledDigest,
          },
        ],
        'semantic.fact': facts.map((fact) => ({
          ...fact,
          route,
          subject_id: id,
          recorded_transaction_id: transactionId,
          release: null,
        })),
      };
    },
    finish: async (admin, range) => {
      for (const [partition, visible] of counts) {
        await admin.query(
          `INSERT INTO semantic.partition_subjects (partition_no, visible) VALUES ($1, $2)
           ON CONFLICT (partition_no) DO UPDATE SET visible = semantic.partition_subjects.visible + EXCLUDED.visible`,
          [partition, visible],
        );
        await admin.query('UPDATE core.partition SET position = GREATEST(position, $2) WHERE partition_no = $1', [
          partition,
          1_000_000_000 + range.to,
        ]);
      }
      counts.clear();
    },
  };
}
