import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { slotId } from '../../src/semantic/slots.ts';
import { observeSummaryEnvelopeCoverAbsence } from './support/summary-envelope-cover-absence.ts';
import { openGrowthDatabase } from '../support/growth.ts';

test('native coverlessness proof is checked on the original snapshot and fails on new image or Edition dependencies', async () => {
  const db = await openGrowthDatabase();
  try {
    const routeA = 28000;
    const routeB = routeA + 16;
    const a = newId(routeA);
    const b = newId(routeB);
    const edition = newId(routeB + 16);
    await db.admin.query(
      `INSERT INTO semantic.subject(route, subject_id, type, visibility, recorded_transaction_id)
       VALUES ($1,$2,'schema:Book','visible',gen_random_uuid()),($3,$4,'schema:Book','visible',gen_random_uuid())`,
      [routeA, a, routeB, b],
    );
    const deadline = Date.now() + 15_000;
    const observe = (ids: readonly string[]) =>
      withReadTransaction(db.pool, () => observeSummaryEnvelopeCoverAbsence(db.pool, ids, deadline), deadline);

    expect(await observeSummaryEnvelopeCoverAbsence(db.pool, [a], deadline)).toEqual({ state: 'unavailable' });
    expect(await observe([newId(routeA)])).toEqual({ state: 'unsupported', reason: 'subject-shape' });
    const before = await observe([b, a, a]);
    if (before.state !== 'observed') throw Error(before.state);
    expect(await before.verify()).toBe('current');
    expect(await withReadTransaction(db.pool, () => before.verify(), deadline)).toBe('unavailable');

    // Not a displayed cover: an expanded historical slot is enough to decline the narrow proof.
    await db.admin.query(
      `INSERT INTO semantic.fact (route, subject_id, slot_id, log_seq, operation, kind, property, body, recorded_transaction_id)
       VALUES ($1,$2,$3,1,'expand','statement','schema:image','{}'::jsonb,gen_random_uuid())`,
      [routeA, a, slotId(a, 'schema:image')],
    );
    expect(await before.verify()).toBe('changed');
    expect(await observe([a])).toEqual({ state: 'unsupported', reason: 'dependent-projection' });
    const other = await observe([b]);
    if (other.state !== 'observed') throw Error(other.state);

    // Even an unavailable foreign Edition must follow normal summary planning, not infer an absent cover.
    await db.admin.query(
      `INSERT INTO semantic.outbound_link
         (route,subject_id,context_id,property,filter_value,order_key,target_subject_id,
          statement_id,slot_id,relation,source_revision,value,present,recorded_transaction_id)
       VALUES ($1,$2,$3,'rezics:representativeEdition','00000000-0000-0000-0000-000000000000','1',$4,
               gen_random_uuid(),gen_random_uuid(),true,1,'value',true,gen_random_uuid())`,
      [routeB, b, GLOBAL_SUBJECT_CONTEXT, edition],
    );
    expect(await other.verify()).toBe('changed');
    expect(await observe([b])).toEqual({ state: 'unsupported', reason: 'dependent-projection' });
  } finally {
    await db.close();
  }
});
