import { expect, setDefaultTimeout, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createContentPostBuyerFactReader } from '../../src/commerce/content-post-buyer-fact.ts';
import { createSpatialAnnotations, type SpatialAnnotations } from '../../src/geo/spatial-application.ts';
import { spatialAnnotationRoutes } from '../../src/geo/spatial-routes.ts';
import { createSpatialSourceReader } from '../../src/geo/spatial-sources.ts';
import { createApp } from '../../src/http/app.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';

setDefaultTimeout(180_000);

const path = '/v1/geo/annotations';
const frames = '/v1/geo/annotation-frames';
const anchors = '/v1/geo/annotation-anchors';

test('an admitted spatial list retains exact scope, coordinates and source through ordinary text reading', async () => {
  const fixture = await postPublicationFixture();
  try {
    const pool = fixture.pool;
    const author = fixture.author.actor.accountId;
    const other = fixture.system.actors.other.actor.accountId;
    const issuer = 'https://spatial-auth.test';
    const audience = 'https://spatial.test';
    const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
    const key = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'spatial-annotation' };
    const issue = (id: string) =>
      new SignJWT({
        client_id: 'web',
        authn_epoch: 1,
        scope:
          'geo:read geo:annotate account:update realm:read realm:manage space:read board:read thread:read post:read post:revise',
        auth_time: Math.floor(Date.now() / 1000),
        amr: ['pwd'],
      })
        .setProtectedHeader({ alg: 'ES256', kid: key.kid, typ: 'at+jwt' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(id)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
    async function grant(id: string, action: 'gate:geo_read' | 'gate:any') {
      await pool.query(
        `INSERT INTO access.resource_grant (route,resource_id,subject_id,subject_kind,action,valid,transaction_id)
         VALUES (0,$1,$2,'identity',$3,'(,)',$2)`,
        [GLOBAL_CONTEXT.id, id, action],
      );
    }

    await grant(author, 'gate:geo_read');
    await grant(other, 'gate:any');
    const [authorToken, otherToken] = await Promise.all([issue(author), issue(other)]);
    const cursorKeys = fixture.system.tokenKeys;
    let annotations: SpatialAnnotations | undefined;
    const app = createApp({
      pool,
      tokens: cursorKeys,
      requestDeadlineMs: 30_000,
      writeRate: { spend: async () => ({ allowed: true as const }) },
      access: (config) => {
        const access = realmAwareContentAccess(
          createAccess({
            ...config,
            contentPostBuyerFactReader: createContentPostBuyerFactReader({ pool, clock: () => new Date() }),
            actions: new Map([...actionCatalogue(fixture.system.kernel), ...config.actions]),
            auth: { issuer, audience, jwksUrl: `${issuer}/jwks`, fetch: async () => Response.json({ keys: [key] }) },
          }),
        );
        annotations = createSpatialAnnotations({
          pool,
          access,
          cursorKeys,
          readSource: createSpatialSourceReader({ pool, access, tokens: cursorKeys, clock: () => new Date() }),
        });
        return access;
      },
    });
    const mounted = spatialAnnotationRoutes(app, { spatialAnnotations: () => annotations! });
    async function call(
      method: string,
      url: string,
      body?: unknown,
      token: string | null = authorToken,
      idempotencyKey = crypto.randomUUID(),
    ) {
      const headers = new Headers();
      if (token) headers.set('authorization', `Bearer ${token}`);
      if (method !== 'GET') headers.set('idempotency-key', JSON.stringify(idempotencyKey));
      if (body !== undefined) headers.set('content-type', 'application/json');
      const result = await mounted.handle(
        new Request(`${audience}${url}`, {
          method,
          headers,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
      expect(result.headers.get('cache-control')).toBe('private, no-store');
      return { status: result.status, body: (await result.json()) as Record<string, any> };
    }
    async function command(
      method: string,
      url: string,
      body?: unknown,
      idempotencyKey?: `${string}-${string}-${string}-${string}-${string}`,
    ) {
      const result = await call(method, url, body, authorToken, idempotencyKey);
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      return { id: result.body.id as string, versionId: result.body.versionId as string };
    }

    expect((await call('GET', path, undefined, null)).status).toBe(403);
    const thread = await fixture.thread('draft');
    const published = await fixture.revise(thread.firstPost, { visibility: 'published' });
    expect(published.status).toBe(200);
    const source = {
      kind: 'discussion',
      threadId: thread.id,
      postId: thread.firstPost.id,
      revisionId: published.value.post.revisionId,
    };
    const earth = { kind: 'earth', label: 'Taipei', crs: 'OGC:CRS84', dimensions: 2, unit: 'degree' };
    const local = {
      kind: 'cartesian',
      label: 'Fictional city',
      spaceId: 'city',
      epochId: 'original',
      dimensions: 2,
      unit: 'block',
    };
    const coordinates = [121.5644725, 25.0339738];
    const selector = { geometry: { type: 'Point', coordinates }, uncertainty: 1.25 };

    const publicFrame = await command('POST', frames, { scope: { kind: 'public' }, definition: earth });
    expect((await call('POST', frames, { scope: { kind: 'public' }, definition: local })).status).toBe(400);
    const privateFrame = await command('POST', frames, { scope: { kind: 'private' }, definition: local });
    expect(
      (
        await call('POST', anchors, {
          frame: publicFrame,
          selector: { ...selector, geometry: { type: 'Point', coordinates: [...coordinates, 3] } },
        })
      ).status,
    ).toBe(400);

    const earthAnchor = await command('POST', anchors, { frame: publicFrame, selector });
    const localAnchor = await command('POST', anchors, { frame: privateFrame, selector });
    const binding = await command('POST', path, { anchor: earthAnchor, source });
    const localBinding = await command('POST', path, { anchor: localAnchor, source });
    const list = `${path}?sourceKind=discussion&postId=${source.postId}`;
    expect((await call('GET', list, undefined, otherToken)).status).toBe(403);
    await grant(other, 'gate:geo_read');
    expect((await call('GET', `${path}/${localBinding.id}`, undefined, otherToken)).status).toBe(404);
    const publicList = await call('GET', `${list}&limit=1`, undefined, otherToken);
    expect(publicList).toMatchObject({
      status: 200,
      body: {
        items: [{ binding, frame: { ...publicFrame, scope: 'public' }, anchor: { ...earthAnchor, selector }, source }],
        next: null,
      },
    });
    const ownList = await call('GET', `${list}&limit=1`);
    expect(ownList.body.next).toEqual(expect.any(String));
    const ownNext = await call('GET', `${list}&limit=1&cursor=${encodeURIComponent(ownList.body.next)}`);
    expect([ownList.body.items[0].binding, ownNext.body.items[0].binding]).toEqual(
      expect.arrayContaining([binding, localBinding]),
    );

    const revisedFrame = await command('PATCH', `${frames}/${publicFrame.id}`, {
      versionId: publicFrame.versionId,
      definition: { ...earth, label: 'Taipei revised' },
    });
    const revisedAnchor = await command('PATCH', `${anchors}/${earthAnchor.id}`, {
      versionId: earthAnchor.versionId,
      frame: revisedFrame,
      selector: { ...selector, uncertainty: null },
    });
    const post = await fixture.revise(published.value.post, {});
    expect(post.status).toBe(200);
    const revisedBinding = await command('PATCH', `${path}/${binding.id}`, {
      versionId: binding.versionId,
      anchor: revisedAnchor,
      source: { ...source, revisionId: post.value.post.revisionId },
    });
    const retain = `${path}/${binding.id}?versionId=${binding.versionId}`;
    const history = await call('GET', retain);
    expect(history.body).toMatchObject({ binding, frame: publicFrame, anchor: earthAnchor, source });
    const ordinary = await fixture.call('GET', `/v1${history.body.source.href}`, undefined, { anonymous: true });
    expect(ordinary.value.post).toMatchObject({ id: source.postId, revisionId: source.revisionId });
    expect((await call('GET', `${path}/${binding.id}`)).body.binding).toEqual(revisedBinding);

    const keyForDelete = crypto.randomUUID();
    const retire = `${anchors}/${earthAnchor.id}?versionId=${revisedAnchor.versionId}`;
    expect(await command('DELETE', retire, undefined, keyForDelete)).toEqual(revisedAnchor);
    expect(await command('DELETE', retire, undefined, keyForDelete)).toEqual(revisedAnchor);
    expect((await call('GET', retain)).status).toBe(404);

    const realmPath = `/v1/realms/${fixture.realm.realmId}`;
    const { realm } = await fixture.command(realmPath, undefined, 200, 'GET');
    const realmFrame = await command('POST', frames, {
      definition: local,
      scope: { kind: 'realm', realmId: fixture.realm.realmId },
    });
    const realmAnchor = await command('POST', anchors, { frame: realmFrame, selector });
    const realmBinding = await command('POST', path, {
      anchor: realmAnchor,
      source: { ...source, revisionId: post.value.post.revisionId },
    });
    const realmAnnotation = `${path}/${realmBinding.id}`;
    expect((await call('GET', realmAnnotation, undefined, otherToken)).body.frame.scope).toBe('realm');
    await fixture.command(realmPath, { visibility: 'protected' }, 200, 'PATCH', realm.headRevisionId);
    expect((await call('GET', realmAnnotation, undefined, otherToken)).status).toBe(404);
    expect((await call('GET', realmAnnotation)).body.binding).toEqual(realmBinding);

    await pool.query(
      "DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action='gate:geo_read'",
      [GLOBAL_CONTEXT.id, other],
    );
    expect((await call('GET', list, undefined, otherToken)).status).toBe(403);
  } finally {
    await fixture.close();
  }
});
