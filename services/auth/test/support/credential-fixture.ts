import { trustedAccessPorts } from './trusted-access.ts';
import { expect } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { credentialEffectResponseLimits } from '@rezics/auth-contract';
import { Pool } from 'pg';
import { exportJWK, generateKeyPair } from 'jose';
import { testDatabase } from '../../scripts/database.ts';
import {
  createAuthService,
  type AuthService,
  type CredentialEffectAuthorization,
  type CredentialEffectBinding,
  type SessionProof,
  type TrustedAccessPorts,
} from '../../src/index.ts';

// Auth behaviour only: native authorization/floor policy is a trusted-port double.
// No kernel, cross-service authorization or floor provenance outcome is claimed.
export async function credentialFixture(suppliedPool?: Pool) {
  const database = suppliedPool ? undefined : testDatabase();
  const pool = suppliedPool ?? new Pool({ connectionString: database!.url });
  const issuer = 'https://credential.auth.test';
  const password = 'original password sufficiently long';
  const signing = {
    ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
    kid: 'signer',
  };
  const keyPair = await generateKeyPair('ES256', { extractable: true });
  const publicJwk = { ...(await exportJWK(keyPair.publicKey)), kid: 'new-key' };
  await pool.query(`CREATE TABLE test_authority(id text PRIMARY KEY,epoch integer NOT NULL,automated boolean NOT NULL,state text NOT NULL);
    INSERT INTO test_authority VALUES ('human',1,false,'pending'),('robot',1,true,'pending')`);
  const readAccount = async (id: string) => {
    const row = (await pool.query('SELECT * FROM test_authority WHERE id=$1', [id])).rows[0];
    return (
      row && {
        accountId: id,
        kind: 'actor' as const,
        state: row.state,
        authnEpoch: row.epoch,
        automated: row.automated,
        fenced: false,
      }
    );
  };
  const openings = new Map<string, { stage: CredentialEffectBinding; spent: boolean; expiresAt: string }>();
  let allowed = true;
  let afterConsume = async () => {};
  let revalidateProof = false;
  let service: AuthService;
  const options = {
    database: pool,
    issuer,
    audience: 'https://credential.api.test',
    secret: 'credential-effect-test-persistent-secret-32-bytes',
    signing: { activeKid: signing.kid, privateKeys: [signing] },
    trustedAccess: trustedAccessPorts({
      readAccount,
      readFencedAccount: readAccount,
      authorizeProvisioning: async (accountId: string) => ({ accountId }),
      async approveCredentialEffect(input: { stage: CredentialEffectBinding; human: SessionProof }) {
        if (!allowed) throw new Error('Fixture authority revoked');
        expect(await service.internal.accessTokenForProof(input.human)).toBeString();
        const nonce = randomBytes(32).toString('base64url');
        const reference = `${'A'.repeat(credentialEffectResponseLimits.passwordApprovalReferenceUnits - 44)}.${nonce}`;
        const expiresAt = new Date(Date.now() + 60000).toISOString();
        openings.set(reference, { stage: input.stage, spent: false, expiresAt });
        return { reference, expiresAt };
      },
      async consumeAuthorization(input: {
        authorization: string;
        human: SessionProof;
        effectReference?: string | undefined;
      }) {
        const row = openings.get(input.authorization);
        if (!row || row.spent || !allowed || row.stage.effectReference !== input.effectReference)
          throw new Error('Fixture consume denied');
        row.spent = true;
        const subject = await readAccount(row.stage.subjectAccountId);
        const result: CredentialEffectAuthorization = {
          ...row.stage,
          receiptId: input.authorization,
          operatorAccountId: subject.automated ? 'human' : null,
          humanEpoch: input.human.authn_epoch,
          subjectEpoch: subject.authnEpoch,
          expiresAt: row.expiresAt,
        };
        await afterConsume();
        return result;
      },
      async revalidateCredentialEffect(
        input: Parameters<NonNullable<TrustedAccessPorts['revalidateCredentialEffect']>>[0] & {
          committedOpeningReceiptId?: string;
        },
      ) {
        if (!allowed) throw new Error('Fixture authority revoked');
        if (revalidateProof) await service.internal.accessTokenForProof(input.human);
        if (input.replay) {
          expect(input.committedOpeningReceiptId).toBeString();
          if (!openings.get(input.authorization)?.spent || input.committedOpeningReceiptId !== input.authorization)
            throw Object.assign(new Error('Fixture replay opening denied'), { status: 403 });
        }
      },
      async advanceCredentialFloor(input: {
        stage: CredentialEffectBinding;
        consumedOpening: CredentialEffectAuthorization;
        expectedPreviousFloor: number;
      }) {
        if (!allowed) throw new Error('Fixture authority revoked');
        const row = (
          await pool.query('UPDATE test_authority SET epoch=epoch+1 WHERE id=$1 AND epoch=$2 RETURNING epoch', [
            input.stage.subjectAccountId,
            input.expectedPreviousFloor,
          ])
        ).rows[0];
        if (!row) throw new Error('Fixture floor CAS denied');
        return {
          ...input.stage,
          receiptId: randomUUID(),
          accountId: input.stage.subjectAccountId,
          minimumAuthnEpoch: row.epoch,
          previousFloor: input.expectedPreviousFloor,
          openingReceiptId: input.consumedOpening.receiptId,
          fenced: false,
        };
      },
    }),
  };
  service = await createAuthService(options);
  await service.internal.registerClient({ clientId: 'web', firstParty: true, scopes: ['account:manage'] });
  await service.internal.provisionPassword({ authorization: 'human', email: 'human@credential.test', password });
  await service.internal.provisionCredentialless({ authorization: 'robot' });
  await pool.query("UPDATE test_authority SET state='active'");
  const login = async () => {
    const response = await service.handler(
      new Request(`${issuer}/signin`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'human@credential.test', password, client_id: 'web', scope: ['account:manage'] }),
      }),
    );
    expect(response.status).toBe(200);
    return new Headers({
      cookie: response.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; '),
    });
  };
  let headers = await login();
  return {
    pool,
    publicJwk,
    keyPair,
    issuer,
    options,
    get service() {
      return service;
    },
    get headers() {
      return headers;
    },
    async restart() {
      service = await createAuthService(options);
    },
    async login() {
      headers = await login();
    },
    revoke() {
      allowed = false;
    },
    afterConsume(callback: () => Promise<void>) {
      afterConsume = callback;
    },
    revalidateWithNativeProof() {
      revalidateProof = true;
    },
    async stage(
      credential: Parameters<AuthService['internal']['stageCredentialEffect']>[0]['credential'],
      subjectAccountId = 'robot',
      key: string = randomUUID(),
    ) {
      return service.internal.stageCredentialEffect({ key, subjectAccountId, credential, headers });
    },
    async apply(op: { effectRef: string; key: string; subjectId: string }, authorization?: string) {
      const input = { ...op, subjectAccountId: op.subjectId, headers };
      const approval = authorization ?? (await service.internal.approveCredentialEffect(input)).reference;
      return service.internal.applyCredentialEffect({ ...input, authorization: approval });
    },
    async close() {
      if (!suppliedPool) await pool.end();
      database?.close();
    },
  };
}
