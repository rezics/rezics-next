import { expect, test } from 'bun:test';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { digest } from '../src/installation.ts';
import { authenticator } from './support/passkey-authenticator.ts';
import { cookies } from './support/passkey-fixture.ts';
import { nativeErasureFixtures, scopes } from './support/erasure-native.ts';

const acquire = nativeErasureFixtures();
const issuer = 'https://auth.rezics.com';
const key = () => randomBytes(32).toString('base64url');
const mail = 'bootstrap@example.test';
type Options = {
  account_id: string;
  registration: { challenge: string; user: { id: string } };
  exercise: { challenge: string };
  approval: string;
};
function prepare(options: Options) {
  const actor = options.account_id;
  const passkey = authenticator();
  const approval = authenticator();
  function signingKey() {
    const signing = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const publicKey = signing.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
    const proof = (purpose: string, challenge: string) => ({
      publicKey,
      signature: sign('sha256', Buffer.from(JSON.stringify(['rezics-account-v1', actor, purpose, challenge])), {
        key: signing.privateKey,
        dsaEncoding: 'ieee-p1363',
      }).toString('base64url'),
    });
    return { publicKey, proof };
  }
  const { publicKey, proof } = signingKey();
  const binding = signingKey().proof('enroll-approval', digest([options.approval, publicKey]));
  const approve = (action: string) => digest([action, actor, options.approval, publicKey, binding.publicKey]);
  return {
    proof,
    passkey,
    body: {
      registration: passkey.registration(options.registration),
      exercise: passkey.assertion(options.exercise),
      enrollment: {
        binding,
        proof: proof('enroll', options.approval),
        response: approval.registration({ challenge: approve('approve'), user: { id: key() } }),
        assertion: approval.assertion({ challenge: approve('exercise') }),
      },
      new_key: key(),
    },
  };
}

test('verified signup and total-device-loss recovery require exercised credentials and retire the original session', async () => {
  const f = await acquire({
    issuer,
    turnstile: {
      secret: 'fixture',
      fetch: (async () =>
        Response.json({ success: true, action: 'signup', hostname: new URL(issuer).hostname })) as typeof fetch,
    },
  });
  async function begin(handle: string) {
    const response = await f.call('/signup/passkey/start', {
      handle,
      key: randomUUID(),
      email: mail,
      turnstile_token: 'fixture',
    });
    expect(response.status).toBe(200);
    const { registration_id } = await response.json();
    return { registration_id, email: mail, code: f.deliveries.at(-1)!.token };
  }
  const cancelled = await begin('cancel-check');
  expect((await f.call('/signup/passkey/cancel', { registration_id: cancelled.registration_id })).status).toBe(200);
  expect((await f.call('/signup/passkey/options', cancelled)).status).toBe(400);
  const signup = await begin('new-reader');
  expect((await f.call('/signup/passkey/options', { ...signup, code: cancelled.code })).status).toBe(400);
  const options: Options = await (await f.call('/signup/passkey/options', signup)).json();
  const first = prepare(options);
  const account_id = options.account_id;
  const finish = { ...signup, ...first.body };
  expect(
    (await f.call('/signup/passkey/finish', { ...finish, exercise: first.passkey.assertion(options.exercise, false) }))
      .status,
  ).toBe(400);
  expect((await f.pool.query('SELECT id FROM "user" WHERE id=$1', [account_id])).rowCount).toBe(0);
  for (let i = 0; i < 2; i++) {
    const created = await f.call('/signup/passkey/finish', finish);
    expect(await created.json()).toEqual({ accountId: account_id });
    expect(cookies(created)).toBe('');
  }
  expect(
    (
      await f.pool.query(
        `SELECT u."emailVerified",a.password,d.level FROM "user" u
    JOIN account a ON a."userId"=u.id JOIN auth_device_policy d ON u.id=d.account_id WHERE u.id=$1`,
        [account_id],
      )
    ).rows,
  ).toEqual([{ emailVerified: true, password: null, level: 'enhanced' }]);

  const signIn = async (device: typeof first) => {
    const prompt = await f.call('/signin/passkey/options', {});
    const held = await f.call(
      '/signin/passkey',
      {
        response: device.passkey.assertion(await prompt.json()),
        client_id: 'erasure-web',
        scope: scopes,
      },
      cookies(prompt),
    );
    expect(held.status).toBe(202);
    const { challenge } = await held.json();
    expect((await f.pool.query('SELECT id FROM session WHERE "userId"=$1', [account_id])).rowCount).toBe(0);
    const session = await f.call('/signin/installation', {
      op: 'prove',
      challenge,
      proof: device.proof('login', challenge),
    });
    expect(session.status).toBe(200);
    return cookies(session);
  };
  const original = await signIn(first);
  const identity = { email: mail, key: finish.new_key };
  const open = async () => {
    const start = await f.call('/recovery/passkey/start', identity);
    const { attempt_id } = await start.json();
    const proof = f.deliveries.at(-1)!.token;
    return { attempt_id, body: { ...identity, attempt_id, proof } };
  };
  expect((await f.call('/recovery/passkey/start', { ...identity, key: key() })).status).toBe(400);
  const request = await open();
  expect((await f.call('/recovery/passkey/prove', { ...request.body, proof: 'wrong' })).status).toBe(400);
  expect(await (await f.call('/recovery/passkey/status', { account_id }, original)).json()).toEqual({ hold: null });
  const wait = await (await f.call('/recovery/passkey/prove', request.body)).json();
  expect(wait.stage).toBe('waiting');
  expect(Date.parse(wait.ready_at) - Date.now()).toBeGreaterThan(72 * 3600_000 - 30_000);
  expect(
    (await f.call('/recovery/passkey/cancel', { account_id, attempt_id: request.attempt_id }, original)).status,
  ).toBe(200);
  expect((await f.call('/recovery/passkey/prove', request.body)).status).toBe(400);
  const second = await open();
  expect((await f.call('/recovery/passkey/prove', second.body)).status).toBe(200);
  expect(await (await f.call('/recovery/passkey/start', identity)).json()).toMatchObject({ stage: 'waiting' });
  // Advance only this fixture's waiting period. Codes, proofs and Access receipts still use wall time.
  await f.pool.query(
    "UPDATE auth_recovery_hold SET ready_at=statement_timestamp()-interval '1 second' WHERE account_id=$1",
    [account_id],
  );
  const mature = await open();
  const replace = await (await f.call('/recovery/passkey/prove', mature.body)).json();
  expect(replace.stage).toBe('replace');
  expect(replace.options.account_id).toBe(account_id);
  const next = prepare(replace.options);
  const replacement = { ...identity, attempt_id: mature.attempt_id, ticket: replace.ticket, ...next.body };
  expect(await (await f.call('/recovery/passkey/finish', replacement)).json()).toEqual({ recovered: true });
  expect((await f.call('/recovery/passkey/status', { account_id }, original)).status).not.toBe(200);
  expect((await f.call('/recovery/passkey/start', identity)).status).toBe(400);
  expect((await f.pool.query('SELECT "credentialID" FROM passkey WHERE "userId"=$1', [account_id])).rows).toEqual([
    { credentialID: next.passkey.id },
  ]);
  expect(await signIn(next)).not.toBe('');
}, 120_000);
