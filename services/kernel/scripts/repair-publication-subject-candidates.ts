import { Value } from 'typebox/value';
import {
  beginPublicationSubjectRepair,
  PublicationSubjectRepairCursorSchema,
  repairPublicationSubjectPage,
} from '../src/community/publication-subject-repair.ts';
import { createPool } from '../src/database/pool.ts';
import { deadlineFor } from '../src/request/deadline.ts';

if (import.meta.main) {
  const [operation, operand, extra] = Bun.argv.slice(2);
  if (extra !== undefined || !operand || (operation !== 'begin' && operation !== 'step'))
    throw new TypeError('Usage: repair-publication-subject-candidates.ts begin <partition> | step <cursor-json>');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl?.trim()) throw new Error('DATABASE_URL is required');
  const pool = createPool(databaseUrl);
  const deadline = deadlineFor(30_000);
  try {
    if (operation === 'begin') {
      if (!/^\d+$/.test(operand)) throw new TypeError('Invalid publication source partition');
      console.log(JSON.stringify(await beginPublicationSubjectRepair(pool, Number(operand), deadline)));
    } else {
      const cursor: unknown = JSON.parse(operand);
      if (!Value.Check(PublicationSubjectRepairCursorSchema, cursor)) throw new TypeError('Invalid repair cursor');
      console.log(JSON.stringify(await repairPublicationSubjectPage(pool, cursor, deadline)));
    }
  } finally {
    await pool.end();
  }
}
