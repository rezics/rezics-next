import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { nativeErasurePage, startNativeErasure } from '../src/erasure-native.ts';
import { readRecoveryCopySource } from '../src/recovery-copy-source.ts';
import { issuer, nativeErasureFixtures } from './support/erasure-native.ts';

const acquire = nativeErasureFixtures();

test('pending signup loses its challenge at erasure and retains only a nonsecret delivery locator for the receiver', async () => {
  const f = await acquire({
    turnstile: {
      secret: 'fixture',
      fetch: (async () =>
        Response.json({ success: true, action: 'signup', hostname: new URL(issuer).hostname })) as typeof fetch,
    },
  });
  const email = 'pending@example.test';
  const started = await f.call('/signup/passkey/start', {
    key: randomUUID(),
    handle: 'pending-proof',
    email,
    turnstile_token: 'fixture',
  });
  expect(started.status).toBe(200);
  const { registration_id } = await started.json();
  const row = (
    await f.pool.query(
      `SELECT s.account_id,p.delivery_id,p.retire_at=s.expires_at AS bound
    FROM auth_signup_passkey p JOIN auth_registration_stage s USING(registration_id) WHERE registration_id=$1`,
      [registration_id],
    )
  ).rows[0]!;
  expect(row.bound).toBe(true);
  const code = f.deliveries.at(-1)!.token;
  const source = await readRecoveryCopySource(f.pool, row.delivery_id);
  expect(source).toMatchObject({
    producer: 'account-mail/1',
    sourceComponent: 'auth_signup_passkey',
    roles: { account_id: row.account_id },
    custody: 'unknown',
    status: 'unknown',
    attempts: 1,
  });
  expect(JSON.stringify(source)).not.toContain(email);
  expect(JSON.stringify(source)).not.toContain(code);
  const id = await startNativeErasure(f.pool, row.account_id, 1);
  await expect(
    f.pool.query('UPDATE auth_signup_passkey SET cancelled=true WHERE registration_id=$1', [registration_id]),
  ).rejects.toThrow('Auth erasure fence');
  for (let i = 0; i < 150; i++) {
    const page = await nativeErasurePage(f.pool, id);
    if (page.state === 'pending') break;
  }
  expect(
    (await f.pool.query('SELECT 1 FROM auth_signup_passkey WHERE registration_id=$1', [registration_id])).rowCount,
  ).toBe(0);
  expect(
    (
      await f.pool.query('SELECT reservation_id FROM auth_registration_stage WHERE registration_id=$1', [
        registration_id,
      ])
    ).rows[0]?.reservation_id,
  ).toBeString();
  expect((await f.call('/signup/passkey/options', { registration_id, email, code })).status).toBe(400);
  expect(await readRecoveryCopySource(f.pool, row.delivery_id)).toEqual(source);
}, 120_000);

test('native erasure fences attached records and drains approvals for the previous session across subjects', async () => {
  const f = await acquire();
  const { accountId } = await f.person('protected');
  const survivor = await f.person('survivor');
  const session = (await f.pool.query('SELECT id FROM session WHERE "userId"=$1', [accountId])).rows[0]!.id;
  await f.pool.query("INSERT INTO auth_device_policy(account_id,level) VALUES($1,'enhanced')", [accountId]);
  await f.pool.query(
    `INSERT INTO auth_installation(account_id,id,public_key,label)
    SELECT $1,'installation-'||n,'test-'||n,'Test device' FROM generate_series(1,19) n`,
    [accountId],
  );
  await f.pool.query(
    "INSERT INTO auth_installation_session(session_id,installation_id,temporary) VALUES($1,'installation-1',false)",
    [session],
  );
  await f.pool.query(
    "INSERT INTO auth_vault_review(session_id,review,fingerprint,suffix,expires_at) VALUES($1,gen_random_uuid(),'test','1234',now()+interval '5 minutes')",
    [session],
  );
  await f.pool.query(
    "INSERT INTO auth_browser_binding(session_id,handle,challenge_expires) VALUES($1,'test',now()+interval '1 minute') ON CONFLICT DO NOTHING",
    [session],
  );
  await f.pool.query("INSERT INTO auth_recovery_kit(account_id,key_hash) VALUES($1,repeat('1',64))", [accountId]);
  await f.pool.query(
    `INSERT INTO auth_device_challenge
      (challenge_hash,review_id,issuer,account_id,client_id,scopes,authn_epoch,generation,previous_session,action,digest,label)
    SELECT 'pending-'||n,gen_random_uuid(),$1,$2,'erasure-web','{}',1,1,$3,'login','digest','Test'
      FROM generate_series(1,14) n`,
    [issuer, survivor.accountId, session],
  );
  const id = await startNativeErasure(f.pool, accountId, 1);
  for (const table of ['auth_browser_binding', 'auth_installation_session', 'auth_vault_review']) {
    await expect(
      f.pool.query(`UPDATE ${table} SET session_id=session_id WHERE session_id=$1`, [session]),
    ).rejects.toThrow('Auth erasure fence');
  }
  await expect(
    f.pool.query('UPDATE auth_device_challenge SET label=label WHERE previous_session=$1', [session]),
  ).rejects.toThrow('Auth erasure fence');
  for (let i = 0; i < 180; i++) {
    const page = await nativeErasurePage(f.pool, id);
    if (page.state === 'consent') break;
  }
  for (const table of ['auth_installation', 'auth_device_policy', 'auth_recovery_kit']) {
    expect((await f.pool.query(`SELECT 1 FROM ${table} WHERE account_id=$1`, [accountId])).rowCount).toBe(0);
  }
  for (const table of ['auth_installation_session', 'auth_vault_review', 'auth_browser_binding']) {
    expect((await f.pool.query(`SELECT 1 FROM ${table} WHERE session_id=$1`, [session])).rowCount).toBe(0);
  }
  expect(
    (await f.pool.query('SELECT 1 FROM auth_device_challenge WHERE previous_session=$1', [session])).rowCount,
  ).toBe(0);
  expect(
    (await f.pool.query('SELECT id FROM "user" WHERE id IN ($1,$2)', [accountId, survivor.accountId])).rows,
  ).toEqual([{ id: survivor.accountId }]);
}, 120_000);
