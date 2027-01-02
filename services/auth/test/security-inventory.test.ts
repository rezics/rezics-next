import {
  AUTH_READING_PREVIEW_CLIENT_ID,
  AUTH_READING_PREVIEW_SCOPES,
  type ConnectReadingPreview,
} from '@rezics/auth-contract';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify } from 'jose';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { createAuthService, type AccessAccount, type AuthService } from '../src/index.ts';
import { trustedAccessPorts } from './support/trusted-access.ts';

const issuer = 'https://inventory.auth.test';
const prefix = randomUUID();
const web = `${prefix}-web`;
const person = randomUUID();
const other = randomUUID();
const password = 'inventory fixture correct horse battery staple';
let reviewedBook: ConnectReadingPreview | null = null;
let bookReads = 0;
const profiles = new Map<string, { name: string; preferred_username: string | null }>();
const accounts = new Map<string, AccessAccount>();
let fixture: ReturnType<typeof testDatabase> | undefined;
let database: Pool;
let service: AuthService;
let cookie: string;
let otherCookie: string;
let unavailable = false;
let clockOffset = 0;
const owned = Array.from({ length: 23 }, (_, i) => `${prefix}-owned-${String(i).padStart(2, '0')}`);
const foreign = `${prefix}-foreign`;

function headers(session = cookie) {
  return new Headers({ origin: issuer, cookie: session, 'content-type': 'application/json' });
}
function request(path: string, session = cookie, additions: Record<string, string> = {}) {
  const h = headers(session);
  for (const [key, value] of Object.entries(additions)) h.set(key, value);
  return service.handler(new Request(`${issuer}${path}`, { headers: h }));
}
const post = (path: string, body: object, session = cookie) =>
  service.handler(
    new Request(issuer + path, { method: 'POST', headers: headers(session), body: JSON.stringify(body) }),
  );
async function signin(accountId: string, client_id = web, scope = ['read']) {
  const response = await service.handler(
    new Request(`${issuer}/signin`, {
      method: 'POST',
      headers: headers(''),
      body: JSON.stringify({ account_id: accountId, password, client_id, scope }),
    }),
  );
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}
beforeAll(async () => {
  fixture = testDatabase();
  database = new Pool({ connectionString: fixture.url, max: 1 });
  const key = { ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)), kid: prefix };
  service = await createAuthService({
    database,
    issuer,
    audience: 'https://inventory.api.test',
    secret: 'inventory-fixture-persistent-secret-at-least-32-bytes',
    clock: () => new Date(Date.now() + clockOffset),
    signing: { activeKid: prefix, privateKeys: [key] },
    trustedAccess: trustedAccessPorts({
      async readAccount(id) {
        if (unavailable) throw new Error('Current account authority unavailable');
        return accounts.get(id) ?? null;
      },
      async readConnectReadingPreview({ human, subjectId }) {
        // Exercise the actual live-proof boundary with only one Auth pool slot.
        await service.internal.accessTokenForProof(human);
        bookReads++;
        return human.account_id === person && reviewedBook?.subject_id === subjectId ? reviewedBook : null;
      },
      async readConnectProfile(id) {
        return profiles.get(id) ?? null;
      },
      async readFencedAccount(id) {
        return this.readAccount(id);
      },
      async authorizeProvisioning(accountId) {
        return { accountId };
      },
    }),
  });
  await service.internal.registerClient({ clientId: web, firstParty: true, scopes: ['read'], displayName: 'Login' });
  for (const id of [person, other]) {
    const account: AccessAccount = { accountId: id, kind: 'actor', state: 'pending', authnEpoch: 1, automated: false };
    accounts.set(id, account);
    await service.internal.provisionPassword({ authorization: id, email: `${id}@example.test`, password });
    account.state = 'active';
  }
  cookie = await signin(person);
  otherCookie = await signin(other);
  for (const clientId of [...owned, foreign]) {
    await service.internal.registerClient({
      clientId,
      firstParty: false,
      scopes: ['read', 'write'],
      displayName: 'Application',
    });
    await database.query(
      `UPDATE auth_client SET "userId"=$2,"clientSecret"='never disclose',contacts='["private@example.test"]',
         metadata='{"private":"never disclose"}',"referenceId"='not ownership',disabled=$3 WHERE client_id=$1`,
      [clientId, clientId === foreign ? other : person, clientId === owned[1]],
    );
  }
  // Deployment and organization pointers must never synthesize ownership.
  await database.query('UPDATE auth_client SET "referenceId"=$2 WHERE client_id=$1', [web, person]);
  await database.query(
    `INSERT INTO auth_consent (account_id,client_id,scopes) VALUES
       ($1,$3,ARRAY['read','write','old']),($2,$4,ARRAY['write'])`,
    [person, other, owned[0], foreign],
  );
}, 60000);
afterAll(async () => {
  await database?.end();
  fixture?.close();
});

