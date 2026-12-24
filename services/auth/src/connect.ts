import { createHash, createHmac, hkdfSync, randomUUID } from 'node:crypto';
import { EncryptJWT, jwtDecrypt, errors } from 'jose';
import type { Pool, PoolClient } from 'pg';
import {
  isDeveloperClientId,
  developerClaims,
  validDeveloperClaims,
  type DeveloperClaim,
  type ConnectClaimPreview,
  type ConnectReadingPreview,
  type ConnectReadingStatus,
  validConnectReadingStatus,
  isConnectBookId,
} from '@rezics/auth-contract';
import {
  approveSharing,
  claimPreview,
  listSharing,
  narrowSharing,
  requestedClaims,
  type ClaimBinding,
  type ConnectProfileReader,
  type SharingState,
} from './connect-claims.ts';
import type { SessionProof } from './index.ts';
import type { KindConsentWriter } from './kind-consent.ts';
import type { createSigner } from './signing.ts';
import { readOAuthForm } from './issuer.ts';
import { readNativeAccountIdentity } from './account-identity.ts';
import { connectClient, refused, type Publisher } from './developer-apps.ts';

type Viewer = { id: string; proof: SessionProof };
type Ports = {
  database: Pool;
  issuer: string;
  secret: string;
  writer: KindConsentWriter;
  readProfile: ConnectProfileReader;
  readReading(
    human: SessionProof,
    subjectId: string,
    deadline: number,
  ): Promise<{ step_up: boolean; value: ConnectReadingPreview | null }>;
  publisher: Publisher;
  signer: Pick<Awaited<ReturnType<typeof createSigner>>, 'signProtocol'>;
  current(accountId: string, epoch?: number): Promise<void>;
  withIssuance<T>(clientId: string, action: () => Promise<T>): Promise<T>;
  withConsent<T>(account: string, client: string, action: (db: PoolClient) => Promise<T>): Promise<T>;
};
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const randomParameter = /^[a-zA-Z0-9_-]{22,128}$/;
const challenge = /^[a-zA-Z0-9_-]{43}$/;
const authKeys = [
  'client_id',
  'redirect_uri',
  'response_type',
  'scope',
  'nonce',
  'state',
  'code_challenge',
  'code_challenge_method',
];
function parameters(form: URLSearchParams, names: string[]) {
  if (form.size !== names.length || names.some((name) => !form.get(name))) refused();
  return (name: string) => form.get(name)!;
}

function authorization(query: unknown) {
  if (typeof query !== 'string' || query.length > 2048) refused();
  const params = new URLSearchParams(query);
  const claims = requestedClaims(params.get('scope') ?? '');
  const reading = claims.includes('reading_status');
  const get = parameters(params, reading ? [...authKeys, 'subject_id'] : authKeys);
  const subjectId = reading ? get('subject_id') : null;
  if (reading && !isConnectBookId(subjectId)) refused();
  if (
    get('response_type') !== 'code' ||
    get('code_challenge_method') !== 'S256' ||
    !challenge.test(get('code_challenge')) ||
    !randomParameter.test(get('state')) ||
    !randomParameter.test(get('nonce')) ||
    !isDeveloperClientId(get('client_id'))
  )
    refused();
  return {
    claims,
    subjectId,
    client: get('client_id'),
    redirect: get('redirect_uri'),
    nonce: get('nonce'),
    state: get('state'),
    challenge: get('code_challenge'),
  };
}

type Consent = SharingState & { revision: string; granted: boolean; pending: boolean };
async function consent(db: Pool | PoolClient, account: string, client: string): Promise<Consent> {
  const { rows } = await db.query<Consent>(
    `SELECT revision::text,scopes=ARRAY['openid']::text[] AS granted,pending_reference IS NOT NULL AS pending,
         connect_revision AS version,connect_shared AS shared,
         CASE WHEN connect_until>clock_timestamp() THEN connect_approval END AS approval
       FROM auth_consent WHERE account_id=$1 AND client_id=$2`,
    [account, client],
  );
  return rows[0] ?? { revision: '0', granted: false, pending: false, approval: null, version: null, shared: [] };
}

