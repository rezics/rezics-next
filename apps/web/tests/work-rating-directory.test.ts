import { expect, test } from 'bun:test';
import { createKernelClient, type WorkQuestionDirectory } from '@rezics/client';
import {
  communityChoice,
  exactWorkCommunity,
  joinedWorkCommunities,
  workCommunityLabels,
  workQuestionPage,
} from '../src/features/pages/work-rating-directory-read';
import memberships from '../src/kernel/recorded/my-realms.json';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const signal = new AbortController().signal;
const authorization = 'Bearer current';
const community = { id: id(1), title: 'Readers', address: 'readers', summary: ' Slow\nreading\u202e together ' };
const question = {
  id: id(2),
  revision: 1,
  grain: 'work',
  realmId: community.id,
  meaning: 'Clarity of prose',
  label: 'Clarity',
  canonicalLabel: 'Clear prose',
  labelRevision: 2,
  scale: { min: 1, max: 5, displayStep: 1 },
  lifecycle: { state: 'active', revision: 1 },
} as const satisfies WorkQuestionDirectory['rows'][number]['question'];
const choice = { id: community.id, name: 'Readers', address: 'readers', introduction: 'Slow reading together' };

function native(...pages: unknown[]) {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json(pages.shift());
    },
  });
  return { client, calls };
}

test('one call per Work window preserves a sparse continuation, literal query and exact source', async () => {
  const { client, calls } = native({ rows: [], next: 'second' }, { rows: [{ question, community }], next: null });
  const read = (cursor: string | null) => workQuestionPage(client, authorization, signal, { prefix: 'Ｃl', cursor });
  expect(await read(null)).toEqual({ rows: [], next: 'second' });
  expect(calls).toHaveLength(1);
  expect(await read('second')).toEqual({ rows: [{ question, community: choice }], next: null });
  expect(calls).toHaveLength(2);
  const url = new URL(calls[1]!.url);
  expect(url.pathname).toBe('/v1/rating-questions/work');
  expect(Object.fromEntries(url.searchParams)).toEqual({ prefix: 'Ｃl', limit: '20', cursor: 'second' });
  expect(calls[1]!.headers.get('authorization')).toBe(authorization);
});

test('a stale, duplicated or misattributed question cannot be selected from the directory', async () => {
  const row = { question, community };
  for (const page of [
    { rows: [row], next: 'same' },
    { rows: [row, row], next: null },
    {
      rows: [row, { question: { ...question, id: id(4) }, community: { ...community, title: 'Swapped' } }],
      next: null,
    },
    { rows: [{ ...row, community: { ...community, id: id(3) } }], next: null },
    { rows: [{ ...row, question: { ...question, grain: 'release' } }], next: null },
    { rows: [{ ...row, question: { ...question, lifecycle: { state: 'retired', revision: 2 } } }], next: null },
    { rows: [{ ...row, question: { ...question, meaning: undefined } }], next: null },
  ]) {
    const { client } = native(page);
    await expect(workQuestionPage(client, null, signal, { prefix: '', cursor: 'same' })).rejects.toThrow();
  }
});

test('twenty rated or followed communities take one disclosure batch and withheld labels stay absent', async () => {
  const ids = Array.from({ length: 20 }, (_, i) => id(i + 1));
  const { client, calls } = native({ realms: [community] }, { realms: [{ ...community, id: id(21) }] });
  expect(await workCommunityLabels(client, authorization, signal, ids)).toEqual({ rows: [choice], incomplete: true });
  expect(calls).toHaveLength(1);
  expect(calls[0]!.method).toBe('POST');
  expect(new URL(calls[0]!.url).pathname).toBe('/v1/realms:labels');
  expect(await calls[0]!.json()).toEqual({ ids });
  await expect(workCommunityLabels(client, authorization, signal, ids)).rejects.toThrow('Unexpected community label');
});

test('joined and exact results share the bounded plain introduction with public discovery', async () => {
  const source = memberships.items[0]!;
  const point = { ...community, realmId: community.id, state: 'active', headRevisionId: id(3) };
  const { client, calls } = native(
    memberships,
    { realmId: community.id },
    { realm: point },
    { realmId: community.id },
    { realm: { ...point, address: 'moved' } },
  );
  const page = await joinedWorkCommunities(client, authorization, signal, null);
  expect(page.rows[0]?.introduction).toBe(source.current.description);
  expect(calls).toHaveLength(1);
  expect(await exactWorkCommunity(client, null, signal, 'r/Readers')).toEqual(choice);
  expect(calls[1]!.headers.has('authorization')).toBe(false);
  await expect(exactWorkCommunity(client, null, signal, 'r/readers')).rejects.toThrow();
  expect(communityChoice({ ...community, summary: '📚'.repeat(200) }).introduction).toBe('📚'.repeat(160));
  expect(communityChoice({ ...community, summary: '\n\u0004' })).not.toHaveProperty('introduction');
});