test('the live authenticated account can page its actual owned OAuth clients and granted consents for security and deletion preflight without secrets foreign ownership pending-scope escalation or invented zero', async () => {
  const first = await request('/clients');
  expect(first.status).toBe(200);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const page = await first.json();
  expect(Object.keys(page).sort()).toEqual(['clients', 'next']);
  expect(page.clients).toHaveLength(20);
  expect(page.clients.map((row: { client_id: string }) => row.client_id)).toEqual(owned.slice(0, 20));
  expect(page.clients[0]).toEqual({
    client_id: owned[0],
    display_name: 'Application',
    disabled: false,
    scopes: ['read', 'write'],
  });
  expect(page.clients[1].disabled).toBe(true);
  expect(typeof page.next).toBe('string');
  expect(page.next).not.toContain(owned[19]);
  const last = await (await request(`/clients?cursor=${encodeURIComponent(page.next)}`)).json();
  expect(last.clients.map((row: { client_id: string }) => row.client_id)).toEqual(owned.slice(20));
  expect(last.next).toBeNull();
  expect((await (await request('/clients?limit=100')).json()).clients).toHaveLength(23);
  expect(await service.security.listClients({ headers: headers(otherCookie) })).toEqual({
    clients: [{ client_id: foreign, display_name: 'Application', disabled: false, scopes: ['read', 'write'] }],
    next: null,
  });
  const consents = await service.security.listConsents({ headers: headers(), limit: 1 });
  expect(consents.consents).toEqual([
    {
      client_id: owned[0]!,
      display_name: 'Application',
      granted: ['read', 'write'],
      status: 'current',
      reducible: true,
      pending_reduction: false,
    },
  ]);
  expect(consents.next).not.toBeNull();
  const standing = await (await request(`/consents?limit=1&cursor=${encodeURIComponent(consents.next!)}`)).json();
  expect(standing).toEqual({
    consents: [
      {
        client_id: web,
        display_name: 'Login',
        granted: ['read'],
        status: 'current',
        reducible: false,
        pending_reduction: false,
      },
    ],
    next: null,
  });
  expect(JSON.stringify([page, last, consents, standing])).not.toMatch(
    /never disclose|private@example|clientSecret|referenceId|contacts|metadata|token|cookie/,
  );
});

test('cursor account session view limit integrity and exact route/query isolation fail closed', async () => {
  const page = await (await request('/clients?limit=1')).json();
  const token: string = page.next;
  for (const [path, session] of [
    [`/clients?limit=1&cursor=${token}`, otherCookie],
    [`/consents?limit=1&cursor=${token}`, cookie],
    [`/clients?limit=2&cursor=${token}`, cookie],
    [`/clients?limit=1&cursor=${token.slice(0, 20)}${token[20] === 'A' ? 'B' : 'A'}${token.slice(21)}`, cookie],
    ['/clients?cursor=guessed-client-id', cookie],
    ['/clients?limit=0', cookie],
    ['/clients?limit=101', cookie],
    ['/clients?limit=1&limit=1', cookie],
    ['/clients?limit=', cookie],
    ['/consents?cursor=', cookie],
    ['/clients?owner=someone', cookie],
    [`/clients?accountId=${person}`, cookie],
    [`/consents?client_id=${foreign}`, cookie],
    ['/sessions?limit=1', cookie],
    ['/passkeys?cursor=x', cookie],
    [`/consent/${owned[0]}?limit=1`, cookie],
  ]) {
    const response = await request(path!, session);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'authentication_denied' });
  }
  const replacement = await signin(person);
  for (const [path, body] of [
    ['/security-activity', {}],
    ['/connect/sharing', { action: 'list' }],
  ] as const) {
    const { viewer } = await (await post(path, body)).json();
    expect((await post(path, { ...body, viewer }, replacement)).status).toBe(409);
  }
  expect((await request(`/clients?limit=1&cursor=${token}`, replacement)).status).toBe(400);
  clockOffset = 901_000;
  try {
    expect((await request(`/clients?limit=1&cursor=${token}`)).status).toBe(400);
  } finally {
    clockOffset = 0;
  }
  expect(
    (await service.handler(new Request(`https://foreign.auth.test/clients?limit=1`, { headers: headers() }))).status,
  ).toBe(400);
  expect((await request('/clients/', cookie)).status).toBe(404);
  await expect(service.security.listClients({ headers: headers(), accountId: other } as never)).rejects.toMatchObject({
    status: 400,
  });
  await expect(service.security.listConsents({ headers: headers(), limit: 101 })).rejects.toMatchObject({
    status: 400,
  });
});

