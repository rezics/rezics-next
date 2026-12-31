import { afterAll, expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import { fromPlainText } from '@rezics/document';
import { createAccess } from '../../src/access/index.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { firstPartyAuth, firstPartyCredentials } from '../support/first-party-credentials.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const pool = createPool(process.env.DATABASE_URL!);
afterAll(() => pool.end());

test('a mounted personal memo grant discovers and uses the same exact read and write operations', async () => {
  const checks: boolean[] = [];
  const credential = firstPartyCredentials(
    createKernel({
      pool,
      routeKey: new Uint8Array(32).fill(44),
      receiptKeys: testReceiptKeys(),
      access: (config) =>
        createAccess({
          ...config,
          auth: {
            ...firstPartyAuth,
            async deviceStatusFetch(request: Request) {
              const body = await request.json();
              expect(body.client_id).toBe(PERSONAL_AGENT_CLIENT_ID);
              checks.push(body.catalogue);
              return firstPartyAuth.deviceStatusFetch();
            },
          },
        }),
      writeRate: createWriteRateLimiter({ secret: 'personal-agent-fixture-write-limit-secret' }),
    }),
  );
  const accountId = newId(0x64a5);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch,membership_inverse_complete)
     VALUES ($1,$2,'actor','active',$2,false,1,true)`,
    [routeOf(accountId), accountId],
  );
  await installIdentityGrants(pool, accountId, accountId, ['account:read', 'account:update']);
  const client = await credential(accountId, 'agent_memos:create agent_memos:read', PERSONAL_AGENT_CLIENT_ID);
  const catalogue = await client['openapi.json'].get({ query: { view: 'index' } });
  expect(catalogue.status).toBe(200);
  const paths = JSON.stringify(catalogue.data?.paths);
  expect(paths).toContain('knowledge_memo.create');
  expect(paths).toContain('knowledge_memo.search');
  for (const hidden of [
    'knowledge_memo.trash',
    'knowledge_memo.revise',
    'account.read_preferences',
    'conversation.list',
  ])
    expect(paths).not.toContain(hidden);
  const memos = client.accounts({ accountId }).knowledge.memos;
  const command = () => ({ headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } });
  const created = await memos.post({ body: fromPlainText('Friday reading list') }, command());
  expect(created.status).toBe(200);
  if (!created.data) throw new Error('Expected a private memo receipt');
  const { memoId, versionId } = created.data;
  const target = memos({ memoId });
  // The denied operation shares the same native account action as create.
  expect((await target.$trash.post({ expectedVersionId: versionId }, command())).status).toBe(401);
  expect((await memos.$search.post({ q: 'Friday' })).data?.items).toMatchObject([{ memoId }]);
  expect(checks).toEqual([true, false, false]);
}, 60_000);
