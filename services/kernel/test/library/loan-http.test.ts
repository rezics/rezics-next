import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { encodeCursor } from '../../src/tokens/cursor.ts';
import { accountToken } from '../support/admitted-access.ts';
import { testRouteKey } from '../support/test-kernel.ts';
import { createProfileEntryFixture, entryKey, type NativeProfileFixture } from './support/profile-entry-fixture.ts';

const scopes = ['copy:create', 'copy:update', 'copy:delete', 'copy:list', 'copy:read'];
let now = Date.parse('2026-10-26T12:00:00.000Z');
let native: NativeProfileFixture;

beforeAll(async () => {
  native = await createProfileEntryFixture({
    clock: () => new Date(now),
    ownerScopes: scopes,
  });
}, 120_000);

afterAll(async () => {
  await native?.close();
});

test('an exact loan address reads the current revision and survives return and copy deletion', async () => {
  const owner = await native.identity(['subject:read', ...scopes]);
  const route = routeOf(owner.actor.accountId)!;
  const outsider = await native.identity(['subject:read', 'copy:list'], undefined, route);
  const readOnly = await accountToken({ ...owner.actor, scopes: ['subject:read', 'copy:list'] });
  const send = (method: string, path: string, body?: unknown) => native.send(owner.bearer, method, path, body);
  const subjectId = await native.createSubject('game', 'Exact loan reminder');
  const holding = { location: 'Shelf B', note: 'Blue cloth binding' };
  const createdCopy = await send('POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned', ...holding });
  expect(createdCopy.status).toBe(201);
  const { copy } = (await createdCopy.json()) as { copy: { id: string; revision: number } };
  const counterparty = { kind: 'name', name: '  Private reminder counterparty  ' };
  const created = await send('POST', '/v1/copy-loans', {
    copyId: copy.id,
    copyRevision: copy.revision,
    direction: 'borrowed',
    counterparty,
    startedOn: '2026-10-20',
    dueOn: '2026-10-25',
  });
  expect(created.status).toBe(201);
  const { loan } = (await created.json()) as { loan: { id: string; revision: number } };
  const path = `/v1/copy-loans/${loan.id}`;
  expect((await send('GET', `${path}?accountId=${owner.actor.accountId}`)).status).toBe(400);
  expect((await send('GET', `/v1/copy-loans/${newId(route)}`)).status).toBe(404);
  const foreign = await native.send(outsider.bearer, 'GET', path);
  expect(foreign.status).toBe(404);
  expect(foreign.headers.get('cache-control')).toBe('private, no-store');
  expect(await foreign.text()).not.toContain(counterparty.name.trim());

  const extended = await send('PATCH', path, { revision: loan.revision, dueOn: '2026-10-28' });
  expect(extended.status).toBe(200);
  const { loan: current } = (await extended.json()) as { loan: { revision: number } };
  const list = await send('GET', '/v1/copy-loans?filter=open');
  expect(list.status).toBe(200);
  const open = (await list.json()) as { items: unknown[]; boundary: { today: string } };
  expect(open.items[0]).toMatchObject({ copy: { holding: { ...holding, subject: { id: subjectId } } } });
  const exact = await send('GET', path);
  expect(exact.status).toBe(200);
  expect(exact.headers.get('cache-control')).toBe('private, no-store');
  expect(await exact.json()).toEqual({ item: open.items[0], boundary: open.boundary });
  const viewer = await native.send(readOnly, 'GET', path);
  expect(viewer.status).toBe(200);
  const viewerRead = await viewer.json();
  expect(viewerRead).toMatchObject({
    item: {
      loan: {
        id: loan.id,
        revision: current.revision,
        dueOn: '2026-10-28',
        counterparty,
        actions: { extend: { allowed: false }, return: { allowed: false } },
      },
    },
  });
  expect(viewerRead).not.toHaveProperty('item.loan.actions.void');

  const returnedOn = open.boundary.today;
  const stale = await send('POST', `${path}/return`, { revision: loan.revision, returnedOn });
  expect(stale.status).toBe(409);
  const returned = await send('POST', `${path}/return`, { revision: current.revision, returnedOn });
  expect(returned.status).toBe(200);
  expect((await send('DELETE', `/v1/copies/${copy.id}?revision=${copy.revision}`)).status).toBe(204);
  const after = await send('GET', path);
  expect(after.status).toBe(200);
  const deleted = await after.json();
  expect(deleted).not.toHaveProperty('item.copy.holding');
  expect(deleted).toMatchObject({
    item: {
      loan: {
        id: loan.id,
        copyId: copy.id,
        revision: current.revision + 1,
        returnedOn,
        state: 'returned',
        actions: { return: { allowed: false, reason: 'returned' } },
      },
      copy: { id: copy.id, state: 'deleted' },
    },
  });
}, 120_000);

