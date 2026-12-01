import { expect, test } from 'bun:test';
import { createCommunityApplication } from '../../src/community/application/index.ts';
import type {
  CommunityPublicationCustodyResult,
  CommunityPublicationFinalizeResult,
} from '../../src/community/contract/index.ts';

test('Community application forwards exact preparation, finalization and abort operands', async () => {
  const calls: unknown[] = [];
  const expected = {
    preparation: { subject: { originalId: 'original', currentId: 'terminal' } },
    components: [{ partition: 1, epoch: 2, position: 3n }],
  };
  const application = createCommunityApplication({
    access: {
      createMembership: () => null,
      createParticipation: () => null,
    },
    effects: { effects: () => [] },
    publicationPreparation: {
      read: async (input) => {
        calls.push(input);
        return expected;
      },
    },
    publicationCustody: {
      stage: async () => ({ kind: 'preparing' }),
      finalize: async (input) => {
        calls.push(input);
        return { kind: 'uncertain' };
      },
      abort: async (input) => {
        calls.push(input);
        return { kind: 'preparing' };
      },
    },
    ambient: { deadlineNow: () => 1 },
  });
  const input = {
    dependencies: {},
    realmId: 'realm',
    subjectId: 'original',
    context: { actor: { kind: 'account' }, deadline: 2, languages: ['en'] },
  };

  await expect(application.readPublicationPreparation(input)).resolves.toBe(expected);
  expect(calls).toEqual([input]);

  const original = {
    dependencies: input.dependencies,
    actor: input.context.actor,
    intent: {
      realmId: input.realmId,
      subjectId: input.subjectId,
      expectedRealmRevision: 'realm-revision',
      expectedHead: 'previous-publication',
    },
    context: { deadline: 2, idempotencyKey: 'original-key' },
  };
  await expect(application.finalizeCrossHomePublication(original)).resolves.toEqual({ kind: 'uncertain' });
  expect(calls).toHaveLength(2);
  expect(calls[1]).toBe(original);
  await expect(application.abortCrossHomePublication(original)).resolves.toEqual({ kind: 'preparing' });
  expect(calls).toHaveLength(3);
  expect(calls[2]).toBe(original);
});

const preparing = { kind: 'preparing' } as const;
const uncertain = { kind: 'uncertain' } as const;
const receipt = { partition: 1, epoch: 2, position: 3n, transactionId: 'transaction', replayed: false };
const committed = {
  kind: 'committed',
  receipt: { ...receipt, value: { publicationId: 'publication', realmId: 'realm', subjectId: 'subject' } },
} as const;
const replayed = { ...committed, receipt: { ...committed.receipt, replayed: true } };
const recorded = {
  kind: 'recorded',
  receipt: { ...receipt, value: { intentId: 'intent', realmId: 'realm', subjectId: 'subject' } },
} as const;

test.each([
  { name: 'returns an existing receipt', first: replayed, expected: replayed, calls: ['finalize'] },
  { name: 'returns uncertain finalization', first: uncertain, expected: uncertain, calls: ['finalize'] },
  {
    name: 'stops when Work is preparing',
    first: preparing,
    stage: preparing,
    expected: preparing,
    calls: ['finalize', 'stage'],
  },
  {
    name: 'stops when Work is uncertain',
    first: preparing,
    stage: uncertain,
    expected: uncertain,
    calls: ['finalize', 'stage'],
  },
  {
    name: 'finalizes a recorded stage',
    first: preparing,
    stage: recorded,
    last: committed,
    expected: committed,
    calls: ['finalize', 'stage', 'finalize'],
  },
] satisfies {
  name: string;
  first: CommunityPublicationFinalizeResult;
  stage?: CommunityPublicationCustodyResult;
  last?: CommunityPublicationFinalizeResult;
  expected: CommunityPublicationFinalizeResult;
  calls: string[];
}[])('cross-home publication $name with the original request', async (scenario) => {
  const original = {
    dependencies: {},
    actor: { kind: 'account', accountId: 'actor', authnEpoch: 3 },
    intent: { realmId: 'realm', subjectId: 'subject', expectedRealmRevision: 'revision', expectedHead: 'head' },
    context: { deadline: 100, idempotencyKey: 'original-key' },
  };
  const calls: string[] = [];
  const application = createCommunityApplication({
    access: { createMembership: () => null, createParticipation: () => null },
    effects: { effects: () => [] },
    publicationPreparation: { read: async () => null },
    publicationCustody: {
      stage: async (input) => {
        expect(input).toBe(original);
        calls.push('stage');
        if (!scenario.stage) throw new Error('Unexpected staging');
        return scenario.stage;
      },
      finalize: async (input) => {
        expect(input).toBe(original);
        calls.push('finalize');
        if (calls.length === 1) return scenario.first;
        if (!scenario.last) throw new Error('Unexpected finalization after staging');
        return scenario.last;
      },
      abort: async () => {
        throw new Error('Publication must never abort automatically');
      },
    },
    ambient: { deadlineNow: () => 1 },
  });
  await expect(application.publishCrossHomePublication(original)).resolves.toBe(scenario.expected);
  expect(calls).toEqual(scenario.calls);
});
