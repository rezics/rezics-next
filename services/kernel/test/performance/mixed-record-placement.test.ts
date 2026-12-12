import { expect, test } from 'bun:test';
import { openGrowthDatabase } from '../support/growth.ts';

type Estimate = {
  records: string;
  documents_per_subject_projection: string;
  floor_without_book_inventory_bytes: string;
  fixed_floor_bytes: string;
  rejects_nominal_tib: boolean;
  units_and_fixed_bytes_per_object: Record<string, [number, number]>;
};

// Only a negative result is conclusive. A small floor says nothing about peak storage or throughput.
test('mixed placement counts retained revisions, independent votes and both Subject projections', async () => {
  const sql = await Bun.file(
    new URL('../../../../scripts/performance/mixed-record-placement.sql', import.meta.url),
  ).text();
  const db = await openGrowthDatabase();
  try {
    const { rows } = await db.admin.query<Estimate>(sql);
    expect(rows.map(({ records }) => Number(records))).toEqual([1e9, 3e9, 1e10]);
    for (const row of rows) {
      const costs = row.units_and_fixed_bytes_per_object;
      const entries = Object.values(costs);
      expect(entries.length).toBe(9);
      expect(entries.reduce((n, [units]) => n + units, 0)).toBe(100);
      expect(entries.every(([, width]) => width > 0)).toBe(true);
      const baskets = Number(row.records) / 100;
      const bytes = baskets * entries.reduce((n, [units, width]) => n + units * width, 0);
      expect(Number.isSafeInteger(bytes)).toBe(true);
      expect(Number(row.fixed_floor_bytes)).toBe(bytes);
      expect(Number(row.floor_without_book_inventory_bytes)).toBeLessThan(bytes);
      expect(Number(row.documents_per_subject_projection)).toBe(baskets * (costs.book![0] + costs.cited_subject![0]));
      expect(row.rejects_nominal_tib).toBe(bytes > 2 ** 40);
    }
    console.info('mixed-placement', JSON.stringify(rows));
  } finally {
    await db.close();
  }
});
