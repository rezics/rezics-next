import { expect, test } from 'bun:test';
import { openGrowthDatabase } from '../support/growth.ts';

// Independent fixture counts per kind. Each triple gives units, listed rows and fixed bytes per unit.
const committedMix = {
  book: [6, 15, 838],
  cited_subject: [4, 5, 298],
  thread_with_opening: [4, 3, 315],
  reply: [20, 2, 196],
  retained_post_revision: [10, 1, 92],
  active_vote: [40, 1, 49],
  private_checkpoint: [12, 2, 184],
  adoption: [2, 2, 136],
  chapter_release: [2, 2, 136],
};

test('mixed placement separates committed Books from expanded roles and counts both Subject projections', async () => {
  const sql = await Bun.file(
    new URL('../../../../scripts/performance/mixed-record-placement.sql', import.meta.url),
  ).text();
  const db = await openGrowthDatabase();
  try {
    const { rows } = await db.admin.query(sql);
    // Compare pg bigint strings directly. A missing inventory sum must never become zero.
    const expected = [1e9, 3e9, 1e10].map((records) => {
      const baskets = records / 100;
      return {
        records: String(records),
        documents_per_subject_projection: String(baskets * 10),
        rows_without_book_inventory: String(baskets * 238),
        floor_without_book_inventory_bytes: String(baskets * 16_528),
        committed_listed_rows: String(baskets * 244),
        fixed_floor_bytes: String(baskets * 17_032),
        expanded_listed_rows: String(baskets * (238 + 6 * 30)),
        expanded_fixed_bytes: String(baskets * (16_528 + 6 * 30 * 37)),
        rejects_nominal_tib: records === 1e10,
        committed_mix: committedMix,
      };
    });
    expect(rows).toEqual(expected);
    console.info('mixed-placement', JSON.stringify(rows));
  } finally {
    await db.close();
  }
});
