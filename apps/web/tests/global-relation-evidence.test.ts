import { expect, test } from 'bun:test';
import type { KernelClient } from '@rezics/client';
import {
  readRelationEvidence,
  relationEvidenceHref,
  selectedRelationEvidence,
} from '../src/features/pages/relation-evidence';
import { relationEvidenceSlot } from '../src/features/pages/relation-evidence-address';

const subject = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const target = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
const key = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';
const property = 'wdt:P725';

test('exact relation evidence retains the canonical window and the released slot key', () => {
  const origin = `/en/subjects/${subject}/canonical/relations?node=cast&streamProperty=wdt%3AP725&streamDirection=forward&cursor=page-2#cast`;
  const qualified = { property: { id: 'wdt:P453' }, value: { type: 'value', content: key } };
  const statement = { property: { id: property }, value: { type: 'value', content: target }, qualifiers: [qualified] };
  const selected = selectedRelationEvidence(property, target, 'wdt:P453', statement);
  expect(selected).toEqual({ property, target, key });
  const opened = relationEvidenceHref(origin, selected);
  expect(opened).toBe(
    origin.replace('#cast', `&evidence=${target}&evidenceProperty=wdt%3AP725&evidenceKey=${key}#cast`),
  );
  expect(relationEvidenceHref(opened!)).toBe(origin);
  expect(relationEvidenceSlot(property, undefined, key)).toBeNull();
  expect(selectedRelationEvidence(property, subject, 'wdt:P453', statement)).toBeUndefined();
  expect(
    selectedRelationEvidence(property, target, 'wdt:P453', { ...statement, qualifiers: [qualified, qualified] }),
  ).toBeUndefined();
});

test('the native read transports the exact slot and independent continuation, then removes deleted payloads', async () => {
  const calls: unknown[] = [];
  const signal = new AbortController().signal;
  const candidate = {
    id: key,
    revision: 4,
    decision: 'accepted',
    rank: 'preferred',
    retracted: null,
    statement: { property: { id: property }, references: [], qualifiers: [] },
    release: 'internal-release',
  };
  let status = 200;
  const client = {
    subjects: (path: unknown) => ({
      candidates: {
        async get(options: unknown) {
          calls.push({ path, options });
          return {
            status,
            data: status === 200 ? { candidates: [{ id: target, deleted: true }, candidate], next: 'next' } : null,
          };
        },
      },
    }),
  } as unknown as KernelClient;
  const input = { subject, property, target, key, cursor: 'evidence-2' };
  expect(await readRelationEvidence(client, input, 'Bearer example', signal)).toEqual({
    kind: 'ready',
    candidates: [
      {
        id: key,
        revision: 4,
        decision: 'accepted',
        rank: 'preferred',
        retracted: false,
        statement: candidate.statement,
      },
    ],
    next: 'next',
  });
  expect(calls).toEqual([
    {
      path: { id: subject },
      options: {
        query: { property, target, key, cursor: 'evidence-2', limit: 20 },
        headers: { authorization: 'Bearer example' },
        fetch: { cache: 'no-store', redirect: 'manual', signal },
      },
    },
  ]);
  for (const [failure, kind] of [
    [404, 'denied'],
    [409, 'stale'],
    [503, 'unavailable'],
  ] as const) {
    status = failure;
    expect(await readRelationEvidence(client, input, undefined, signal)).toEqual({ kind });
  }
});
