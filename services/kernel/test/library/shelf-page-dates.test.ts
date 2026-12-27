import { storedProfilePinSql } from './support/stored-profile.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { ShelfSeek } from '../../src/library/shelf-contract.ts';
import { createShelfActivityAscReader } from '../../src/library/shelf-page-activity-asc.ts';
import { createShelfActivityDescReader } from '../../src/library/shelf-page-activity-desc.ts';
import { createShelfCreatedAscReader } from '../../src/library/shelf-page-created-asc.ts';
import { createShelfFinishedAscReader } from '../../src/library/shelf-page-finished-asc.ts';
import { createShelfFinishedDescReader } from '../../src/library/shelf-page-finished-desc.ts';
import { createShelfCreatedDescReader } from '../../src/library/shelf-reader-page.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

const route = 0x6a10;
const owner = newId(route);
const foreign = newId(route);
const types = [newId(route), newId(route)] as const;
const date = (day: number, micros: number) => `2026-10-${day}T00:00:00.${String(micros).padStart(6, '0')}Z`;

// Distinct orders catch a reader using the wrong date. Microsecond ties force a subject-ID seek.
const rows = Array.from({ length: 12 }, (_, i) => ({
  id: newId(0x7b20),
  state: i % 2 ? 'planned' : 'completed',
  type: types[Math.floor(i / 2) % 2]!,
  createdAt: date(20, 6 - Math.floor(i / 2)),
  lastActivityAt: date(27, Math.floor(i / 2) + 1),
  finishedAt: i < 3 ? null : date(24, (i % 4) + 1),
}));

let db: GrowthDatabase;
beforeAll(async () => {
  db = await openGrowthDatabase();
  for (const row of rows)
    await db.admin.query(
      `INSERT INTO library.entry(library_profile_pin,route,account_id,subject_id,state,revision,created_at,updated_at,transaction_id,
        activity_at,finished_at,type_id,type_source_id,type_source_partition,type_source_epoch,type_source_position)
       VALUES(${storedProfilePinSql},$1,$2,$3,$4,1,$5,$6,$7,$8,$9,$10,$3,$11,1,0)`,
      [
        route,
        owner,
        row.id,
        row.state,
        row.createdAt,
        date(21, 1),
        newId(route),
        row.lastActivityAt,
        row.finishedAt,
        row.type,
        partitionOf(0x7b20),
      ],
    );
});
afterAll(async () => {
  await db?.close();
});

for (const [orderBy, direction, createReader] of [
  ['lastActivity', 'asc', createShelfActivityAscReader],
  ['lastActivity', 'desc', createShelfActivityDescReader],
  ['createdAt', 'asc', createShelfCreatedAscReader],
  ['createdAt', 'desc', createShelfCreatedDescReader],
  ['finishedAt', 'asc', createShelfFinishedAscReader],
  ['finishedAt', 'desc', createShelfFinishedDescReader],
] as const) {
  test(`shelf ${orderBy} ${direction} seeks ties and null dates within the owner's filters`, async () => {
    const reader = createReader();
    const key = orderBy === 'lastActivity' ? 'lastActivityAt' : orderBy;
    for (const state of [null, 'planned'] as const)
      for (const typeId of [null, types[0]]) {
        const expected = rows
          .filter((row) => (state === null || row.state === state) && (typeId === null || row.type === typeId))
          .sort((a, b) => {
            // Ascending dates put unfinished entries first and break ties by descending subject ID.
            const left = a[key] ?? '';
            const right = b[key] ?? '';
            if (left !== right) return left < right ? -1 : 1;
            return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
          })
          .map((row) => row.id);
        if (direction === 'desc') expected.reverse();
        for (const limit of [1, 48]) {
          const query = { state, typeId, orderBy, direction, limit };
          let after: ShelfSeek | null = null;
          for (let offset = 0; offset < expected.length; offset += limit) {
            const result = await reader.page(db.admin, route, owner, query, after);
            expect(result.entries.map((entry) => entry.subjectId)).toEqual(expected.slice(offset, offset + limit));
            expect(result.more).toBe(offset + limit < expected.length);
            const last = result.entries.at(-1)!;
            after = { key: last[key] ?? '', subjectId: last.subjectId };
          }
          const hidden = await reader.page(db.admin, route, foreign, query, null);
          expect(hidden).toMatchObject({ entries: [], more: false });
        }
      }
  });
}
