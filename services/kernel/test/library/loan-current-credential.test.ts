import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { GrantDeniedError } from '../../src/access/contract/errors.ts';
import * as copyContext from '../../src/library/copy-list-context.ts';
import { createLoanCommands } from '../../src/library/loan-commands.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { accountToken } from '../support/admitted-access.ts';
import { testRouteKey } from '../support/test-kernel.ts';
import { createProfileEntryFixture, type NativeProfileFixture } from './support/profile-entry-fixture.ts';

let native: NativeProfileFixture;
let loans: ReturnType<typeof createLoanCommands>;

beforeAll(async () => {
  native = await createProfileEntryFixture({ ownerScopes: ['copy:create', 'copy:list'] });
  loans = createLoanCommands({
    pool: native.pool,
    access: native.access,
    tokens: native.tokens,
    routeKey: testRouteKey(),
  });
}, 120_000);

afterAll(async () => native?.close());

test('current owner reads every page shape; a floor advance during enrichment denies the retired credential', async () => {
  const owner = native.owner.actor;
  const route = routeOf(owner.accountId)!;
  for (const filter of ['open', 'history'] as const)
    expect((await loans.listLoans(owner, { filter, limit: 20 })).items).toEqual([]);

  const subjectId = await native.createSubject('game');
  const created = await native.send('owner', 'POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned' });
  expect(created.status).toBe(201);
  const { copy } = (await created.json()) as { copy: { id: string } };
  const person = await native.send(
    'owner',
    'POST',
    '/v1/subjects',
    { type: 'schema:Person', labels: { en: 'Open counterparty' } },
    native.homeKey(owner.accountId),
  );
  expect(person.status).toBe(201);
  const { subject } = (await person.json()) as { subject: { id: string } };
  await native.awaitCurrentIdentity(subject.id);
  const openLoanId = newId(route);
  const historyLoanId = newId(route);
  await native.pool.query(
    `INSERT INTO library.copy_loan
       (route,loan_id,account_id,copy_id,direction,counterparty_kind,counterparty_name,counterparty_person_id,
        started_on,due_on,returned_on,created_at,updated_at,transaction_id)
     VALUES ($1,$2,$3,$4,'lent','person',NULL,$9,'2026-10-01','2026-10-20',NULL,now(),now(),$5),
            ($1,$6,$3,$7,'borrowed','name','History counterparty',NULL,'2026-09-01','2026-09-20',
             '2026-09-15',now(),now(),$8)`,
    [route, openLoanId, owner.accountId, copy.id, newId(route), historyLoanId, newId(route), newId(route), subject.id],
  );

  const exact = await loans.readLoanWithObservation(owner, openLoanId);
  expect(exact.item.loan.id).toBe(openLoanId);
  const open = () => native.send('owner', 'GET', '/v1/copy-loans?filter=open');
  expect(await (await open()).json()).toMatchObject({
    items: [{ loan: { id: openLoanId, counterparty: { displayName: 'Open counterparty' } }, copy: { id: copy.id } }],
  });

  // Retire the real bearer after enrichment has revalidated the selected page, before HTTP can disclose it.
  const enrich = copyContext.attachCopyListContext;
  let retired = false;
  const context = spyOn(copyContext, 'attachCopyListContext').mockImplementation(async (...args) => {
    const rows = await enrich(...args);
    if (rows.some((row) => row.subjectId === subjectId)) {
      await native.pool.query('UPDATE access.account SET minimum_authn_epoch=2 WHERE route=$1 AND account_id=$2', [
        route,
        owner.accountId,
      ]);
      retired = true;
    }
    return rows;
  });
  try {
    const response = await open();
    expect(retired).toBe(true);
    expect(response.status).toBe(403);
    const body = await response.text();
    for (const value of [openLoanId, copy.id, subject.id, 'Open counterparty']) expect(body).not.toContain(value);
  } finally {
    context.mockRestore();
  }
  await expect(exact.revalidate()).rejects.toBeInstanceOf(GrantDeniedError);

  const currentOwner = { ...owner, authnEpoch: 2 };
  for (const [filter, expectedId] of [
    ['open', openLoanId],
    ['history', historyLoanId],
  ] as const) {
    await expect(loans.listLoans(owner, { filter, limit: 20 })).rejects.toBeInstanceOf(GrantDeniedError);
    const page = await loans.listLoans(currentOwner, { filter, limit: 20 });
    expect(page.items.map(({ loan }) => loan.id)).toEqual([expectedId]);
  }
  await expect(loans.assertCurrentOwner(currentOwner)).resolves.toBeUndefined();

  const currentBearer = await accountToken({
    accountId: owner.accountId,
    clientId: owner.clientId,
    scopes: owner.scopes,
    authnEpoch: 2,
    requestedBy: owner.requestedBy,
  });
  const getLoans = (bearer: string, filter: 'open' | 'history') =>
    native.handle(
      new Request(`http://kernel.test/v1/copy-loans?filter=${filter}`, {
        headers: { authorization: `Bearer ${bearer}` },
      }),
    );
  const getLoan = (bearer: string) =>
    native.handle(
      new Request(`http://kernel.test/v1/copy-loans/${openLoanId}`, {
        headers: { authorization: `Bearer ${bearer}` },
      }),
    );
  expect((await getLoan(currentBearer)).status).toBe(200);
  const retiredPoint = await getLoan(native.owner.bearer);
  expect(retiredPoint.status).not.toBe(200);
  expect(await retiredPoint.text()).not.toContain('Open counterparty');
  for (const filter of ['open', 'history'] as const) {
    const current = await getLoans(currentBearer, filter);
    expect(current.status).toBe(200);
    const retired = await getLoans(native.owner.bearer, filter);
    expect(retired.status).not.toBe(200);
    expect(await retired.text()).not.toContain('counterparty');
  }

  await native.pool.query('DELETE FROM library.copy_loan WHERE route=$1 AND account_id=$2', [route, owner.accountId]);
  for (const filter of ['open', 'history'] as const) {
    expect((await loans.listLoans(currentOwner, { filter, limit: 20 })).items).toEqual([]);
    expect((await getLoans(currentBearer, filter)).status).toBe(200);
    await expect(loans.listLoans(owner, { filter, limit: 20 })).rejects.toBeInstanceOf(GrantDeniedError);
  }
}, 120_000);