test('mounted private loan journey replays receipts, orders by the UTC due boundary, and retains returned history', async () => {
  const subjectId = await native.createSubject('game', 'Loan fixture');
  const copyResponse = await native.send('owner', 'POST', '/v1/copies', {
    subjectId,
    kind: 'physical',
    status: 'owned',
  });
  expect(copyResponse.status).toBe(201);
  const { copy } = (await copyResponse.json()) as { copy: { id: string; revision: number } };
  const input = {
    copyId: copy.id,
    copyRevision: copy.revision,
    direction: 'lent',
    counterparty: { kind: 'name', name: '  Kai e\u0301 🐈 "  ' },
    startedOn: '2026-10-20',
    dueOn: '2026-10-26',
  };
  const createKey = entryKey();
  const created = await native.send('owner', 'POST', '/v1/copy-loans', input, createKey);
  if (created.status !== 201) throw new Error(`Loan create returned ${created.status}: ${await created.text()}`);
  expect(created.status).toBe(201);
  // Discard the successful acknowledgement; recovery must use the original key
  // and exact operand, rather than attempt a second private loan.
  await created.body?.cancel();
  const recovered = await native.send('owner', 'POST', '/v1/copy-loans', input, createKey);
  expect(recovered.status).toBe(201);
  const original = await recovered.json();
  expect(original).toMatchObject({
    loan: { direction: 'lent', counterparty: input.counterparty, state: 'due' },
  });
  const replay = await native.send('owner', 'POST', '/v1/copy-loans', input, createKey);
  expect(replay.status).toBe(201);
  expect(await replay.json()).toEqual(original);
  await native.activate(native.replacementDigest);
  expect(await (await native.send('owner', 'POST', '/v1/copy-loans', input, createKey)).json()).toEqual(original);
  await native.activate(native.originalDigest);

  const duplicate = await native.send('owner', 'POST', '/v1/copy-loans', input, entryKey());
  expect(duplicate.status).toBe(409);

  const openPath = '/v1/copy-loans?filter=open&limit=20';
  const onDueDay = await native.send('owner', 'GET', openPath);
  if (onDueDay.status !== 200) throw new Error(`Loan list returned ${onDueDay.status}: ${await onDueDay.text()}`);
  expect(onDueDay.status).toBe(200);
  expect(await onDueDay.json()).toMatchObject({
    boundary: { calendar: 'gregorian', zone: 'UTC', today: '2026-10-26' },
    items: [{ loan: { counterparty: input.counterparty, state: 'due' }, copy: { id: copy.id } }],
  });
  const loan = (original as { loan: { id: string } }).loan;
  now = Date.parse('2026-10-26T23:59:59.999Z');
  const extended = await native.send('owner', 'PATCH', `/v1/copy-loans/${loan.id}`, {
    revision: 1,
    dueOn: '2026-10-28',
  });
  expect(extended.status).toBe(200);
  expect(await extended.json()).toMatchObject({ loan: { revision: 2, dueOn: '2026-10-28', state: 'due' } });
  now = Date.parse('2026-10-27T00:00:00.000Z');
  expect(await (await native.send('owner', 'GET', openPath)).json()).toMatchObject({
    items: [{ loan: { id: loan.id, state: 'due' } }],
  });

  const ownerId = native.owner.actor.accountId;
  const routeKey = testRouteKey();
  const usedRoutes = new Set([routeOf(ownerId)]);
  const people: { id: string; label: string }[] = [];
  for (const label of ['Original loan counterparty', 'Current loan counterparty']) {
    let key = native.homeKey(ownerId);
    while (usedRoutes.has(subjectTarget(routeKey, ownerId, key).route)) key = native.homeKey(ownerId);
    const response = await native.send(
      'owner',
      'POST',
      '/v1/subjects',
      { type: 'schema:Person', labels: { en: label } },
      key,
    );
    expect(response.status).toBe(201);
    const { subject } = (await response.json()) as { subject: { id: string } };
    expect(usedRoutes.has(routeOf(subject.id))).toBe(false);
    usedRoutes.add(routeOf(subject.id));
    await native.awaitCurrentIdentity(subject.id);
    people.push({ id: subject.id, label });
  }
  people.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const survivor = people[0]!;
  const redirected = people[1]!;
  const personCopyResponse = await native.send('owner', 'POST', '/v1/copies', {
    subjectId,
    kind: 'physical',
    status: 'owned',
  });
  expect(personCopyResponse.status).toBe(201);
  const { copy: personCopy } = (await personCopyResponse.json()) as { copy: { id: string; revision: number } };
  const personInput = {
    copyId: personCopy.id,
    copyRevision: personCopy.revision,
    direction: 'borrowed',
    counterparty: { kind: 'person', personId: redirected.id },
    startedOn: '2026-10-20',
    dueOn: '2026-10-27',
  };
  const personKey = entryKey();
  const personLoanResponse = await native.send('owner', 'POST', '/v1/copy-loans', personInput, personKey);
  expect(personLoanResponse.status).toBe(201);
  const { loan: personLoan } = (await personLoanResponse.json()) as { loan: { id: string } };
  const personPage = (await (await native.send('owner', 'GET', openPath)).json()) as {
    items: { loan: { id: string; counterparty: Record<string, unknown> } }[];
  };
  const beforeMerge = personPage.items.find(({ loan: item }) => item.id === personLoan.id)?.loan.counterparty;
  expect(beforeMerge).toMatchObject({ kind: 'person', personId: redirected.id, displayName: redirected.label });
  await native.admitSubjectMerge(survivor.id, redirected.id);
  const afterMerge = await (await native.send('owner', 'GET', openPath)).json();
  expect(afterMerge).toMatchObject({
    items: [
      {
        loan: {
          id: personLoan.id,
          counterparty: { kind: 'person', personId: redirected.id, displayName: survivor.label },
        },
      },
      { loan: { id: loan.id, counterparty: input.counterparty } },
    ],
  });
  const mergedReplay = await native.send('owner', 'POST', '/v1/copy-loans', personInput, personKey);
  expect(mergedReplay.status).toBe(201);
  expect(await mergedReplay.json()).toMatchObject({ loan: { id: personLoan.id, copyId: personCopy.id, revision: 1 } });
  const personReturned = await native.send('owner', 'POST', `/v1/copy-loans/${personLoan.id}/return`, {
    revision: 1,
    returnedOn: '2026-10-26',
  });
  expect(personReturned.status).toBe(200);

  const stale = await native.send('owner', 'PATCH', `/v1/copy-loans/${loan.id}`, { revision: 1, dueOn: '2026-10-29' });
  expect(stale.status).toBe(409);

  const disposal = await native.send('owner', 'PATCH', `/v1/copies/${copy.id}`, {
    revision: 1,
    status: 'disposed',
    disposedOn: '2026-10-27',
  });
  expect(disposal.status).toBe(409);
  const deletion = await native.send('owner', 'DELETE', `/v1/copies/${copy.id}?revision=1`);
  expect(deletion.status).toBe(409);

  const returnKey = entryKey();
  const returned = await native.send(
    'owner',
    'POST',
    `/v1/copy-loans/${loan.id}/return`,
    { revision: 2, returnedOn: '2026-10-27' },
    returnKey,
  );
  expect(returned.status).toBe(200);
  const returnedBody = await returned.json();
  expect(returnedBody).toMatchObject({ loan: { revision: 3, returnedOn: '2026-10-27', state: 'returned' } });
  const returnReplay = await native.send(
    'owner',
    'POST',
    `/v1/copy-loans/${loan.id}/return`,
    { revision: 2, returnedOn: '2026-10-27' },
    returnKey,
  );
  expect(await returnReplay.json()).toEqual(returnedBody);
  const repeatedReturn = await native.send('owner', 'POST', `/v1/copy-loans/${loan.id}/return`, {
    revision: 3,
    returnedOn: '2026-10-27',
  });
  expect(repeatedReturn.status).toBe(409);

  const cleared = await native.send('owner', 'DELETE', `/v1/copies/${copy.id}?revision=1`);
  expect(cleared.status).toBe(204);
  const history = await native.send('owner', 'GET', '/v1/copy-loans?filter=history&limit=20');
  expect(history.status).toBe(200);
  expect(await history.json()).toMatchObject({
    items: [
      { loan: { id: loan.id, counterparty: input.counterparty, state: 'returned' }, copy: { state: 'deleted' } },
      { loan: { id: personLoan.id, state: 'returned' }, copy: { state: 'available' } },
    ],
  });

  const mergedCreate = await native.send('owner', 'POST', '/v1/copy-loans', personInput, entryKey());
  expect(mergedCreate.status).toBe(201);
  const { loan: mergedLoan } = (await mergedCreate.json()) as { loan: { id: string } };
  expect(mergedLoan.id).not.toBe(personLoan.id);
  expect(mergedLoan).toMatchObject({
    copyId: personCopy.id,
    counterparty: { kind: 'person', personId: redirected.id, displayName: survivor.label },
    startedOn: '2026-10-20',
    dueOn: '2026-10-27',
  });
}, 120_000);