test('pending reduction intersects stored current client scopes and distinguishes unavailable native records', async () => {
  const id = owned[0]!;
  const read = async () =>
    (await service.security.listConsents({ headers: headers() })).consents.find((row) => row.client_id === id)!;
  await database.query(
    `UPDATE auth_consent SET pending_scopes=ARRAY['read','new'],pending_reference='pending' WHERE account_id=$1 AND client_id=$2`,
    [person, id],
  );
  expect(await read()).toMatchObject({ granted: ['read'], status: 'current', pending_reduction: true });
  await database.query(`UPDATE auth_consent SET pending_scopes=ARRAY[]::text[] WHERE account_id=$1 AND client_id=$2`, [
    person,
    id,
  ]);
  expect(await read()).toMatchObject({ granted: [], status: 'inactive', pending_reduction: true });
  await database.query(
    `UPDATE auth_consent SET pending_scopes=NULL,pending_reference=NULL WHERE account_id=$1 AND client_id=$2`,
    [person, id],
  );
  await database.query('UPDATE auth_client SET disabled=true WHERE client_id=$1', [id]);
  expect(await read()).toMatchObject({ granted: [], status: 'unavailable', reducible: false });
  await database.query('UPDATE auth_client SET disabled=false WHERE client_id=$1', [id]);
  await database.query('UPDATE auth_client_coverage SET ready=false WHERE client_id=$1', [id]);
  expect(await read()).toMatchObject({ granted: [], status: 'unavailable' });
  await database.query('UPDATE auth_client_coverage SET ready=true WHERE client_id=$1', [id]);
  await database.query(
    'INSERT INTO auth_client_reduction (client_id,operation_id,scopes,first_party) VALUES ($1,$2,ARRAY[]::text[],false)',
    [id, randomUUID()],
  );
  expect(await read()).toMatchObject({ granted: [], status: 'unavailable', pending_reduction: true });
  await database.query('DELETE FROM auth_client_reduction WHERE client_id=$1', [id]);
  await database.query('UPDATE auth_client SET erasure_fenced=true WHERE client_id=$1', [id]);
  expect(await read()).toEqual({
    client_id: id,
    display_name: null,
    granted: [],
    status: 'unavailable',
    reducible: false,
    pending_reduction: false,
  });
  await database.query('UPDATE auth_client SET erasure_fenced=false WHERE client_id=$1', [id]);
});

