import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { declaredAccountActions } from '../../src/access/action-declarations.ts';
import { accessCheck } from '../../src/access/check.ts';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { PlatformClosedError } from '../../src/access/gates/admission.ts';
import { systemClock } from '../../src/clock.ts';
import { withBoundedReadConnection } from '../../src/database/pool.ts';
import { observeGuestCollectionSearchOpening } from '../../src/semantic/eligibility.ts';
import { admittedAccess } from '../support/admitted-access.ts';

test('a guest title visit must reprove the gates and current Global permission before returning the page', async () => {
  const access = admittedAccess({ actions: declaredAccountActions(), clock: systemClock });
  const actor = { kind: 'anonymous' } as const;
  const opened = new Set(['search', 'search_advanced']);
  let active = true;
  let live = true;
  let reads = 0;
  const pool = {
    async connect() {
      return {
        release() {},
        getTransactionStatus: () => 'I',
        async query({ name, values }: { name: string; values: unknown[] }) {
          reads++;
          if (name === 'semantic_book_search_opening_v1') {
            const open = (values[0] as string[]).every((group) => opened.has(group));
            return { rows: [{ open, kind: 'global', databaseAt: systemClock().toISOString() }] };
          }
          if (name === 'semantic_book_global_access_v1') return { rows: [{ active, live }] };
          throw new Error('Unexpected additional permission read');
        },
      };
    },
  } as unknown as Pool;
  const context = { pool, deadline: Date.now() + 10_000 };
  const observe = (phase: 'advanced' | 'repeat', owner = access) =>
    observeGuestCollectionSearchOpening(context, owner, actor, phase, systemClock);
  async function allowed(phase: 'advanced' | 'repeat') {
    const proof = await observe(phase);
    if (!proof) throw new Error('Missing ordinary guest observation');
    const check = await accessCheck(
      access,
      actor,
      'subject:read',
      { ...GLOBAL_CONTEXT, eligibility: proof.eligibility },
      context,
    );
    const result = await withBoundedReadConnection(pool, proof.deadline, (client) => check(client));
    proof.requireLive();
    return result;
  }
  expect(await observe('advanced', { ...access, authorize: async () => false })).toBeUndefined();
  expect(await observeGuestCollectionSearchOpening(context, access, actor, 'repeat', () => new Date())).toBeUndefined();
  expect(reads).toBe(0);
  expect(await allowed('advanced')).toBe(true);
  expect(await allowed('repeat')).toBe(true);
  active = false;
  expect(await allowed('repeat')).toBe(false);
  expect(reads).toBe(6);
  active = true;
  live = false;
  expect(await allowed('repeat')).toBe(false);
  for (const group of [...opened]) {
    opened.delete(group);
    await expect(observe('repeat')).rejects.toBeInstanceOf(PlatformClosedError);
    opened.add(group);
  }
});