test('maximum mounted open page retains its sentinel and rejects continuation after a generation change', async () => {
  // Keep an interrupted receipt journey's open loans out of this owner's ordered page.
  const owner = await native.identity(['subject:read', ...scopes]);
  const accountId = owner.actor.accountId;
  const send = (method: string, path: string, body?: unknown) => native.send(owner.bearer, method, path, body);
  const subjectId = await native.createSubject('game', 'Loan page fixture');
  const maximumName = '\u{1f9ed}'.repeat(300);
  const createdCopy = await send('POST', '/v1/copies', {
    subjectId,
    kind: 'physical',
    status: 'owned',
  });
  expect(createdCopy.status).toBe(201);
  const { copy } = (await createdCopy.json()) as { copy: { id: string; revision: number } };
  const createdLoan = await send('POST', '/v1/copy-loans', {
    copyId: copy.id,
    copyRevision: copy.revision,
    direction: 'borrowed',
    counterparty: { kind: 'name', name: maximumName },
    startedOn: '2026-10-20',
    dueOn: '9999-12-31',
  });
  expect(createdLoan.status).toBe(201);
  const { loan } = (await createdLoan.json()) as { loan: { id: string } };
  const route = routeOf(copy.id)!;
  const copies = Array.from({ length: 100 }, () => newId(route));
  const loans = copies.map(
    (_, index) =>
      `10000000-0000-7000-8000-${route.toString(16).padStart(4, '0')}${(index + 1).toString(16).padStart(8, '0')}`,
  );
  // Populate the boundary from genuine native copy/loan operands. The assertions
  // receive the mounted operation, including its current-source presentation.
  await native.pool.query(
    `INSERT INTO library.copy
    (route,copy_id,account_id,subject_id,status,revision,created_at,updated_at,transaction_id,kind,library_profile_pin,kind_profile_pin,status_profile_pin)
    SELECT c.route,p.id,c.account_id,c.subject_id,c.status,c.revision,c.created_at,c.updated_at,c.transaction_id,
           c.kind,c.library_profile_pin,c.kind_profile_pin,c.status_profile_pin
      FROM library.copy c CROSS JOIN unnest($3::uuid[]) p(id)
     WHERE c.route=$1 AND c.copy_id=$2`,
    [route, copy.id, copies],
  );
  await native.pool.query(
    `INSERT INTO library.copy_loan
    (route,loan_id,account_id,copy_id,direction,counterparty_kind,counterparty_name,counterparty_person_id,
     started_on,due_on,returned_on,revision,created_at,updated_at,transaction_id)
    SELECT l.route,p.id,l.account_id,p.copy_id,l.direction,l.counterparty_kind,l.counterparty_name,
           l.counterparty_person_id,l.started_on,CASE WHEN p.n=1 THEN NULL ELSE l.due_on END,
           NULL,1,l.created_at,l.updated_at,l.transaction_id
      FROM library.copy_loan l CROSS JOIN unnest($3::uuid[],$4::uuid[]) WITH ORDINALITY p(id,copy_id,n)
     WHERE l.route=$1 AND l.loan_id=$2`,
    [route, loan.id, loans, copies],
  );

  type Page = {
    items: {
      loan: { id: string; dueOn: string | null; counterparty: { kind: string; name: string } };
      copy: { state: string };
    }[];
    nextCursor: string | null;
    generation: number;
  };
  const firstResponse = await send('GET', '/v1/copy-loans?filter=open&limit=100');
  expect(firstResponse.status).toBe(200);
  const first = (await firstResponse.json()) as Page;
  expect(first.items).toHaveLength(100);
  expect(first.items.every((item) => item.loan.dueOn === '9999-12-31' && item.copy.state === 'available')).toBe(true);
  expect(
    first.items.every((item) => item.loan.counterparty.kind === 'name' && item.loan.counterparty.name === maximumName),
  ).toBe(true);
  expect(first.items.map((item) => item.loan.id)).toEqual([loan.id, ...loans.slice(1)].sort());
  expect(first.nextCursor).toBeString();
  // The selected holding is behind a full due-date window. The other requested copy has no loan.
  const selectedPath = `/v1/copy-loans?copyIds=${copies[0]},${newId(route)}`;
  const selected = await send('GET', selectedPath);
  expect(selected.status).toBe(200);
  expect(await selected.json()).toMatchObject({
    items: [{ loan: { id: loans[0], copyId: copies[0] } }],
    nextCursor: null,
  });
  for (const suffix of ['&limit=1', '&filter=history', '&direction=lent', '&cursor=invalid'])
    expect((await send('GET', selectedPath + suffix)).status).toBe(400);
  const nextPath = `/v1/copy-loans?filter=open&limit=100&cursor=${encodeURIComponent(first.nextCursor!)}`;
  const nextResponse = await send('GET', nextPath);
  expect(nextResponse.status).toBe(200);
  expect(await nextResponse.json()).toMatchObject({
    items: [{ loan: { id: loans[0], dueOn: null } }],
    nextCursor: null,
  });
  const legacyCursor = encodeCursor(
    native.tokens,
    {
      operation: 'copy-loan.list',
      parameters: {
        accountId,
        filter: 'open',
        order: 'dueOn-asc-loanId-asc',
        lifetime: 'generation-15m-v1',
      },
    },
    { epoch: first.generation, after: ['9999-12-31', first.items.at(-1)!.loan.id] },
  );
  const legacyResponse = await send(
    'GET',
    `/v1/copy-loans?filter=open&limit=100&cursor=${encodeURIComponent(legacyCursor)}`,
  );
  expect(legacyResponse.status).toBe(200);
  expect(await legacyResponse.json()).toMatchObject({
    items: [{ loan: { id: loans[0], dueOn: null } }],
    nextCursor: null,
  });

  const extended = await send('PATCH', `/v1/copy-loans/${loans[0]}`, {
    revision: 1,
    dueOn: '2026-10-29',
  });
  expect(extended.status).toBe(200);
  const stale = await send('GET', nextPath);
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ code: 'stale_cursor' });

  await native.pool.query(
    `UPDATE library.copy_loan SET returned_on='2026-10-30', revision=revision+1
      WHERE route=$1 AND account_id=$2 AND loan_id=ANY($3::uuid[])`,
    [route, accountId, loans.slice(0, 51)],
  );
  const historyResponse = await send('GET', '/v1/copy-loans?filter=history&limit=100');
  expect(historyResponse.status).toBe(200);
  const historyFirst = (await historyResponse.json()) as Page;
  expect(historyFirst.items).toHaveLength(50);
  expect(historyFirst.items.map((item) => item.loan.id)).toEqual(loans.slice(1, 51).reverse());
  expect(historyFirst.items.every((item) => item.loan.dueOn === '9999-12-31' && item.copy.state === 'available')).toBe(
    true,
  );
  expect(historyFirst.nextCursor).toBeString();
  const historyNext = await send(
    'GET',
    `/v1/copy-loans?filter=history&limit=100&cursor=${encodeURIComponent(historyFirst.nextCursor!)}`,
  );
  expect(historyNext.status).toBe(200);
  expect(await historyNext.json()).toMatchObject({
    items: [{ loan: { id: loans[0], state: 'returned' } }],
    nextCursor: null,
  });

  await native.pool.query(
    `UPDATE library.copy_loan SET returned_on='2026-10-30', revision=revision+1
      WHERE route=$1 AND account_id=$2 AND loan_id=ANY($3::uuid[])`,
    [route, accountId, [...loans.slice(51), loan.id]],
  );
  const empty = await send('GET', '/v1/copy-loans?filter=open&limit=100');
  expect(empty.status).toBe(200);
  expect(await empty.json()).toMatchObject({ items: [], nextCursor: null });
}, 120_000);

