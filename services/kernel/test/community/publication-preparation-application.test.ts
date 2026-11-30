import { expect, test } from 'bun:test';
import { createCommunityApplication } from '../../src/community/application/index.ts';

test('Community application forwards exact preparation and finalization operands to their selected ports', async () => {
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
});
