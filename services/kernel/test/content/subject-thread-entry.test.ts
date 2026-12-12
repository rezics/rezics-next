import { afterAll, expect, test } from 'bun:test';
import { createAccess } from '../../src/access/index.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { prepareSubjectThreadEntry, projectSubjectThreadCreateAdvice } from '../../src/content/subject-entry.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openGrowthDatabase } from '../support/growth.ts';

const db = await openGrowthDatabase();
afterAll(() => db.close());

test('selected Board advice preserves sign-in, current denial and unavailable', () => {
  const account = {
    kind: 'account',
    accountId: newId(0x789a),
    clientId: 'subject-entry-test',
    scopes: [],
    requestedBy: null,
    authnEpoch: 1,
  } as const;
  const anonymous = { kind: 'anonymous' } as const;
  expect(projectSubjectThreadCreateAdvice(anonymous, 'allowed', true)).toBe('sign-in');
  expect(projectSubjectThreadCreateAdvice(account, 'allowed', false)).toBe('denied');
  expect(projectSubjectThreadCreateAdvice(account, 'unavailable', true)).toBe('unavailable');
  expect(projectSubjectThreadCreateAdvice(account, 'allowed', true)).toBe('allowed');
});

test('Global entry confirms a fresh publication policy even after an anonymous selection', async () => {
  const subjectId = newId(0x4567);
  const boardId = await readPublicationPolicy(
    db.pool,
    { placeId: GLOBAL_CONTEXT, kind: 'discussion' },
    Date.now() + 10_000,
  );
  if (!boardId) throw new Error('Missing Global discussion publication policy');
  const access = createAccess({
    actions: new Map([
      ['board:read', { anonymous: true }],
      ['realm:read', { anonymous: true }],
      ['thread:create', { anonymous: true }],
      ['post:create', { anonymous: true }],
      ['reaction:set', { anonymous: true }],
    ]),
  });
  const dependencies = {
    clock: () => new Date(),
    pool: db.pool,
    access,
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(3)]]) },
  };
  const context = {
    subject: {
      id: subjectId,
      label: null,
      source: { partition: partitionOf(routeOf(subjectId)!), epoch: 1, position: '1' },
    },
    place: { kind: 'global' as const, id: GLOBAL_CONTEXT },
    kind: 'discussion' as const,
  };
  const readContext = { actor: { kind: 'anonymous' as const }, deadline: Date.now() + 60_000 };
  const stable = await prepareSubjectThreadEntry(dependencies, context, readContext);
  const confirmed = await stable.finish();
  expect(confirmed.entry).toEqual(stable.initial);
  expect(confirmed.entry).toMatchObject({ state: 'current', actions: { createThread: 'sign-in' } });
  expect(confirmed.anchors).toHaveLength(6);
  const revoked = await prepareSubjectThreadEntry(dependencies, context, readContext);
  dependencies.access = createAccess({ actions: new Map([['board:read', { anonymous: false }]]) });
  const denied = await revoked.finish();
  expect(denied.entry).toMatchObject({ state: 'concealed' });
  expect(denied.entry).not.toHaveProperty('policy');
  expect(denied.entry).not.toHaveProperty('actions');
  dependencies.access = access;
  const selected = await prepareSubjectThreadEntry(dependencies, context, readContext);
  expect(selected.initial).toMatchObject({ state: 'current', actions: { createThread: 'sign-in' } });

  await db.admin.query(
    'UPDATE content.publication_policy SET security_revision = security_revision + 1 WHERE route = $1 AND board_id = $2',
    [routeOf(boardId), boardId],
  );
  const final = await selected.finish();
  expect(final.entry).toMatchObject({ state: 'unavailable' });
  expect(final.entry).not.toHaveProperty('policy');
  expect(final.entry).not.toHaveProperty('actions');
  expect(final.anchors.length).toBeGreaterThan(0);
});