test('mounted loan predicates constrain the private rows and bind filtered continuations', async () => {
  const owner = await native.identity(['subject:read', ...scopes]);
  const send = (method: string, path: string, body?: unknown) => native.send(owner.bearer, method, path, body);
  const subjectId = await native.createSubject('game', 'Filtered loans');
  async function create(direction: 'borrowed' | 'lent', dueOn: string | null) {
    const copyResponse = await send('POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned' });
    expect(copyResponse.status).toBe(201);
    const { copy } = (await copyResponse.json()) as { copy: { id: string; revision: number } };
    const response = await send('POST', '/v1/copy-loans', {
      copyId: copy.id,
      copyRevision: copy.revision,
      direction,
      counterparty: { kind: 'name', name: 'Private filtered loan' },
      startedOn: '2026-10-20',
      dueOn,
    });
    expect(response.status).toBe(201);
    return ((await response.json()) as { loan: { id: string } }).loan.id;
  }

  const earlier = await create('borrowed', '2026-10-21');
  const lent = await create('lent', '2026-10-22');
  const onCutoff = await create('borrowed', '2026-10-23');
  const later = await create('borrowed', '2026-10-24');
  const undated = await create('borrowed', null);

  const filtered = '/v1/copy-loans?direction=borrowed&dueThrough=2026-10-23&limit=1';
  const first = await send('GET', filtered);
  expect(first.status).toBe(200);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const firstPage = (await first.json()) as { items: { loan: { id: string } }[]; nextCursor: string | null };
  expect(firstPage.items.map(({ loan }) => loan.id)).toEqual([earlier]);
  expect(firstPage.nextCursor).toBeString();

  const continuation = `&cursor=${encodeURIComponent(firstPage.nextCursor!)}`;
  const second = await send('GET', filtered + continuation);
  expect(second.status).toBe(200);
  expect(await second.json()).toMatchObject({
    items: [{ loan: { id: onCutoff, dueOn: '2026-10-23' } }],
    nextCursor: null,
  });

  for (const different of [filtered.replace('borrowed', 'lent'), filtered.replace('10-23', '10-24')]) {
    const mismatch = await send('GET', different + continuation);
    expect(mismatch.status).toBe(400);
    expect(await mismatch.json()).toMatchObject({ code: 'invalid_cursor' });
  }
  const foreign = await native.send('owner', 'GET', filtered + continuation);
  expect(foreign.status).toBe(400);
  const foreignProblem = await foreign.text();
  expect(foreignProblem).toContain('invalid_cursor');
  expect(foreignProblem).not.toContain('Private filtered loan');

  const directionOnly = await send('GET', '/v1/copy-loans?direction=borrowed');
  expect(directionOnly.status).toBe(200);
  expect(await directionOnly.json()).toMatchObject({
    items: [earlier, onCutoff, later, undated].map((id) => ({ loan: { id } })),
    nextCursor: null,
  });

  for (const path of ['/v1/copy-loans?dueThrough=2026-02-30', '/v1/copy-loans?filter=history&dueThrough=2026-10-23']) {
    const invalid = await send('GET', path);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: 'invalid_request' });
  }

  for (const [loanId, returnedOn] of [
    [earlier, '2026-10-24'],
    [onCutoff, '2026-10-25'],
    [lent, '2026-10-26'],
  ]) {
    const returned = await send('POST', `/v1/copy-loans/${loanId}/return`, { revision: 1, returnedOn });
    expect(returned.status).toBe(200);
  }
  const stale = await send('GET', filtered + continuation);
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ code: 'stale_cursor' });

  const history = '/v1/copy-loans?filter=history&direction=borrowed&limit=1';
  const historyFirst = await send('GET', history);
  expect(historyFirst.status).toBe(200);
  const historyPage = (await historyFirst.json()) as typeof firstPage;
  expect(historyPage.items.map(({ loan }) => loan.id)).toEqual([onCutoff]);
  expect(historyPage.nextCursor).toBeString();
  const historySecond = await send('GET', `${history}&cursor=${encodeURIComponent(historyPage.nextCursor!)}`);
  expect(historySecond.status).toBe(200);
  expect(await historySecond.json()).toMatchObject({
    items: [{ loan: { id: earlier, returnedOn: '2026-10-24' } }],
    nextCursor: null,
  });
}, 120_000);