test('native session account epoch consent fence and origin denial or unavailable never invent an empty inventory', async () => {
  for (const path of ['/clients', '/consents']) {
    expect((await request(path, '')).status).toBe(401);
    expect((await request(path, cookie, { origin: 'https://other.test' })).status).toBe(403);
    expect((await request(path, cookie, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    const account = accounts.get(person)!;
    for (const change of [{ automated: true }, { fenced: true }, { state: 'deleted' }, { authnEpoch: 2 }]) {
      const before = { ...account };
      Object.assign(account, change);
      try {
        expect((await request(path)).status).toBe(401);
      } finally {
        Object.assign(account, before);
        delete account.fenced;
      }
    }
    unavailable = true;
    try {
      const response = await request(path);
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(await response.json()).toEqual({ error: 'authentication_denied' });
    } finally {
      unavailable = false;
    }
  }
  await database.query('UPDATE auth_client SET disabled=true WHERE client_id=$1', [web]);
  try {
    expect((await request('/clients')).status).toBe(401);
  } finally {
    await database.query('UPDATE auth_client SET disabled=false WHERE client_id=$1', [web]);
  }
  await database.query(
    `UPDATE auth_consent SET pending_scopes=ARRAY[]::text[],pending_reference='pending' WHERE account_id=$1 AND client_id=$2`,
    [person, web],
  );
  try {
    expect((await request('/consents')).status).toBe(401);
  } finally {
    await database.query(
      'UPDATE auth_consent SET pending_scopes=NULL,pending_reference=NULL WHERE account_id=$1 AND client_id=$2',
      [person, web],
    );
  }
});

test('a reviewed app signs in with a pairwise subject and disconnects without retiring other sessions', async () => {
  const redirect_uri = 'https://reader.example.test/callback';
  const registration = { account_id: person, action: 'create', platform: 'web', name: 'Lumi Reader', redirect_uri };
  expect((await post('/developer/apps', registration, otherCookie)).status).toBe(409);
  const created = await post('/developer/apps', registration);
  expect(created.status).toBe(200);
  const app = (await created.json()).apps[0];
  expect(app.status).toBe('testing');
  expect(app.claims).toEqual([]);
  const { client_id } = app;
  const code_verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  const nonce = randomBytes(24).toString('base64url');
  const query = new URLSearchParams({
    client_id,
    response_type: 'code',
    scope: 'openid',
    redirect_uri,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
    state,
    nonce,
  }).toString();
  expect((await post('/connect/review', { query }, otherCookie)).status).toBe(403);
  expect((await post('/connect/review', { query: query + '&scope=openid' })).status).toBe(400);
  expect((await post('/connect/review', { query: query.replace('scope=openid', 'scope=openid+email') })).status).toBe(
    400,
  );
  const publication = {
    homepage: 'https://reader.example.test/',
    privacy: 'https://reader.example.test/privacy',
    support: 'https://reader.example.test/help',
    listed: true,
  };
  const submit = { action: 'submit', account_id: person, client_id, publication };
  const directory = async () => (await request('/connect/apps', '')).json();
  expect(
    (
      await post('/developer/apps', {
        ...submit,
        publication: { ...publication, support: 'https://another.example.test/help' },
      })
    ).status,
  ).toBe(400);
  expect((await post('/developer/apps', submit)).status).toBe(200);
  expect(await directory()).toEqual({ apps: [], next: null });
  const pending = (await service.internal.developerReviewQueue()).apps[0]!;
  expect(pending).toMatchObject({ ...app, owner: person, status: 'submitted', publication });
  await service.internal.reviewDeveloperApp({ ...pending, decision: 'reject', reason: 'identity' });
  const changes = await (await post('/developer/apps', { action: 'list' })).json();
  expect(changes.apps[0]).toMatchObject({ status: 'testing', feedback: 'identity', publication: { listed: false } });
  expect((await post('/developer/apps', submit)).status).toBe(200);
  await expect(service.internal.reviewDeveloperApp({ ...pending, decision: 'publish' })).rejects.toMatchObject({
    status: 409,
  });
  const current = (await service.internal.developerReviewQueue()).apps[0]!;
  await expect(
    service.internal.reviewDeveloperApp({
      ...current,
      publication: { ...publication, listed: false },
      decision: 'publish',
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    service.internal.reviewDeveloperApp({ ...current, claims: ['email'], decision: 'publish' }),
  ).rejects.toMatchObject({ status: 409 });
  await service.internal.reviewDeveloperApp({ ...current, decision: 'publish' });
  expect((await service.internal.developerReviewQueue()).apps).toEqual([]);
  expect(await directory()).toEqual({
    apps: [
      {
        organization: null,
        app_id: app.app_id,
        name: app.name,
        platform: 'web',
        homepage: publication.homepage,
        privacy: publication.privacy,
        support: publication.support,
      },
    ],
    next: null,
  });
  const publisher = accounts.get(person)!;
  publisher.state = 'suspended';
  try {
    expect(await directory()).toEqual({ apps: [], next: null });
  } finally {
    publisher.state = 'active';
  }
  const oldReview = await (await post('/connect/review', { query }, otherCookie)).json();
  expect(oldReview.organization).toBeNull();
  expect(oldReview.publication).toEqual(publication);
  expect((await post('/developer/apps', { action: 'unlist', client_id, account_id: person })).status).toBe(200);
  expect(await directory()).toEqual({ apps: [], next: null });
  expect(
    (
      await post(
        '/connect/decision',
        {
          query,
          review: oldReview.review,
          until: oldReview.until,
          allow: true,
        },
        otherCookie,
      )
    ).status,
  ).toBe(409);
  const review = await (await post('/connect/review', { query }, otherCookie)).json();
  expect(review.publication).toEqual({ ...publication, listed: false });
  const decision = { query, review: review.review, until: review.until, allow: true };
  expect((await post('/connect/decision', decision)).status).toBe(409);
  const refused = await post('/connect/decision', { ...decision, allow: false }, otherCookie);
  const declined = new URL((await refused.json()).redirect);
  expect(declined.searchParams.get('error')).toBe('access_denied');
  expect(declined.searchParams.has('code')).toBe(false);
  const approved = await post('/connect/decision', decision, otherCookie);
  expect(approved.status).toBe(200);
  const target = new URL((await approved.json()).redirect);
  expect(target.searchParams.get('state')).toBe(state);
  const code = target.searchParams.get('code')!;
  const redeem = (uri: string) =>
    service.handler(
      new Request(issuer + '/connect/token', {
        method: 'POST',
        body: new URLSearchParams({
          code,
          grant_type: 'authorization_code',
          code_verifier,
          client_id,
          redirect_uri: uri,
        }),
      }),
    );
  expect((await redeem(redirect_uri + '/other')).status).toBe(400);
  const tokens = await redeem(redirect_uri);
  expect(tokens.status).toBe(200);
  const { access_token, id_token } = await tokens.json();
  expect((await redeem(redirect_uri)).status).toBe(400);
  const jwks = await (await request('/.well-known/jwks.json')).json();
  const { payload } = await jwtVerify(id_token, createLocalJWKSet(jwks), {
    issuer: issuer + '/connect',
    audience: client_id,
    algorithms: ['ES256'],
  });
  expect(payload.nonce).toBe(nonce);
  expect(payload.sub).toBeTruthy();
  expect(payload.sub).not.toBe(other);
  expect(payload.email).toBeUndefined();
  const info = () => request('/connect/userinfo', '', { authorization: 'Bearer ' + access_token });
  expect(await (await info()).json()).toEqual({ sub: payload.sub });
  expect((await post('/consent', { client_id, scope: [] }, otherCookie)).status).toBe(200);
  expect((await info()).status).toBe(401);
  expect((await request('/session', otherCookie)).status).toBe(200);
  const history = await post('/security-activity', {}, otherCookie);
  expect(history.headers.get('cache-control')).toBe('private, no-store');
  const snapshot = await history.json();
  expect(snapshot).toMatchObject({
    account_id: other,
    unreviewed: true,
    events: [{ kind: 'app_disconnected' }, { kind: 'app_connected' }, { kind: 'sign_in' }],
  });
  expect((await post('/security-activity', { account_id: other })).status).toBe(400);
  expect(snapshot.viewer).toMatch(/^[a-zA-Z0-9_-]{43}$/);
  expect((await post('/security-activity', { viewer: snapshot.viewer })).status).toBe(409);
  const mark = { account_id: other, revision: snapshot.revision };
  const pendingActivity = async () =>
    (await (await post('/account-identity', { activity: true }, otherCookie)).json()).unreviewed;
  expect(await pendingActivity()).toBe(true);
  expect((await post('/security-activity/review', mark)).status).toBe(409);
  expect(await pendingActivity()).toBe(true);
  const reviewed = await post('/security-activity/review', mark, otherCookie);
  expect(await reviewed.json()).toEqual({ ...mark, unreviewed: false });
  expect(await pendingActivity()).toBe(false);
  const retained = await (await post('/security-activity', { viewer: snapshot.viewer }, otherCookie)).json();
  expect(retained).toEqual({ ...snapshot, unreviewed: false });
  const owner = await (await post('/security-activity', {})).json();
  expect(owner.events.some((event: { kind: string }) => event.kind === 'app_connected')).toBe(false);
  expect((await post('/connect/decision', decision, otherCookie)).status).toBe(409);
  // One product can recognize an existing reader on another platform. A second
  // product from the same publisher gets an unrelated subject, even on the same origin.
  async function signInToClient(name: string, path: string, group?: string) {
    const uri = 'https://reader.example.test/' + path;
    const registered = await post('/developer/apps', {
      ...registration,
      name,
      app_id: group,
      platform: 'mobile',
      redirect_uri: uri,
    });
    const client = (await registered.json()).apps.find((row: { redirect_uri: string }) => row.redirect_uri === uri);
    expect(client).toBeTruthy();
    await post('/developer/apps', { ...submit, client_id: client.client_id });
    const inspected = (await service.internal.developerReviewQueue()).apps[0]!;
    expect(inspected.client_id).toBe(client.client_id);
    await service.internal.reviewDeveloperApp({ ...inspected, decision: 'publish' });
    const params = new URLSearchParams(query);
    params.set('client_id', client.client_id);
    params.set('redirect_uri', uri);
    params.set('nonce', randomBytes(24).toString('base64url'));
    params.set('state', randomBytes(24).toString('base64url'));
    const review = await (await post('/connect/review', { query: params.toString() }, otherCookie)).json();
    const approval = await post(
      '/connect/decision',
      {
        query: params.toString(),
        review: review.review,
        until: review.until,
        allow: true,
      },
      otherCookie,
    );
    const returned = new URL((await approval.json()).redirect);
    const exchanged = await service.handler(
      new Request(issuer + '/connect/token', {
        method: 'POST',
        body: new URLSearchParams({
          code: returned.searchParams.get('code')!,
          grant_type: 'authorization_code',
          code_verifier,
          client_id: client.client_id,
          redirect_uri: uri,
        }),
      }),
    );
    const token = (await exchanged.json()).id_token;
    return (
      await jwtVerify(token, createLocalJWKSet(jwks), {
        issuer: issuer + '/connect',
        audience: client.client_id,
        algorithms: ['ES256'],
      })
    ).payload.sub;
  }
  expect(await signInToClient(registration.name, 'mobile', app.app_id)).toBe(payload.sub);
  expect((await post('/security-activity/review', mark, otherCookie)).status).toBe(409);
  expect(await pendingActivity()).toBe(true);
  const different = await signInToClient('Lumi Notes', 'notes');
  expect(different).toBeTruthy();
  expect(different).not.toBe(payload.sub);
  const published = (await directory()).apps;
  expect(published).toHaveLength(2);
  const selected = async (ids: string[]) => request('/connect/apps?' + ids.map((id) => 'app_id=' + id).join('&'), '');
  const reversed = [published[1].app_id, published[0].app_id];
  expect(await (await selected([reversed[0], randomUUID(), reversed[1]])).json()).toEqual({
    apps: [published[1], published[0]],
    next: null,
  });
  expect((await selected([app.app_id, app.app_id])).status).toBe(400);
  expect((await selected(Array.from({ length: 5 }, () => randomUUID()))).status).toBe(400);
  expect((await request('/connect/apps?after=' + reversed[1] + '&app_id=' + reversed[0], '')).status).toBe(400);
  expect((await selected([client_id])).status).toBe(400);
  // A suspended client cannot remain a directory representative or sign in.
  const listing = await (await post('/developer/apps', { action: 'list' })).json();
  const mobile = listing.apps.find(
    (row: { platform: string; app_id: string }) => row.platform === 'mobile' && row.app_id === app.app_id,
  );
  const { reviewCandidate } = await import('../src/developer-apps.ts');
  const inspected = await reviewCandidate(database, mobile.client_id);
  await service.internal.reviewDeveloperApp({ ...inspected, decision: 'suspend', reason: 'policy' });
  expect((await directory()).apps).toHaveLength(1);
  expect(await (await selected([app.app_id])).json()).toEqual({ apps: [], next: null });
  expect((await post('/developer/apps', { ...submit, client_id: mobile.client_id })).status).toBe(409);
  expect((await post('/developer/apps', { action: 'retire', account_id: person, client_id })).status).toBe(200);
  expect((await post('/connect/review', { query }, otherCookie)).status).toBe(403);
});

test('private files page exact viewer grants without exporting continuation, credentials or activity acknowledgement', async () => {
  const account_id = randomUUID();
  const account: AccessAccount = {
    accountId: account_id,
    kind: 'actor',
    state: 'pending',
    authnEpoch: 1,
    automated: false,
  };
  accounts.set(account_id, account);
  await service.internal.provisionPassword({
    authorization: account_id,
    email: `${account_id}@example.test`,
    password,
  });
  account.state = 'active';
  const current = await signin(account_id);
  const send = (body: object, session = current, path = '/account-data') =>
    service.handler(
      new Request(issuer + path, {
        method: 'POST',
        headers: headers(session),
        body: JSON.stringify(body),
      }),
    );
  await database.query(
    `INSERT INTO auth_consent (account_id,client_id,scopes)
     SELECT $1,client_id,ARRAY['read'] FROM auth_client WHERE client_id=ANY($2::text[])`,
    [account_id, owned],
  );
  const start = { category: 'connections', account_id };
  expect((await send(start, otherCookie)).status).toBe(409);
  expect((await send({ ...start, email: true })).status).toBe(400);
  const first = await send(start);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const page = await first.json();
  expect(page.file).toMatchObject({ format: 'rezics-auth', version: 1, ...start, has_more: true });
  expect(page.next).toBeTruthy();
  expect((await send({ category: 'activity', account_id, cursor: page.next })).status).toBe(400);
  expect((await send({ ...start, account_id: other, cursor: page.next }, otherCookie)).status).toBe(400);
  const clients: string[] = [];
  let part = page;
  for (let i = 0; i <= owned.length; i++) {
    const { file, next } = part;
    expect(file.has_more).toBe(next !== null);
    expect(Object.keys(file).sort()).toEqual([
      'account_id',
      'category',
      'exported_at',
      'format',
      'has_more',
      'items',
      'version',
    ]);
    expect(JSON.stringify(file)).not.toContain('never disclose');
    for (const row of file.items) {
      expect(Object.keys(row).sort()).toEqual([
        'client_id',
        'display_name',
        'granted',
        'pending_reduction',
        'reducible',
        'status',
      ]);
      clients.push(row.client_id);
    }
    if (!next) break;
    part = await (await send({ ...start, cursor: next })).json();
  }
  expect(clients.sort()).toEqual([...owned, web].sort());
  const activity = await (await send({ category: 'activity', account_id })).json();
  expect(Object.keys(activity.file.items[0]).sort()).toEqual(['at', 'kind']);
  const home = await (await send({ activity: true }, current, '/account-identity')).json();
  expect(home.unreviewed).toBe(true);
  const create = {
    account_id,
    action: 'create',
    name: 'Export Reader',
    platform: 'web',
    redirect_uri: 'https://reader.example.test/callback',
  };
  const created = await (await send(create, current, '/developer/apps')).json();
  expect(created.apps).toHaveLength(1);
  const registrations = await (await send({ category: 'apps', account_id })).json();
  expect(registrations.file.items).toEqual(created.apps);
  expect(registrations.next).toBeNull();
});

test('Connect shares only reviewed values and withdraws fields without ending sign-in', async () => {
  const redirect_uri = 'https://preview.example.test/callback';
  const create = { action: 'create', name: 'Profile preview', platform: 'web', redirect_uri, account_id: person };
  expect((await post('/developer/apps', { ...create, claims: ['email', 'email'] })).status).toBe(400);
  const created = await (await post('/developer/apps', { ...create, claims: ['email', 'profile'] })).json();
  const app = created.apps.find((item: { name: string }) => item.name === create.name);
  expect(app.claims).toEqual(['profile', 'email']);
  const { client_id } = app;
  const code_verifier = randomBytes(32).toString('base64url');
  const begin = async (scope = 'email openid profile') => {
    const query = new URLSearchParams({
      client_id,
      response_type: 'code',
      scope,
      redirect_uri,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
      state: randomBytes(24).toString('base64url'),
      nonce: randomBytes(24).toString('base64url'),
    }).toString();
    const { review, until, claims } = await (await post('/connect/review', { query })).json();
    return {
      claims,
      decide: (selected: string[]) =>
        post('/connect/decision', { query, allow: true, review, until, claims: selected }),
    };
  };
  const exchange = async (decision: Response) => {
    const code = new URL((await decision.json()).redirect).searchParams.get('code')!;
    return service.handler(
      new Request(issuer + '/connect/token', {
        method: 'POST',
        body: new URLSearchParams({
          code,
          grant_type: 'authorization_code',
          code_verifier,
          client_id,
          redirect_uri,
        }),
      }),
    );
  };
  const list = async () => (await (await post('/connect/sharing', { action: 'list' })).json()).grants;
  const info = async (token: string) =>
    (await request('/connect/userinfo', '', { authorization: 'Bearer ' + token })).json();
  const unavailable = await begin('openid profile');
  expect(unavailable.claims).toEqual({ profile: null });
  expect((await unavailable.decide(['profile'])).status).toBe(400);
  profiles.set(person, { name: 'First name', preferred_username: null });
  const stale = await begin();
  profiles.set(person, { name: 'Revised name', preferred_username: 'reader' });
  expect((await stale.decide(['profile'])).status).toBe(409);
  const pending = await (await begin()).decide(['profile']);
  profiles.set(person, { name: 'Reader', preferred_username: null });
  expect((await exchange(pending)).status).toBe(400);
  const reviewed = await begin();
  expect(reviewed.claims).toEqual({
    profile: profiles.get(person),
    email: { email: person + '@example.test', email_verified: expect.any(Boolean) },
  });
  const tokens = await (await exchange(await reviewed.decide(['profile', 'email']))).json();
  expect(tokens.scope).toBe('openid profile email');
  const jwks = await (await request('/.well-known/jwks.json')).json();
  const { payload } = await jwtVerify(tokens.id_token, createLocalJWKSet(jwks), {
    issuer: issuer + '/connect',
    audience: client_id,
  });
  for (const field of ['name', 'preferred_username', 'email', 'email_verified']) expect(payload[field]).toBeUndefined();
  const { sub } = payload;
  expect(await info(tokens.access_token)).toEqual({ sub, name: 'Reader', ...reviewed.claims.email });
  const [grant] = await list();
  expect(grant).toMatchObject({ client_id, claims: ['profile', 'email'] });
  const login = await begin('openid');
  expect(login.claims).toEqual({});
  expect((await login.decide(['email'])).status).toBe(400);
  const plain = await (await exchange(await login.decide([]))).json();
  expect(await info(plain.access_token)).toEqual({ sub });
  expect(await list()).toEqual([grant]);
  const check = { action: 'check', account_id: person, client_id };
  expect((await post('/connect/sharing', check, otherCookie)).status).toBe(409);
  const { viewer } = await (await post('/connect/sharing', { action: 'list' })).json();
  expect(viewer).toMatch(/^[a-zA-Z0-9_-]{43}$/);
  expect((await post('/security-activity', { viewer })).status).toBe(409);
  expect((await post('/connect/sharing', { action: 'list', viewer }, otherCookie)).status).toBe(409);
  expect(await (await post('/connect/sharing', { ...check, viewer })).json()).toEqual({
    account_id: person,
    client_id,
    grant,
    viewer,
  });
  const other = { ...check, client_id: 'app-00000000-0000-4000-8000-000000000001' };
  expect(await (await post('/connect/sharing', other)).json()).toEqual({
    account_id: person,
    client_id: other.client_id,
    viewer,
    grant: null,
  });
  const change = { action: 'revoke', account_id: person, client_id, revision: grant.revision, retain: ['profile'] };
  const previous = await begin();
  expect((await post('/connect/sharing', change, otherCookie)).status).toBe(409);
  expect((await post('/connect/sharing', change)).status).toBe(200);
  expect((await previous.decide(['email'])).status).toBe(409);
  expect((await post('/connect/sharing', change)).status).toBe(409);
  expect(await info(tokens.access_token)).toEqual({ sub, name: 'Reader' });
  const [remaining] = await list();
  expect(
    (await post('/connect/sharing', { ...change, revision: remaining.revision, retain: ['profile', 'email'] })).status,
  ).toBe(409);
  expect(remaining.expires_at).toBe(grant.expires_at);
  expect(remaining.claims).toEqual(['profile']);
  profiles.set(person, { name: 'New name', preferred_username: 'new-handle' });
  expect(await info(tokens.access_token)).toEqual({ sub });
  const latest = await (await exchange(await (await begin()).decide(['email']))).json();
  expect(latest.scope).toBe('openid email');
  expect(await info(latest.access_token)).toEqual({ sub, ...reviewed.claims.email });
  expect((await post('/connect/sharing', { ...change, revision: remaining.revision, retain: [] })).status).toBe(409);
  const [current] = await list();
  expect((await post('/connect/sharing', { ...change, revision: current.revision, retain: [] })).status).toBe(200);
  expect(await info(latest.access_token)).toEqual({ sub });
  expect(await list()).toEqual([]);
  const events = (await (await post('/security-activity', {})).json()).events;
  expect(events[0].kind).toBe('app_sharing_reduced');
  expect(events[1].kind).toBe('app_sharing_approved');
  const last = await (await exchange(await (await begin()).decide(['email']))).json();
  await database.query('UPDATE auth_consent SET connect_until=CURRENT_TIMESTAMP WHERE account_id=$1 AND client_id=$2', [
    person,
    client_id,
  ]);
  expect(await list()).toEqual([]);
  expect(await info(last.access_token)).toEqual({ sub });
  expect((await post('/consent', { client_id, scope: [] })).status).toBe(200);
  expect((await request('/connect/userinfo', '', { authorization: 'Bearer ' + last.access_token })).status).toBe(401);
});

test('one reviewed reading snapshot needs fresh private preview, survives later edits and can be withdrawn independently', async () => {
  await service.internal.registerClient({
    clientId: AUTH_READING_PREVIEW_CLIENT_ID,
    firstParty: true,
    scopes: [...AUTH_READING_PREVIEW_SCOPES],
  });
  const redirect_uri = 'https://status.example.test/callback';
  const create = {
    action: 'create',
    account_id: person,
    name: 'Single book',
    platform: 'web',
    redirect_uri,
    claims: ['email', 'reading_status'],
  };
  const created = await (await post('/developer/apps', create)).json();
  const { client_id } = created.apps.find((app: { name: string }) => app.name === create.name);
  const code_verifier = randomBytes(32).toString('base64url');
  const subject_id = randomUUID();
  reviewedBook = { subject_id, subject_type: 'schema:Book', title: 'Only in the review', state: 'reading' };
  const parameters = new URLSearchParams({
    client_id,
    redirect_uri,
    response_type: 'code',
    scope: 'openid email reading_status',
    subject_id,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
    state: randomBytes(24).toString('base64url'),
    nonce: randomBytes(24).toString('base64url'),
  });
  const query = parameters.toString();
  parameters.delete('subject_id');
  expect((await post('/connect/review', { query: parameters.toString() })).status).toBe(400);
  expect((await post('/connect/review', { query: query + '&subject_id=' + subject_id })).status).toBe(400);
  expect((await post('/connect/review', { query: query.replace('+reading_status', '') })).status).toBe(400);
  const review = async (session: string) => (await post('/connect/review', { query }, session)).json();
  const before = await review(cookie);
  expect(before).toMatchObject({ reading: { subject_id, step_up: true }, claims: { reading_status: null } });
  expect(bookReads).toBe(0);
  const approve = (session: string, reviewed: { review: string; until: number }, claims: string[]) =>
    post(
      '/connect/decision',
      {
        query,
        review: reviewed.review,
        until: reviewed.until,
        allow: true,
        claims,
      },
      session,
    );
  expect((await approve(cookie, before, ['reading_status'])).status).toBe(400);
  expect((await approve(cookie, before, [])).status).toBe(200);
  const reader = await signin(person, AUTH_READING_PREVIEW_CLIENT_ID, [...AUTH_READING_PREVIEW_SCOPES]);
  expect((await post('/token', {}, reader)).status).toBe(401);
  const previous = await review(reader);
  expect(previous).toMatchObject({ reading: { subject_id, step_up: false }, claims: { reading_status: reviewedBook } });
  reviewedBook = { ...reviewedBook, state: 'finished' };
  expect((await approve(reader, previous, ['reading_status'])).status).toBe(409);
  const current = await review(reader);
  const decision = await approve(reader, current, ['reading_status', 'email']);
  const code = new URL((await decision.json()).redirect).searchParams.get('code')!;
  const count = bookReads;
  reviewedBook = { ...reviewedBook, state: 'started again' };
  const tokens = await (
    await service.handler(
      new Request(issuer + '/connect/token', {
        method: 'POST',
        body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id, redirect_uri, code_verifier }),
      }),
    )
  ).json();
  expect(tokens.scope).toBe('openid email reading_status');
  const info = async () =>
    (await request('/connect/userinfo', '', { authorization: 'Bearer ' + tokens.access_token })).json();
  const { sub } = await info();
  expect(await info()).toEqual({
    sub,
    ...current.claims.email,
    reading_status: { subject_id, subject_type: 'schema:Book', state: 'finished' },
  });
  expect(bookReads).toBe(count);
  const grants = (await (await post('/connect/sharing', { action: 'list' }, reader)).json()).grants;
  const grant = grants.find((entry: { client_id: string }) => entry.client_id === client_id);
  expect(grant.claims).toEqual(['email', 'reading_status']);
  expect(JSON.stringify(grant)).not.toContain(subject_id);
  expect(
    (
      await post(
        '/connect/sharing',
        { action: 'revoke', account_id: person, client_id, revision: grant.revision, retain: ['email'] },
        reader,
      )
    ).status,
  ).toBe(200);
  expect(await info()).toEqual({ sub, ...current.claims.email });
  expect(bookReads).toBe(count);
});
