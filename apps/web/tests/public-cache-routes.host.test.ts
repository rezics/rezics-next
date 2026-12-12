import { afterAll, expect, test } from 'bun:test';
import { publicCacheGrowthSample, publicCacheSamples } from './support/public-cache-samples.ts';
import {
  closePublicRenderFixture,
  publicRenderSite,
  publicRenderState,
  signedInCookie,
} from './support/public-render-fixture.ts';

const timeout = 300_000;

afterAll(closePublicRenderFixture);

test(
  'each public route preserves its response for anonymous and signed-in readers',
  async () => {
    const origin = await publicRenderSite();
    const cookie = await signedInCookie(origin);
    for (const [route, path] of Object.entries(publicCacheSamples)) {
      const html: string[] = [];
      publicRenderState.sessionReads = 0;
      publicRenderState.credentialReads = 0;
      publicRenderState.identityReads = 0;
      publicRenderState.authRequests = 0;

      for (const signedIn of [false, true]) {
        const response = await fetch(`${origin}${path}`, {
          redirect: route === '/search' ? 'manual' : 'follow',
          headers: signedIn
            ? { cookie: `${cookie.name}=${cookie.value}; rezics_theme=dark; rezics_nav=collapsed` }
            : {},
        });
        if (route === '/search') {
          expect(response.status).toBe(307);
          const location = response.headers.get('location');
          if (!location) throw new Error('Expected an address for the Search overlay');
          expect(new URL(location, origin).href).toBe(`${origin}/en#search?q=The`);
          await response.body?.cancel();
          continue;
        }
        expect(response.status, path).toBe(200);
        const nonce = /'nonce-([^']+)'/.exec(response.headers.get('content-security-policy')!)![1]!;
        const body = (await response.text()).replaceAll(nonce, 'NONCE');
        expect(body).not.toContain('name="csrf-token"');
        html.push(body);
      }

      expect(publicRenderState.sessionReads, `${path} must not read session state`).toBe(0);
      expect(publicRenderState.credentialReads, `${path} must not read credentials`).toBe(0);
      expect(publicRenderState.identityReads, `${path} must not query session identity`).toBe(0);
      expect(publicRenderState.authRequests, `${path} must not contact Auth`).toBe(0);
      if (route !== '/search') {
        expect(html).toHaveLength(2);
        expect(html[1]).toBe(html[0]);
      }
    }
  },
  timeout,
);

test(
  'a second anonymous thread request rechecks current disclosure with Kernel',
  async () => {
    const origin = await publicRenderSite();
    const before = publicRenderState.kernelRequests;
    const first = await fetch(`${origin}${publicCacheGrowthSample}`);
    expect(first.status).toBe(200);
    await first.arrayBuffer();
    const afterFirst = publicRenderState.kernelRequests;
    expect(afterFirst).toBeGreaterThan(before);

    const second = await fetch(`${origin}${publicCacheGrowthSample}`);
    expect(second.status).toBe(200);
    await second.arrayBuffer();
    expect(publicRenderState.kernelRequests).toBeGreaterThan(afterFirst);
    expect(second.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=0, must-revalidate');
  },
  timeout,
);
