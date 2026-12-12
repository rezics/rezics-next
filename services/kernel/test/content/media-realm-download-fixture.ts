import { randomBytes, createHash } from 'node:crypto';
import { expect } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import sharp from 'sharp';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { threadTarget } from '../../src/content/commands.ts';
import { createImageJob } from '../../src/content/image-job.ts';
import { installRealmMember, provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import { createMediaStorage } from './support/storage.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { routeOf, newId } from '../../src/route/route.ts';
import { actionCatalogue, IDEMPOTENCY_HEADER } from '../../src/http/request.ts';
import { nativeFixture, cookies, password } from '../access/native-account-bindings-fixture.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { registerTestClient, testKernel, testRouteKey, type TestKernel } from '../support/test-kernel.ts';

const protocolScopes = ['openid', 'offline_access'];
const clientAssertionType = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
const issuer = 'https://ordinary.auth.test';
const receiptKey = () => crypto.randomUUID();
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export type MediaRealmPerson = Readonly<{ accountId: string; bearer: string; websiteBearer: string; name: string }>;
export type NativeImage = Readonly<{
  id: string;
  threadId: string;
  reservationRequestId: string;
  bytes: Uint8Array;
  sha256: string;
  variants: readonly Readonly<{
    format: 'webp' | 'avif';
    width: number;
    sha256: string;
    byteCount: number;
    key: string;
  }>[];
}>;

export async function realmMediaRuntimeFixture() {
  const db = await openGrowthDatabase();
  db.pool.options.max = 1;
  const auth = await nativeFixture(db.pool);
  const authConfig = {
    ...auth.host.service.verifier,
    fetch: (url: string | URL, init?: RequestInit) => auth.host.service.handler(new Request(url, init)),
  };
  const rateLimiter = createWriteRateLimiter({
    secret: 'media-realm-download-native-write-rate-secret',
    overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 86400 } } }),
  });
  const kernel = testKernel({
    pool: db.pool,
    auth: authConfig,
    writeRate: rateLimiter,
  });
  const mutationPool = db.openPool({ max: 4 });
  const mutationKernel = testKernel({
    pool: mutationPool,
    auth: authConfig,
    writeRate: rateLimiter,
  });
  const actions = [...actionCatalogue(kernel).keys()].sort();
  const ordinaryScopes = actions.filter((action) => action !== 'media:complete');
  const ordinaryClientId = `media_realm_${crypto.randomUUID()}`;
  await registerTestClient(auth.host.service, {
    clientId: ordinaryClientId,
    firstParty: true,
    scopes: ordinaryScopes,
  });

  const websiteKeyPair = await generateKeyPair('ES256', { extractable: true });
  const websiteKeyId = `media-realm-${crypto.randomUUID()}`;
  const callback = `${issuer}/media-realm-download/callback`;
  const audience = auth.host.service.verifier.audience;
  const websiteScopes = [...new Set([...protocolScopes, ...actions])].sort();
  const exportedWebsiteKey = await exportJWK(websiteKeyPair.publicKey);
  if (
    exportedWebsiteKey.kty !== 'EC' ||
    exportedWebsiteKey.crv !== 'P-256' ||
    typeof exportedWebsiteKey.x !== 'string' ||
    typeof exportedWebsiteKey.y !== 'string'
  )
    throw new Error('Native media fixture did not create an ES256 public key');
  await auth.host.service.internal.registerWebsiteClient({
    publicJwks: {
      keys: [
        {
          kty: 'EC',
          crv: 'P-256',
          x: exportedWebsiteKey.x,
          y: exportedWebsiteKey.y,
          kid: websiteKeyId,
          alg: 'ES256',
          use: 'sig',
        },
      ],
    },
    redirectUris: [callback],
    postLogoutRedirectUris: [`${issuer}/`],
    scopes: websiteScopes,
  });

  async function tokenRequest(fields: Record<string, string>) {
    const now = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: websiteKeyId })
      .setIssuer('rezics-website')
      .setSubject('rezics-website')
      .setAudience(issuer)
      .setIssuedAt(now)
      .setExpirationTime(now + 120)
      .setJti(randomBytes(24).toString('base64url'))
      .sign(websiteKeyPair.privateKey);
    const form = new URLSearchParams({
      client_id: 'rezics-website',
      client_assertion_type: clientAssertionType,
      client_assertion: assertion,
      resource: audience,
      ...fields,
    });
    const response = await auth.host.service.handler(
      new Request(`${issuer}/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }),
    );
    expect(response.status).toBe(200);
    return (await response.json()) as { access_token: string; refresh_token: string };
  }

  async function websiteCredential(name: string) {
    const email = `${name}@ordinary.test`;
    const signed = await auth.request('/signin', {
      email,
      password,
      client_id: ordinaryClientId,
      scope: ordinaryScopes,
    });
    expect(signed.status).toBe(200);
    const cookie = cookies(signed).get('cookie');
    if (!cookie) throw new Error('Native Auth sign-in did not return a session cookie');
    const verifier = randomBytes(48).toString('base64url');
    const state = randomBytes(24).toString('base64url');
    const authorize = new URL(`${issuer}/authorize`);
    authorize.search = new URLSearchParams({
      client_id: 'rezics-website',
      redirect_uri: callback,
      response_type: 'code',
      scope: websiteScopes.join(' '),
      state,
      nonce: state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      resource: audience,
    }).toString();
    const authorization = await auth.host.service.handler(new Request(authorize, { headers: { cookie } }));
    if (![302, 303].includes(authorization.status))
      throw new Error(`Website Auth authorization denied (${authorization.status}): ${await authorization.text()}`);
    const location = new URL(authorization.headers.get('location') ?? '');
    if (`${location.origin}${location.pathname}` !== callback || location.searchParams.get('state') !== state)
      throw new Error('Website Auth returned an invalid authorization redirect');
    const code = location.searchParams.get('code');
    if (!code) throw new Error('Website Auth did not return an authorization code');
    const tokens = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callback,
      code_verifier: verifier,
    });
    return tokens.access_token;
  }

  async function person(role: string): Promise<MediaRealmPerson> {
    const name = `media_${role}_${crypto.randomUUID()}`;
    const registered = await auth.person(name);
    const signed = await auth.request('/signin', {
      email: `${name}@ordinary.test`,
      password,
      client_id: ordinaryClientId,
      scope: ordinaryScopes,
    });
    expect(signed.status).toBe(200);
    const ordinaryToken = await auth.request('/token', {}, cookies(signed));
    expect(ordinaryToken.status).toBe(200);
    const ordinaryBearer = ((await ordinaryToken.json()) as { access_token: string }).access_token;
    const websiteBearer = await websiteCredential(name);
    return {
      accountId: registered.accountId,
      name,
      bearer: ordinaryBearer,
      websiteBearer,
    };
  }

  const governor = await person('governor');
  const alice = await person('alice');
  const bob = await person('bob');
  const outsider = await person('outsider');
  await bootstrapGovernance(db.pool, governor.accountId);
  await bootstrapRelease(db.pool, bundledRelease);

  async function call(
    method: string,
    path: string,
    options: {
      bearer?: string | null;
      body?: unknown;
      key?: string;
      headers?: Record<string, string>;
      kernel?: TestKernel;
    } = {},
  ) {
    const headers = {
      ...(options.bearer === null ? {} : { authorization: `Bearer ${options.bearer ?? governor.bearer}` }),
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET' ? {} : { [IDEMPOTENCY_HEADER]: JSON.stringify(options.key ?? receiptKey()) }),
      ...options.headers,
    };
    const response = await (options.kernel ?? kernel).handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      }),
    );
    const text = await response.text();
    return { response, value: text ? (JSON.parse(text) as Record<string, any>) : {} };
  }
  async function checked(
    method: string,
    path: string,
    body: unknown,
    expectedStatus = 201,
    options: { bearer?: string | null; key?: string; headers?: Record<string, string>; kernel?: TestKernel } = {},
  ) {
    const result = await call(method, path, { ...options, body });
    expect({
      status: result.response.status,
      ...(result.response.status === expectedStatus ? {} : { path, value: result.value }),
    }).toEqual({ status: expectedStatus });
    return result.value;
  }
  async function grant(accountId: string, resourceId: string, grantActions: readonly string[]) {
    await checked('POST', '/v1/grants', {
      resource: { route: routeOf(resourceId), id: resourceId },
      subject: { kind: 'account', id: accountId },
      actions: [...grantActions],
      valid: '(,)',
    });
  }
  async function allowGrantor(resourceId: string, actions: readonly string[] = []) {
    const route = routeOf(resourceId);
    if (route === null) throw new Error(`Invalid grant resource ${resourceId}`);
    await db.admin.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,subject_role,action,valid,transaction_id,subject_kind)
       SELECT $1,$2,$3,'',action,'(,)'::tstzrange,$4,'identity' FROM unnest($5::text[]) AS action ON CONFLICT DO NOTHING`,
      [route, resourceId, governor.accountId, newId(route), ['access:grant', ...actions]],
    );
  }
  async function revoke(resourceId: string, accountId: string, grantActions: readonly string[]) {
    return checked(
      'POST',
      '/v1/grants:revoke',
      {
        resource: { route: routeOf(resourceId), id: resourceId },
        subject: { kind: 'account', id: accountId },
        actions: [...grantActions],
        valid: '(,)',
      },
      200,
      { bearer: governor.bearer, kernel: mutationKernel },
    );
  }

  await grant(governor.accountId, PLATFORM_RESOURCE.id, ['realm:create']);
  async function createSubject(): Promise<string> {
    await grant(governor.accountId, PLATFORM_RESOURCE.id, ['subject:create']);
    const scheme = (
      await checked('POST', '/v1/subjects', {
        type: 'skos:ConceptScheme',
        labels: { en: 'Native media Realm scheme' },
      })
    ).subject;
    const concept = (
      await checked('POST', '/v1/subjects', {
        type: 'skos:Concept',
        labels: { en: 'Native media Realm concept' },
        statements: {
          'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.id } }],
        },
      })
    ).subject;

    return concept.id;
  }

  const bytes = Uint8Array.from(
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#b52e64' } })
      .png()
      .toBuffer(),
  );
  const sha256 = digest(bytes);
  const storage = createMediaStorage();
  const imageJob = createImageJob(db.pool, storage.storage);

  async function reserveImage(uploader: MediaRealmPerson, threadId: string) {
    const reservationRequestId = receiptKey();
    const media = (
      await checked(
        'POST',
        '/v1/media',
        {
          containerId: threadId,
          purpose: 'post-image',
          mediaType: 'image/png',
          byteCount: bytes.byteLength,
          sha256,
        },
        201,
        { bearer: uploader.websiteBearer, key: reservationRequestId },
      )
    ).media;
    expect(routeOf(media.id)).toBe(routeOf(threadId));
    await storage.storage.put(media.key, bytes, { mediaType: 'image/png' });
    await checked(
      'POST',
      `/v1/media/${media.id}:complete`,
      {
        containerId: threadId,
        reservationRequestId,
        byteCount: bytes.byteLength,
        sha256,
      },
      200,
      { bearer: uploader.websiteBearer },
    );
    const processed = await imageJob.process(media.id);
    expect(processed.state).toBe('available');
    expect(processed.variants.length).toBeGreaterThan(0);
    return { media, reservationRequestId };
  }

  async function uploadImage(uploader: MediaRealmPerson, placeId: string, title: string): Promise<NativeImage> {
    const placeRoute = routeOf(placeId);
    if (placeRoute === null) throw new Error(`Invalid native media fixture place ${placeId}`);
    let threadRequestId = receiptKey();
    for (
      let attempt = 0;
      attempt < 100 && threadTarget(testRouteKey(), uploader.accountId, threadRequestId).route === placeRoute;
      attempt++
    )
      threadRequestId = receiptKey();
    const target = threadTarget(testRouteKey(), uploader.accountId, threadRequestId);
    if (target.route === placeRoute) throw new Error('Could not independently route the fixture thread from its place');
    const thread = (
      await checked(
        'POST',
        '/v1/threads',
        {
          placeId,
          title,
          body: fromPlainText(`Native image for ${title}`),
          licence: 'MIT',
          subjectIds: [],
          visibility: 'published',
        },
        201,
        { bearer: uploader.bearer, key: threadRequestId },
      )
    ).thread;
    expect(thread.route).toBe(target.route);
    expect(routeOf(thread.id)).toBe(target.route);
    const { media, reservationRequestId } = await reserveImage(uploader, thread.id);
    const post = await checked(
      'POST',
      `/v1/threads/${thread.id}/posts`,
      {
        body: fromPlainText(`Claimed native image ${media.id}`),
        licence: 'MIT',
        subjectIds: [],
        mediaIds: [media.id],
      },
      201,
      { bearer: uploader.bearer },
    );
    expect(post.post.id).toBeString();
    const claim = await db.admin.query<{ claimed_at: string | null; claimed_item_id: string | null }>(
      'SELECT claimed_at::text, claimed_item_id::text FROM content.media WHERE route=$1 AND media_id=$2',
      [routeOf(media.id), media.id],
    );
    expect(claim.rows[0]).toMatchObject({ claimed_item_id: post.post.id });
    expect(claim.rows[0]?.claimed_at).toBeString();
    const variants = await db.admin.query<NativeImage['variants'][number]>(
      `SELECT format, width, sha256, byte_count::integer AS "byteCount", key
       FROM content.media_variant WHERE route=$1 AND media_id=$2 ORDER BY format,width`,
      [routeOf(media.id), media.id],
    );
    expect(storage.inspect()).toContainEqual({ key: `m/${media.id}/original`, sha256 });
    return {
      id: media.id,
      threadId: thread.id,
      reservationRequestId,
      bytes,
      sha256,
      variants: variants.rows,
    };
  }

  return {
    db,
    auth,
    kernel,
    mutationKernel,
    mutationPool,
    storage,
    governor,
    alice,
    bob,
    outsider,
    call,
    checked,
    grant,
    revoke,
    allowGrantor,
    uploadImage,
    reserveImage,
    createSubject,
    async close() {
      storage.close();
      await auth.close();
      await db.close();
    },
  };
}

