import { createAuthService } from '@rezics/auth';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { readAccount } from '../../../src/access/account-data.ts';
import { createAccess } from '../../../src/access/index.ts';
import type { AccountActor } from '../../../src/request/access.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { productionActions } from '../../support/production-actions.ts';
import { trustedAccessPorts } from '../../support/trusted-access.ts';
import { realmTokens } from './realm-http.ts';

// Privileged setup creates pending accounts. Only Auth sign-in and native Access produce actors.
export async function realmActors(
  pool: Pool,
  admin: Pool,
  scopes: string[],
  options: { pair?: boolean; events?: boolean } = {},
) {
  const database = await cloneAuthDatabase('community');
  const authPool = new Pool({ connectionString: database.url });
  const close = () => closeDatabaseResources(() => authPool.end(), database.close);
  try {
    const name = options.events ? 'community-events' : 'community';
    const clientId = options.events ? name : 'community-test';
    const issuer = `https://${name}.auth.test`;
    const audience = `https://${name}.api.test`;
    const password = 'community test password with enough entropy';
    const signingKey = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: name,
    };
    const ids = [newId(0x1234)];
    if (options.pair) ids.push(newId(0x2345));
    const approvals = new Set(ids);
    const auth = await createAuthService({
      database: authPool,
      issuer,
      audience,
      secret: 'community-test-secret-with-at-least-32-bytes',
      signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
      trustedAccess: trustedAccessPorts({
        async readAccount(id) {
          const row = await readAccount(admin, routeOf(id)!, id);
          return (
            row && {
              accountId: row.accountId,
              kind: row.kind,
              state: row.state,
              authnEpoch: Number(row.minimumAuthnEpoch),
              automated: false,
            }
          );
        },
        async authorizeProvisioning(reference) {
          if (!approvals.delete(reference)) throw new Error('Unknown fixture provisioning reference');
          return { accountId: reference };
        },
      }),
    });
    await auth.internal.registerClient({ clientId, firstParty: true, scopes });
    const access = createAccess({
      actions: productionActions(),
      auth: {
        issuer,
        audience,
        jwksUrl: `${issuer}/.well-known/jwks.json`,
        fetch: async (url, init) => auth.handler(new Request(url, init)),
      },
    });
    const email = (id: string) => `${id}@${name}.test`;
    for (const id of ids) {
      await admin.query(
        "INSERT INTO access.account (route, account_id, kind, state, transaction_id) VALUES ($1,$2,'actor','pending',$2)",
        [routeOf(id), id],
      );
      await auth.internal.provisionPassword({ authorization: id, email: email(id), password });
      await admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [routeOf(id), id]);
    }
    const issue = realmTokens(() => auth, issuer, clientId, password);
    const people: { actor: AccountActor; token: string }[] = [];
    async function signIn() {
      people.length = 0;
      for (const id of ids) {
        const token = await issue(email(id), scopes);
        const actor = await access.authenticate(token, { pool, deadline: Date.now() + 600_000 });
        if (actor.kind !== 'account' || actor.accountId !== id)
          throw new Error('Auth did not issue the expected actor');
        people.push({ actor, token });
      }
    }
    await signIn();
    return {
      access,
      get actor() {
        return people[0]!.actor;
      },
      get bearer() {
        return people[0]!.token;
      },
      get other() {
        if (!people[1]) throw new Error('This Realm fixture has no second actor');
        return people[1].actor;
      },
      async grant(id: string, target = { route: 0, id: GLOBAL_CONTEXT }, action = 'realm:create') {
        await admin.query(
          "INSERT INTO access.resource_grant (route,resource_id,subject_id,action,valid,transaction_id) VALUES ($1,$2,$3,$4,'(,)'::tstzrange,$3) ON CONFLICT DO NOTHING",
          [target.route, target.id, id, action],
        );
      },
      async restoreAccounts() {
        await admin.query(
          `UPDATE access.account
           SET state='active', authn_fenced=false, fence_receipt_id=NULL, suspension_reason=NULL
           WHERE account_id=ANY($1::uuid[])`,
          [ids],
        );
        await signIn();
      },
      close,
    };
  } catch (error) {
    try {
      await close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Realm actor setup and cleanup failed', { cause: error });
    }
    throw error;
  }
}
