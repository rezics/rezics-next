import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { routeOf } from '../../src/route/route.ts';
import { createDeletionFixture } from './support/deletion-fixture.ts';

const fixture = await createDeletionFixture();
beforeAll(fixture.setup);
afterAll(fixture.close);

const { accounts, call, status, real, person, proposal, accept, adopt, cited, path, caughtUp } = fixture;
const day = 86_400_000;

test('owner lists and restores withdrawn proposals while public Changes retains only its revision summary', async () => {
  for (const persona of ['owner', 'stranger'] as const) {
    const accountId = accounts[persona];
    await real.grant({ route: routeOf(accountId)!, id: accountId }, persona, 'account:read');
  }
  const subject = await person();
  const selected = await proposal(subject);
  await accept(selected);
  await adopt(selected, null);
  const payload = `https://example.test/withdrawn/${randomUUID()}`;
  const subjectPath = `/v1/subjects/${subject}`;
  const proposed = await call('POST', `${subjectPath}/candidates`, 'owner', {
    statement: cited('schema:url', payload),
  });
  status(proposed, 201);
  const target = { subject, candidate: proposed.body.candidate as string };
  const targetRevision = proposed.body.revision as number;
  const other = await proposal(await person());
  const changes = `${subjectPath}/revisions`;
  const change = `${changes}/${targetRevision}`;
  const recovery = (accountId: string, cursor?: string) => {
    const query = new URLSearchParams({ limit: '1' });
    if (cursor !== undefined) query.set('cursor', cursor);
    return `/v1/accounts/${accountId}/catalogue/withdrawn-proposals?${query}`;
  };
  const ownerPath = recovery(accounts.owner);
  const outsiderPath = recovery(accounts.stranger);
  const readSelection = async () => {
    await caughtUp(subject);
    const result = await call('GET', subjectPath);
    status(result, 200);
    return result.body.subject.statements['schema:url'];
  };
  const readChanges = async () => {
    const result = await call('GET', changes);
    status(result, 200);
    return result.body;
  };
  const initialSelection = await readSelection();
  expect(initialSelection).toEqual([
    expect.objectContaining({ id: selected.candidate, value: { type: 'value', content: selected.payload } }),
  ]);
  const originalChanges = await readChanges();
  expect(originalChanges.revisions).toContainEqual(
    expect.objectContaining({ revision: targetRevision, kind: 'propose' }),
  );
  expect(originalChanges.next).toBeNull();
  expect(JSON.stringify(originalChanges)).not.toContain(target.candidate);
  expect(JSON.stringify(originalChanges)).not.toContain(payload);
  status(await call('GET', change), 200);

  status(await call('DELETE', path(target), 'owner'), 200);
  status(await call('DELETE', path(other), 'owner'), 200);
  expect(await readChanges()).toEqual(originalChanges);
  const hidden = await call('GET', change);
  status(hidden, 404);
  expect(JSON.stringify(hidden.body)).not.toContain(target.candidate);
  expect(JSON.stringify(hidden.body)).not.toContain(payload);
  expect(await readSelection()).toEqual(initialSelection);

  status(await call('GET', ownerPath), 401);
  const concealed = await call('GET', ownerPath, 'stranger');
  status(concealed, 404);
  expect(concealed.headers.get('cache-control')).toBe('private, no-store');
  expect(concealed.body).not.toHaveProperty('proposals');
  const outsider = await call('GET', outsiderPath, 'stranger');
  status(outsider, 200);
  expect(outsider.body).toEqual({ proposals: [], next: null });
  status(await call('POST', `${path(target)}:restoreDeleted`, 'stranger', {}), 403);

  const first = await call('GET', ownerPath, 'owner');
  status(first, 200);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const session = first.headers.get('rezics-session-token');
  expect(session).toEqual(expect.any(String));
  expect(first.body.proposals).toHaveLength(1);
  expect(first.body.next).toEqual(expect.any(String));
  const cursor = first.body.next as string;
  status(await call('GET', recovery(accounts.stranger, cursor), 'stranger'), 400);
  const second = await call('GET', recovery(accounts.owner, cursor), 'owner', undefined, undefined, session!);
  status(second, 200);
  expect(second.body.proposals).toHaveLength(1);
  expect(second.body.next).toBeNull();
  const recovered = [first.body.proposals[0], second.body.proposals[0]] as {
    subject: string;
    subjectLabel: string | null;
    candidate: string;
    property: string;
    deletedAt: string;
    purgeAfter: string;
  }[];
  expect(recovered).toEqual(
    expect.arrayContaining(
      [target, other].map(({ subject, candidate }) => ({
        subject,
        subjectLabel: expect.any(String),
        candidate,
        property: 'schema:url',
        deletedAt: expect.any(String),
        purgeAfter: expect.any(String),
      })),
    ),
  );
  for (const row of recovered) expect(Date.parse(row.purgeAfter) - Date.parse(row.deletedAt)).toBe(30 * day);

  const exact = recovered.find(({ candidate }) => candidate === target.candidate)!;
  const lifecyclePath = `${path(exact)}/lifecycle?property=${encodeURIComponent(exact.property)}`;
  const deleted = await call('GET', lifecyclePath, 'owner');
  status(deleted, 200);
  expect(deleted.body).toMatchObject({ state: 'deleted', selected: false, actions: { operations: ['restore'] } });
  const restored = await call('POST', `${path(exact)}:restoreDeleted`, 'owner', {});
  status(restored, 200);
  expect(restored.body).toEqual({ ...target, deleted: false });
  const currentLifecycle = await call('GET', lifecyclePath, 'owner');
  status(currentLifecycle, 200);
  expect(currentLifecycle.body).toMatchObject({
    ...target,
    state: 'available',
    selected: false,
    actions: { operations: ['delete'] },
  });
  const remaining = await call('GET', ownerPath, 'owner');
  status(remaining, 200);
  expect(remaining.body).toEqual({
    proposals: [recovered.find(({ candidate }) => candidate === other.candidate)],
    next: null,
  });
  const visible = await call('GET', change);
  status(visible, 200);
  expect(visible.body.change).toMatchObject({
    kind: 'candidate',
    candidate: target.candidate,
    reading: { selected: false },
  });
  expect(JSON.stringify(visible.body)).not.toContain(payload);
  expect(await readChanges()).toEqual(originalChanges);
  expect(await readSelection()).toEqual(initialSelection);
});
