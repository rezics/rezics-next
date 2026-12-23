import { test, expect } from 'bun:test';
import { generateKeyPairSync, sign, randomBytes } from 'node:crypto';
import { digest, installApprover, verifyApprover } from '../src/installation.ts';
import { authenticator } from './support/passkey-authenticator.ts';
import { beforeNativeKernelTests } from './support/native-kernel.ts';
import { passkeyFixture, cookies, issuer } from './support/passkey-fixture.ts';

beforeNativeKernelTests();

function installation(accountId: string) {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
  return (purpose: string, challenge: string) => ({
    publicKey,
    signature: sign('sha256', Buffer.from(JSON.stringify(['rezics-account-v1', accountId, purpose, challenge])), {
      key: pair.privateKey,
      dsaEncoding: 'ieee-p1363',
    }).toString('base64url'),
  });
}

test('a new browser needs the reviewed key, exact approval and a final installation signature before issuance', async () => {
  const f = await passkeyFixture();
  try {
    const id = await f.person();
    const { device } = await f.register(await f.login(id));
    const trusted = installation(id),
      browser = installation(id),
      approver = authenticator();
    const secret = randomBytes(32).toString('base64url');
    const proof = trusted('enroll', secret);
    const localApproval = installation(id);
    const binding = localApproval('enroll-approval', digest([secret, proof.publicKey]));
    const enrollment = await verifyApprover(issuer, id, secret, {
      proof,
      binding,
      response: approver.registration({
        challenge: digest(['approve', id, secret, proof.publicKey, binding.publicKey]),
        user: { id: digest(id) },
      }),
      assertion: approver.assertion({
        challenge: digest(['exercise', id, secret, proof.publicKey, binding.publicKey]),
      }),
    });
    const connection = await f.pool.connect();
    try {
      await connection.query('BEGIN');
      await connection.query('SELECT auth_revoke_sessions($1)', [id]);
      await installApprover(connection, id, enrollment, 'upgrade');
      await connection.query('COMMIT');
    } finally {
      connection.release();
    }
    const post = (body: unknown) => f.request('/signin/installation', body);
    async function attempt() {
      const options = await f.request('/signin/passkey/options', {});
      const primary = await f.request(
        '/signin/passkey',
        { response: device.assertion(await options.json()), client_id: 'login', scope: [] },
        cookies(options),
      );
      expect(primary.status).toBe(202);
      expect(cookies(primary)).toBe('');
      const { challenge } = await primary.json();
      const response = await post({ op: 'prove', challenge, proof: browser('login', challenge) });
      expect(await response.json()).toMatchObject({ choose: true });
      const request = await post({ op: 'request', challenge, scope: 'temporary' });
      const { review } = await request.json();
      const reviewProof = trusted('review', review);
      const details = await (await post({ op: 'review', review, proof: reviewProof })).json();
      expect(details).toMatchObject({ scope: 'temporary', account_id: id });
      const decide = (decision: 'deny' | 'approve', assertion: unknown, signer = localApproval) =>
        post({
          op: 'decide',
          decision,
          review,
          proof: reviewProof,
          assertion,
          authorization: signer('approval', (decision === 'deny' ? details.deny : details.options).challenge),
        });
      const finish = (key = browser) =>
        post({ op: 'finish', challenge, proof: key('finish', digest([challenge, 'temporary'])) });
      return { details, decide, finish };
    }
    const denied = await attempt();
    expect((await denied.decide('deny', approver.assertion(denied.details.deny))).status).toBe(200);
    expect((await denied.finish()).status).toBe(403);
    const approved = await attempt();
    expect(await (await approved.finish()).json()).toEqual({ waiting: true });
    expect((await f.pool.query('SELECT id FROM session WHERE "userId"=$1', [id])).rows).toHaveLength(0);
    // A copied WebAuthn credential and the ordinary installation key alone cannot authorize a new device.
    expect((await approved.decide('approve', approver.assertion(approved.details.options), trusted)).status).toBe(403);
    expect((await approved.decide('approve', approver.assertion(approved.details.options))).status).toBe(200);
    expect((await approved.finish(trusted)).status).toBe(403);
    const result = await approved.finish();
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ account_id: id, amr: ['pop'] });
    expect((await approved.finish()).status).toBe(403);
    const rows = await f.pool.query(
      `SELECT s.temporary,session."expiresAt"<=clock_timestamp()+interval '10 minutes' AS short
      FROM auth_installation_session s JOIN session ON session.id=s.session_id WHERE session."userId"=$1`,
      [id],
    );
    expect(rows.rows).toEqual([{ temporary: true, short: true }]);
    expect((await f.pool.query('SELECT id FROM auth_installation WHERE account_id=$1', [id])).rows).toEqual([
      { id: enrollment.id },
    ]);
  } finally {
    await f.close();
  }
}, 60000);