// These credentials never confer API access. Every exchange and UserInfo read
// checks both the original interactive session and the exact consent revision.
export function createConnect(ports: Ports) {
  const { database, issuer, writer, signer } = ports;
  const key = (purpose: string) =>
    new Uint8Array(hkdfSync('sha256', ports.secret, issuer, `rezics-connect-v1:${purpose}`, 32));
  const mac = (purpose: string, values: unknown[]) =>
    createHmac('sha256', key(purpose)).update(JSON.stringify(values)).digest('base64url');
  type Grant = {
    account: string;
    client: string;
    session: string;
    epoch: number;
    revision: string;
    binding?: ClaimBinding;
  };
  async function seal(purpose: 'code' | 'userinfo', grant: Grant, extra: Record<string, string> = {}) {
    return new EncryptJWT({ ...grant, ...extra })
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuedAt()
      .setIssuer(issuer)
      .setAudience(`${issuer}/${purpose}`)
      .setExpirationTime(purpose === 'code' ? '60s' : '300s')
      .setJti(randomUUID())
      .encrypt(key(purpose));
  }
  async function open(purpose: 'code' | 'userinfo', token: string) {
    if (token.length > 4096) refused();
    const { payload } = await jwtDecrypt(token, key(purpose), {
      issuer,
      audience: `${issuer}/${purpose}`,
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
      requiredClaims: ['exp', 'iat', 'jti'],
    }).catch((error: unknown) => {
      if (error instanceof errors.JOSEError) refused();
      throw error;
    });
    const { account, client, session, epoch, revision, binding } = payload;
    if (
      typeof account !== 'string' ||
      typeof client !== 'string' ||
      !isDeveloperClientId(client) ||
      typeof session !== 'string' ||
      typeof epoch !== 'number' ||
      typeof revision !== 'string'
    )
      refused();
    const grant: Grant = { account, client, session, epoch, revision };
    if (binding !== undefined) {
      if (
        !binding ||
        typeof binding !== 'object' ||
        !('approval' in binding) ||
        typeof binding.approval !== 'string' ||
        !('values' in binding) ||
        !binding.values ||
        typeof binding.values !== 'object' ||
        !validDeveloperClaims(Object.keys(binding.values)) ||
        Object.values(binding.values).some((value) => typeof value !== 'string')
      )
        refused();
      const values: ClaimBinding['values'] = {};
      for (const name of developerClaims) {
        const value = Reflect.get(binding.values, name);
        if (typeof value === 'string') values[name] = value;
      }
      const reading = Reflect.get(binding, 'reading_status');
      if (values.reading_status !== undefined) {
        if (!validConnectReadingStatus(reading)) refused();
        grant.binding = { approval: binding.approval, values, reading_status: reading };
      } else {
        if (reading !== undefined) refused();
        grant.binding = { approval: binding.approval, values };
      }
    }
    return { grant, payload };
  }
  async function liveSession(db: PoolClient, grant: Grant) {
    await ports.current(grant.account, grant.epoch);
    const result = await db.query<{ authTime: number; seed: string }>(
      `SELECT s."authTime",u.connect_subject_seed AS seed FROM session s
        JOIN auth_client c ON c.client_id=s."clientId"
        JOIN "user" u ON u.id=s."userId"
        WHERE s.id=$1 AND s."userId"=$2 AND s."authnEpoch"=$3 AND s."expiresAt">clock_timestamp()
          AND NOT c.disabled AND NOT c.erasure_fenced AND c.first_party
        FOR SHARE OF s`,
      [grant.session, grant.account, grant.epoch],
    );
    if (!result.rows[0]) refused(401);
    return result.rows[0];
  }
  async function change(grant: Grant, allow: boolean) {
    const { account, client, revision } = grant;
    const scopes = allow ? ['openid'] : [];
    let stale = false;
    const result = await writer.change({
      transitionKey: `connect:${mac('change', [account, client, grant.session, revision, allow])}`,
      kind: 'consent',
      accountId: account,
      clientId: client,
      target: { operation: 'consent-upsert', scopes, pendingScopes: null, pendingReference: null },
      async apply(db) {
        const state = await consent(db, account, client);
        if (state.pending || state.revision !== revision) {
          stale = true;
          return;
        }
        try {
          await liveSession(db, grant);
          if (allow) await connectClient(db, client, account, ports.publisher);
        } catch (error) {
          if (
            error &&
            typeof error === 'object' &&
            'status' in error &&
            [400, 401, 403].includes(Number(error.status))
          ) {
            stale = true;
            return;
          }
          throw error;
        }
        await db.query(
          `INSERT INTO auth_consent(account_id,client_id,scopes) VALUES ($1,$2,$3)
           ON CONFLICT (account_id,client_id) DO UPDATE SET scopes=EXCLUDED.scopes,connect_code_hash=NULL,
             connect_shared='{}',connect_approval=NULL,connect_until=NULL,
             "updatedAt"=CURRENT_TIMESTAMP`,
          [account, client, scopes],
        );
      },
    });
    if (result.status !== 'applied') refused(503);
    if (stale) refused(409);
  }

  async function admitted<T>(
    grant: Grant,
    work: (
      db: PoolClient,
      sub: string,
      authTime: number,
      app: Awaited<ReturnType<typeof connectClient>>,
      state: Consent,
    ) => Promise<T>,
  ) {
    const { client, account } = grant;
    return ports.withIssuance(client, () =>
      ports.withConsent(account, client, async (db) => {
        const app = await connectClient(db, client, account, ports.publisher);
        const state = await consent(db, account, client);
        if (!state.granted || state.pending || state.revision !== grant.revision) refused(403);
        const { authTime, seed } = await liveSession(db, grant);
        // The account seed survives key rotation and is erased with the native user.
        const sub = createHmac('sha256', seed)
          .update(JSON.stringify(['rezics-connect-v1:subject', issuer, app.app_id]))
          .digest('base64url');
        return work(db, sub, authTime, app, state);
      }),
    );
  }
  type Disclosure = Omit<ConnectClaimPreview, 'reading_status'> & { reading_status?: ConnectReadingStatus };
  function claimTag(approval: string, name: DeveloperClaim, preview: Disclosure) {
    return mac('claim', [approval, name, preview[name]]);
  }
  async function disclosed(db: PoolClient, grant: Grant, ceiling: DeveloperClaim[], state: Consent) {
    const binding = grant.binding;
    const result: Disclosure = {};
    if (!binding || binding.approval !== state.approval || !validDeveloperClaims(state.shared)) return result;
    const names = developerClaims.filter(
      (name) => binding.values[name] && state.shared.includes(name) && ceiling.includes(name),
    );
    const current: Disclosure = await claimPreview(db, ports.readProfile, grant.account, names);
    // The reader approved one fixed statement. No subsequent Library read or
    // authority is delegated to a third-party client.
    if (names.includes('reading_status') && binding.reading_status) current.reading_status = binding.reading_status;
    // A profile read may have waited on Access across the end of the window.
    if ((await consent(db, grant.account, grant.client)).approval !== binding.approval) return result;
    for (const name of names) {
      if (current[name] && binding.values[name] === claimTag(binding.approval, name, current))
        Object.assign(result, { [name]: current[name] });
    }
    return result;
  }
  function selected(viewer: Viewer, client: string, revision: string): Grant {
    return { account: viewer.proof.account_id, session: viewer.id, epoch: viewer.proof.authn_epoch, client, revision };
  }
  return {
    async sharing(viewer: Viewer, body: Record<string, unknown>) {
      const account = viewer.proof.account_id;
      if (body.action === 'list') return listSharing(database, account, { after: body.after });
      const client = body.client_id;
      if (typeof client !== 'string' || !isDeveloperClientId(client)) refused();
      if (body.action === 'check') {
        if (body.account_id !== account) refused(409);
        const { grants } = await listSharing(database, account, { client });
        return { account_id: account, client_id: client, grant: grants[0] ?? null };
      }
      if (body.action !== 'revoke') refused();
      if (body.account_id !== account) refused(409);
      return ports.withIssuance(client, () =>
        ports.withConsent(account, client, async (db) => {
          await liveSession(db, selected(viewer, client, '0'));
          return narrowSharing(db, account, client, body.revision, body.retain);
        }),
      );
    },
    async disconnect(viewer: Viewer, client: string) {
      const account = viewer.proof.account_id;
      // A former tester may still withdraw their own grant after leaving.
      if (!isDeveloperClientId(client)) refused();
      const state = await consent(database, account, client);
      if (state.pending) refused(409);
      if (state.granted) await change(selected(viewer, client, state.revision), false);
      const current = await consent(database, account, client);
      if (current.granted || current.pending) refused(409);
    },
    async authorize(viewer: Viewer, body: Record<string, unknown>, decision: boolean, deadline: number) {
      const request = authorization(body.query);
      const { client, redirect, nonce, state } = request;
      const account = viewer.proof.account_id;
      const app = await connectClient(database, client, account, ports.publisher);
      if (app.redirect_uri !== redirect || request.claims.some((name) => !app.claims.includes(name))) refused();
      const before = await consent(database, account, client);
      if (before.pending) refused(409);
      const reviewed = selected(viewer, client, before.revision);
      const publication = app.status === 'published' ? app.publication : null;
      const claims: ConnectClaimPreview = await claimPreview(database, ports.readProfile, account, request.claims);
      const preview = request.subjectId ? await ports.readReading(viewer.proof, request.subjectId, deadline) : null;
      if (preview) claims.reading_status = preview.value;
      const reading = preview ? { subject_id: request.subjectId!, step_up: preview.step_up } : null;
      const review = (until: number) =>
        mac('review', [
          reviewed,
          request,
          app.name,
          app.organization,
          app.status,
          publication,
          app.claims,
          reading,
          claims,
          request.claims.length ? before.version : null,
          until,
        ]);
      const now = Math.floor(Date.now() / 1000);
      if (!decision) {
        const until = now + 300;
        const email =
          claims.email === undefined
            ? (await readNativeAccountIdentity(database, account)).email
            : (claims.email?.email ?? null);
        return {
          client_id: client,
          name: app.name,
          organization: app.organization,
          redirect_uri: redirect,
          email,
          ...(reading ? { reading } : {}),
          claims,
          account_id: account,
          testing: app.status !== 'published',
          publication,
          connected: before.granted,
          until,
          review: review(until),
        };
      }
      const { until, allow, claims: choice = [] } = body;
      if (
        typeof allow !== 'boolean' ||
        typeof until !== 'number' ||
        until <= now ||
        until > now + 300 ||
        body.review !== review(until)
      )
        refused(409);
      if (!validDeveloperClaims(choice) || choice.some((key) => !allow || !claims[key])) refused();
      const target = new URL(redirect);
      target.searchParams.set('state', state);
      target.searchParams.set('iss', issuer);
      if (!allow) {
        target.searchParams.set('error', 'access_denied');
        return { redirect: target.href };
      }
      if (!before.granted) await change(reviewed, true);
      const grant: Grant = {
        ...reviewed,
        revision: before.granted ? before.revision : String(BigInt(before.revision) + 1n),
      };
      const code = await admitted(grant, async (db, _sub, _time, latest, current) => {
        if (
          latest.redirect_uri !== redirect ||
          latest.status !== app.status ||
          latest.organization?.organization_id !== app.organization?.organization_id ||
          latest.organization?.handle !== app.organization?.handle ||
          JSON.stringify(latest.publication) !== JSON.stringify(app.publication) ||
          JSON.stringify(latest.claims) !== JSON.stringify(app.claims)
        )
          refused(409);
        if (request.claims.length) {
          if (before.version !== current.version) refused(409);
          const approved = developerClaims.filter((key) => choice.includes(key));
          const approval = await approveSharing(db, account, client, approved, current);
          if (approved.length) {
            // Title is private review context only. Never copy it into either envelope.
            const { reading_status: book, ...identity } = claims;
            const snapshot =
              book && approved.includes('reading_status')
                ? { subject_id: book.subject_id, subject_type: book.subject_type, state: book.state }
                : undefined;
            const disclosure: Disclosure = snapshot ? { ...identity, reading_status: snapshot } : identity;
            const values = Object.fromEntries(approved.map((name) => [name, claimTag(approval, name, disclosure)]));
            grant.binding = snapshot ? { approval, values, reading_status: snapshot } : { approval, values };
          }
        }
        const code = await seal('code', grant, { nonce, challenge: request.challenge, redirect });
        await db.query('UPDATE auth_consent SET connect_code_hash=$3 WHERE account_id=$1 AND client_id=$2', [
          account,
          client,
          digest(code),
        ]);
        return code;
      });
      target.searchParams.set('code', code);
      return { redirect: target.href };
    },
    async exchange(request: Request) {
      const get = parameters(await readOAuthForm(request), [
        'code',
        'client_id',
        'grant_type',
        'redirect_uri',
        'code_verifier',
      ]);
      if (get('grant_type') !== 'authorization_code' || !/^[A-Za-z0-9._~-]{43,128}$/.test(get('code_verifier')))
        refused();
      const { grant, payload } = await open('code', get('code'));
      if (
        grant.client !== get('client_id') ||
        payload.redirect !== get('redirect_uri') ||
        payload.challenge !== digest(get('code_verifier')) ||
        typeof payload.nonce !== 'string'
      )
        refused();
      return admitted(grant, async (db, sub, auth_time, app, current) => {
        if (app.redirect_uri !== payload.redirect) refused();
        const claims = await disclosed(db, grant, app.claims, current);
        if (grant.binding && Object.keys(claims).length !== Object.keys(grant.binding.values).length) refused();
        const used = await db.query(
          `UPDATE auth_consent SET connect_code_hash=NULL
          WHERE account_id=$1 AND client_id=$2 AND connect_code_hash=$3`,
          [grant.account, grant.client, digest(get('code'))],
        );
        if (used.rowCount !== 1) refused();
        const iat = Math.floor(Date.now() / 1000);
        const id_token = await signer.signProtocol({
          iss: issuer,
          aud: grant.client,
          sub,
          auth_time,
          nonce: payload.nonce,
          iat,
          exp: iat + 300,
        });
        return {
          id_token,
          access_token: await seal('userinfo', grant),
          token_type: 'Bearer',
          expires_in: 300,
          scope: ['openid', ...Object.keys(claims)].join(' '),
        };
      });
    },
    async userInfo(header: string) {
      if (!header.startsWith('Bearer ')) refused(401);
      const { grant } = await open('userinfo', header.slice(7));
      return admitted(grant, async (db, sub, _time, app, current) => {
        const { profile, email, reading_status } = await disclosed(db, grant, app.claims, current);
        return {
          sub,
          ...(profile?.name ? { name: profile.name } : {}),
          ...(profile?.preferred_username ? { preferred_username: profile.preferred_username } : {}),
          ...email,
          ...(reading_status ? { reading_status } : {}),
        };
      });
    },
  };
}