export async function mediaRealmDownloadFixture() {
  const runtime = await realmMediaRuntimeFixture();
  const { db, allowGrantor, grant, uploadImage, alice, bob, governor, call, kernel } = runtime;
  try {
    async function realmImage(realmVisibility: 'public' | 'protected') {
      const { realmId, policyId } = await provisionNativeDiscussionPlace(kernel, db.pool, governor, {
        label: 'Native media',
        realmVisibility,
        origin: 'http://kernel.test',
      });
      const protectedRealm = realmVisibility === 'protected';
      const actions = ['realm:participate', 'thread:create', ...(protectedRealm ? ['realm:read'] : [])];
      await allowGrantor(realmId, actions);
      await allowGrantor(policyId, ['board:read']);
      if (!protectedRealm) await installRealmMember(db.pool, realmId, alice.accountId);
      await grant(alice.accountId, realmId, actions);
      await grant(alice.accountId, policyId, ['board:read']);
      const image = await uploadImage(alice, realmId, `${realmVisibility} Realm media post`);
      await allowGrantor(image.id, ['media:read']);
      if (protectedRealm) {
        await grant(alice.accountId, image.id, ['media:read']);
        await grant(bob.accountId, realmId, ['realm:read']);
      }
      // Keep these grants after a Realm revocation to exercise the independent parent check.
      await grant(bob.accountId, policyId, ['board:read']);
      await grant(bob.accountId, image.id, ['media:read']);
      return { place: { realmId, boardId: policyId }, image };
    }
    const { place: protectedRealm, image: privateImage } = await realmImage('protected');
    const { place: publicRealm, image: publicRealmImage } = await realmImage('public');
    await allowGrantor(GLOBAL_CONTEXT, ['thread:create']);
    const globalImage = await uploadImage(governor, GLOBAL_CONTEXT, 'Global media post');

    async function download(
      imageId: string,
      variant: string,
      bearer: string | null,
      headers: Record<string, string> = {},
      through: TestKernel = kernel,
    ) {
      return call('GET', `/v1/media/${imageId}:authorizeDownload?variant=${variant}`, {
        bearer,
        headers,
        kernel: through,
      });
    }
    async function readRealm(realmId: string, bearer: string) {
      return call('GET', `/v1/realms/${realmId}`, { bearer });
    }

    return {
      ...runtime,
      protectedRealm,
      publicRealm,
      privateImage,
      publicRealmImage,
      globalImage,
      download,
      readRealm,
    };
  } catch (error) {
    await runtime.close();
    throw error;
  }
}

export function assertAbsentMetadata(value: Record<string, unknown>, privateValues: readonly string[] = []) {
  const serialized = JSON.stringify(value);
  expect(serialized).not.toMatch(/(?:"key"|"sha256"|"digest"|"byteCount"|"byte_count"|"mediaType"|"size")\s*:/i);
  for (const secret of privateValues) if (secret) expect(serialized).not.toContain(secret);
}

export function normalizedProblem(value: Record<string, unknown>) {
  const { request_id: _requestId, requestId: _requestIdCamel, trace_id: _traceId, ...problem } = value;
  return problem;
}
