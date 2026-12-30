import { createAuthService, type AuthService } from '@rezics/auth';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { exportJWK, generateKeyPair } from 'jose';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { readAccount } from '../../../src/access/account-data.ts';
import { readAssignment } from '../../../src/access/delegation-commands.ts';
import { createAccess } from '../../../src/access/index.ts';
import { globalPolicyId } from './global-publication-policy.ts';
import { derivedId, newId, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import type { GrowthDatabase } from '../../support/growth.ts';
import { trustedAccessPorts } from '../../support/trusted-access.ts';
import { assertSetupResponse } from './setup-response.ts';

const issuer = 'https://operations.auth.test';
const privateBody = Buffer.from(serializeDocument(fromPlainText('private')));
const fixedBody = Buffer.from(serializeDocument(fromPlainText('fixed')));
const fixedBodySha256 = createHash('sha256').update(fixedBody).digest();
const route = 0x6a31;
const id = (name: string, home = route) => derivedId('00000000-0000-8000-8000-000000000043', name, home);
const threadId = id('thread');
const authorId = id('author', 0x7921);
const postId = id('first');
const upperId = id('upper');
const otherId = id('other', 0x8131);
const context = (key = crypto.randomUUID()) => ({
  deadline: Date.now() + 10_000,
  idempotencyKey: key,
  requestId: newId(route),
});
const input = { threadId, authorId };
export const erasureTargets = {
  route,
  id,
  threadId,
  authorId,
  postId,
  upperId,
  otherId,
  context,
  input,
  fixedBody,
  fixedBodySha256,
};

/** Each suite provisions two distinct route-bound Accounts and its own Auth database. */
export function erasureOperationContext(db: GrowthDatabase, mode: 'direct' | 'delegated') {
  const actions = ['post:delete', 'account:read'];
  if (mode === 'delegated') actions.push('account:delegate');
  const cookies = new Map<string, string>();
  const tokens = new Map<string, string>();
  let authDatabase: Awaited<ReturnType<typeof cloneAuthDatabase>>;
  let authPool: Pool;
  let auth: AuthService;
  let access: ReturnType<typeof createAccess>;
  let policyId: string;
  const password = 'correct horse battery staple';

  async function send(path: 'signin' | 'token', body: unknown, cookie?: string) {
    const request = new Request(`${issuer}/${path}`, {
      method: 'POST',
      headers: { origin: issuer, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
    return assertSetupResponse(await auth.handler(request), request, 200);
  }

  async function token(cookie: string, body: Record<string, string> = {}) {
    const issued = await send('token', body, cookie);
    return ((await issued.json()) as { access_token: string }).access_token;
  }

  async function renew(accountId: string) {
    const grants = [actions, ['account:read']];
    if (mode === 'direct') grants.push(['post:delete']);
    for (const scopes of grants) {
      const response = await send('signin', {
        account_id: accountId,
        password,
        client_id: 'operations-test',
        scope: scopes,
      });
      const cookie = response.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; ');
      if (scopes === actions) cookies.set(accountId, cookie);
      tokens.set(`${accountId}:${scopes.join(' ')}`, await token(cookie));
    }
  }
  async function delegatedActor(requestedBy: string) {
    const bearer = await token(cookies.get(authorId)!, { requested_by: requestedBy });
    return access.authenticate(bearer, { pool: db.pool, deadline: Date.now() + 10000 });
  }
  async function verified(accountId: string, scopes = actions) {
    return access.authenticate(tokens.get(`${accountId}:${scopes.join(' ')}`)!, {
      pool: db.pool,
      deadline: Date.now() + 180_000,
    });
  }
  async function grant(resource: string, action: string, subject = authorId) {
    await db.admin.query(
      `INSERT INTO access.resource_grant
    (route,resource_id,subject_id,action,valid,transaction_id) VALUES ($1,$2,$3,$4,'(,)',$5) ON CONFLICT DO NOTHING`,
      [routeOf(resource), resource, subject, action, id('transaction')],
    );
  }
  async function post(name: string, author = authorId, at = '2020-01-01T00:00:00Z') {
    const post = id(name);
    const revision = id(`${name}-revision`);
    const client = await db.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO content.post
      (route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id,created_at)
      VALUES ($1,$2,$3,$4,$5,'published',1,$6,$7)`,
        [route, threadId, post, author, revision, id('transaction'), at],
      );
      await client.query(
        `INSERT INTO content.revision
      (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
      VALUES ($1,$2,$3,$4,$5,sha256($5),'private','CC0-1.0','{}',$6,'available',$7)`,
        [route, threadId, post, revision, privateBody, policyId, id('transaction')],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return post;
  }
  async function open() {
    authDatabase = await cloneAuthDatabase('erasure_operation');
    authPool = new Pool({ connectionString: authDatabase.url });
    const pair = await generateKeyPair('ES256', { extractable: true });
    const key = { ...(await exportJWK(pair.privateKey)), kid: 'operations-fixture' };
    const approvals = new Set([authorId, otherId]);
    auth = await createAuthService({
      database: authPool,
      issuer,
      audience: 'https://api.example.test',
      secret: 'operations-fixture-secret-with-at-least-32-bytes',
      signing: { activeKid: key.kid, privateKeys: [key] },
      trustedAccess: trustedAccessPorts({
        readAssignment: (reference, actorId) => readAssignment(db.pool, reference, actorId),
        async readAccount(accountId) {
          const account = await readAccount(db.pool, routeOf(accountId)!, accountId);
          return (
            account && {
              accountId: account.accountId,
              kind: account.kind,
              state: account.state,
              authnEpoch: Number(account.minimumAuthnEpoch),
              automated: account.operatorAccountId !== null,
              fenced: account.fenced,
            }
          );
        },
        async authorizeProvisioning(reference) {
          if (!approvals.delete(reference)) throw new Error('No fixture provisioning approval');
          return { accountId: reference };
        },
      }),
    });
    await auth.internal.registerClient({ clientId: 'operations-test', firstParty: true, scopes: actions });
    access = createAccess({
      actions: new Map(actions.map((action) => [action, { anonymous: false }])),
      auth: { ...auth.verifier, fetch: async (url, init) => auth.handler(new Request(url, init)) },
    });
    for (const accountId of [authorId, otherId]) {
      await db.admin.query(
        `INSERT INTO access.account (route,account_id,kind,state,transaction_id)
      VALUES ($1,$2,'actor','pending',$3)`,
        [routeOf(accountId), accountId, id('transaction')],
      );
      await auth.internal.provisionPassword({ authorization: accountId, email: `${accountId}@example.test`, password });
      await db.admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [
        routeOf(accountId),
        accountId,
      ]);
      await grant(accountId, 'account:read', accountId);
      await renew(accountId);
    }
    policyId = await globalPolicyId(db.pool);
    await db.admin.query(
      `INSERT INTO content.thread
       (route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,publication_place_id,first_post_id,published_at)
     VALUES ($1,$2,$3,$4,'thread','published',1,$5,$6,$7,'2020-01-01T00:00:00Z')`,
      [route, threadId, authorId, policyId, id('transaction'), GLOBAL_CONTEXT, postId],
    );
    await post('first');
    await post('upper', authorId, '2021-01-01T00:00:00Z');
    await grant(postId, 'post:delete');
  }
  return {
    open,
    renew,
    verified,
    grant,
    post,
    delegatedActor,
    get access() {
      return access;
    },
    get authPool() {
      return authPool;
    },
    get policyId() {
      return policyId;
    },
    close: () =>
      closeDatabaseResources(
        () => authPool?.end(),
        () => authDatabase?.close(),
        () => db.close(),
      ),
  };
}
