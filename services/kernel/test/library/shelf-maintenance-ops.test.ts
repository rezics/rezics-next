import { expect, test } from 'bun:test';
import { createShelfMaintenanceDerivedPorts } from '../../src/library/shelf-maintenance-ops-contract.ts';
import {
  validateShelfMaintenanceBinding,
  validateShelfMaintenanceCursor,
} from '../../src/library/shelf-maintenance-runtime.ts';
import type { ShelfDerivedPage } from '../../src/library/shelf-maintenance-ops-contract.ts';
import { newId } from '../../src/route/route.ts';
import { nativeIntentPages } from '../../src/library/native-intent-pages.ts';

test('retries keep the failed intent in place and exhaustion releases its peers and the next keyset', async () => {
  const next = [16, newId(16), newId(16)] as const;
  const visited: string[] = [];
  const sweep = nativeIntentPages<string>(
    async (after) => {
      if (after === null) return { intents: ['first', 'blocked'], next };
      expect(after).toEqual(next);
      return { intents: ['tail'], next: null };
    },
    async (intent) => {
      visited.push(intent);
      if (intent === 'blocked') throw new Error('interrupted page');
      return intent === 'first' ? 'successor' : null;
    },
  );
  const batch = await sweep.page(sweep.start());
  if (!batch) throw new Error('Missing first batch');
  const blocked = await sweep.page(batch);
  if (!blocked) throw new Error('Missing peer');
  await expect(sweep.page(blocked)).rejects.toThrow('interrupted page');
  await expect(sweep.page(blocked)).rejects.toThrow('interrupted page');
  const remaining = sweep.onFailure(blocked);
  if (!remaining) throw new Error('Failure discarded the pending successor');
  const nextRead = await sweep.page(remaining);
  if (!nextRead) throw new Error('Missing next key');
  const tail = await sweep.page(nextRead);
  if (!tail) throw new Error('Missing successor keyset');
  expect(await sweep.page(tail)).toBeNull();
  expect(visited).toEqual(['first', 'blocked', 'blocked', 'successor', 'tail']);
});

test('maintenance locators retain bigint decimals and closed numeric budgets without granting derived authority', async () => {
  const owner = { route: 0x6a10, accountId: newId(0x6a10) };
  validateShelfMaintenanceBinding({
    ...owner,
    runId: newId(owner.route),
    epoch: '9007199254740993',
    sequence: '100',
    segment: 1,
  });
  expect(() => validateShelfMaintenanceCursor([Number.MAX_SAFE_INTEGER + 1])).toThrow();
  expect(() => validateShelfMaintenanceCursor(Array(9).fill(null))).toThrow();
  expect(() => validateShelfMaintenanceCursor(['x'.repeat(2049)])).toThrow();
  expect(() =>
    validateShelfMaintenanceBinding({ ...owner, runId: newId(owner.route), epoch: '01', sequence: '0', segment: 0 }),
  ).toThrow();
  const copied = { owner, runId: newId(owner.route), epoch: 1n, generationId: newId(owner.route) } as ShelfDerivedPage;
  // A pool/query lookalike and a structural TS brand cannot mint a live native page.
  await expect(
    createShelfMaintenanceDerivedPorts().continue(
      {
        query: async () => {
          throw new Error('must not query');
        },
      } as never,
      copied,
      newId(owner.route),
    ),
  ).rejects.toThrow('No live native shelf derived page');
});