test('voiding an exact open loan retains its private record and releases only its copy', async () => {
  const owner = await native.identity(['subject:read', ...scopes]);
  const send = (method: string, path: string, body?: unknown, key?: string) =>
    native.send(owner.bearer, method, path, body, key);
  const subjectId = await native.createSubject('game', 'Void a misrecorded loan');
  const createdCopy = await send('POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned' });
  expect(createdCopy.status).toBe(201);
  const { copy } = (await createdCopy.json()) as { copy: { id: string; revision: number } };
  const day = new Date(now).toISOString().slice(0, 10);
  const original = {
    copyId: copy.id,
    copyRevision: copy.revision,
    direction: 'lent',
    counterparty: { kind: 'name', name: '  Original private name  ' },
    startedOn: '2026-11-20',
    dueOn: '2026-11-22',
  };
  const openPath = '/v1/copy-loans?filter=open&direction=lent';
  const createPath = '/v1/copy-loans';
  const copyPath = `/v1/copies/${copy.id}`;
  const created = await send('POST', createPath, original);
  expect(created.status).toBe(201);
  const { loan } = (await created.json()) as { loan: { id: string; revision: number } };
  const voidPath = `${createPath}/${loan.id}/void`;
  const before = await send('GET', openPath);
  expect(before.status).toBe(200);
  const open = (await before.json()) as { generation: number };
  expect(open).toMatchObject({ items: [{ loan: { id: loan.id, actions: { void: { allowed: true } } } }] });
  expect((await send('POST', createPath, original)).status).toBe(409);
  expect((await send('DELETE', `${copyPath}?revision=${copy.revision}`)).status).toBe(409);
  expect((await send('POST', voidPath, { revision: loan.revision + 1 })).status).toBe(409);
  const foreign = await native.send('owner', 'POST', voidPath, { revision: loan.revision });
  expect(foreign.status).toBe(404);
  expect(await foreign.text()).not.toContain(original.counterparty.name.trim());

  // The Game fixture cannot produce lent; stage the retained status that other
  // copy profiles can write while observing the actual Loan and Copy routes.
  const changed = await native.pool.query<{ revision: number }>(
    `UPDATE library.copy SET status='lent', revision=revision+1
      WHERE route=$1 AND account_id=$2 AND copy_id=$3 RETURNING revision`,
    [routeOf(copy.id), owner.actor.accountId, copy.id],
  );
  expect(changed.rows).toEqual([{ revision: copy.revision + 1 }]);
  const lentRevision = copy.revision + 1;
  const eligibility = await send('GET', openPath);
  expect(eligibility.status).toBe(200);
  expect(await eligibility.json()).toMatchObject({
    items: [{ loan: { id: loan.id, actions: { void: { allowed: true } } }, copy: { status: 'lent' } }],
  });
  const extension = await send('PATCH', `${createPath}/${loan.id}`, { revision: loan.revision, dueOn: '2026-11-23' });
  expect(extension.status).toBe(409);

  const key = entryKey();
  const body = { revision: loan.revision };
  const result = await send('POST', voidPath, body, key);
  expect(result.status).toBe(200);
  expect(result.headers.get('cache-control')).toBe('private, no-store');
  await result.body?.cancel();
  const replay = await send('POST', voidPath, body, key);
  expect(replay.status).toBe(200);
  const originalRecord = {
    id: loan.id,
    copyId: copy.id,
    direction: original.direction,
    counterparty: original.counterparty,
    startedOn: original.startedOn,
    dueOn: original.dueOn,
    returnedOn: null,
    voidedOn: day,
    revision: loan.revision + 1,
  };
  expect(await replay.json()).toMatchObject({
    loan: {
      ...originalRecord,
      state: 'voided',
      actions: {
        extend: { allowed: false, reason: 'voided' },
        return: { allowed: false, reason: 'voided' },
      },
    },
  });
  expect((await send('POST', voidPath, { revision: originalRecord.revision }, key)).status).toBe(422);
  expect((await send('POST', voidPath, { revision: originalRecord.revision })).status).toBe(409);
  const after = await send('GET', `${openPath}&dueThrough=9999-12-31`);
  expect(after.status).toBe(200);
  expect(await after.json()).toMatchObject({ generation: open.generation + 1, items: [], nextCursor: null });
  const receipts = await native.pool.query(
    `SELECT response FROM core.receipt
      WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2 AND command_kind='library.copy-loan.void'`,
    [partitionOf(routeOf(owner.actor.accountId)!), owner.actor.accountId],
  );
  expect(receipts.rows).toHaveLength(1);
  expect(receipts.rows[0]?.response).toMatchObject(originalRecord);

  const unchanged = await send('GET', copyPath);
  expect(unchanged.status).toBe(200);
  expect(await unchanged.json()).toMatchObject({ copy: { id: copy.id, status: 'lent', revision: lentRevision } });
  const reset = await send('PATCH', copyPath, { revision: lentRevision, status: 'owned' });
  expect(reset.status).toBe(200);
  const { copy: ownedCopy } = (await reset.json()) as { copy: { revision: number } };
  const replacement = await send('POST', createPath, {
    ...original,
    copyRevision: ownedCopy.revision,
    startedOn: '2026-10-20',
    dueOn: null,
  });
  expect(replacement.status).toBe(201);
  const { loan: next } = (await replacement.json()) as { loan: { id: string; revision: number } };
  expect(next.id).not.toBe(loan.id);
  const deletePath = `${copyPath}?revision=${ownedCopy.revision}`;
  expect((await send('DELETE', deletePath)).status).toBe(409);
  const returned = await send('POST', `${createPath}/${next.id}/return`, {
    revision: next.revision,
    returnedOn: '2026-10-25',
  });
  expect(returned.status).toBe(200);
  expect((await send('DELETE', deletePath)).status).toBe(204);

  const historyPath = '/v1/copy-loans?filter=history&direction=lent&limit=1';
  const history = await send('GET', historyPath);
  expect(history.status).toBe(200);
  const historyPage = (await history.json()) as { nextCursor: string };
  expect(historyPage).toMatchObject({
    items: [
      {
        loan: { ...originalRecord, state: 'voided', actions: { void: { allowed: false, reason: 'voided' } } },
        copy: { state: 'deleted' },
      },
    ],
    nextCursor: expect.any(String),
  });
  const continuation = await send('GET', `${historyPath}&cursor=${encodeURIComponent(historyPage.nextCursor)}`);
  expect(continuation.status).toBe(200);
  expect(await continuation.json()).toMatchObject({
    items: [{ loan: { id: next.id, state: 'returned', returnedOn: '2026-10-25' }, copy: { state: 'deleted' } }],
    nextCursor: null,
  });
}, 120_000);

test('current account authorization fences exact loan receipt replay', async () => {
  const owner = await native.identity(['subject:read', ...scopes]);
  const subjectId = await native.createSubject('game');
  const copyResponse = await native.send(owner.bearer, 'POST', '/v1/copies', {
    subjectId,
    kind: 'physical',
    status: 'owned',
  });
  expect(copyResponse.status).toBe(201);
  const { copy } = (await copyResponse.json()) as { copy: { id: string; revision: number } };
  const input = {
    copyId: copy.id,
    copyRevision: copy.revision,
    direction: 'lent',
    counterparty: { kind: 'name', name: 'private replay name' },
    startedOn: '2026-10-20',
    dueOn: null,
  };
  const key = entryKey();
  expect((await native.send(owner.bearer, 'POST', '/v1/copy-loans', input, key)).status).toBe(201);
  await native.suspend(owner.actor.accountId);
  const replay = await native.send(owner.bearer, 'POST', '/v1/copy-loans', input, key);
  expect([401, 403, 404]).toContain(replay.status);
  expect(await replay.text()).not.toContain('private replay name');
});
