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
  'every publicCache route renders the same recorded HTML for anonymous and signed-in readers',
  async () => {
    const origin = await publicRenderSite();
    const cookie = await signedInCookie(origin);
    for (const path of Object.values(publicCacheSamples)) {
      const html: string[] = [];
      publicRenderState.sessionReads = 0;
      publicRenderState.credentialReads = 0;
      publicRenderState.sessionQueries = 0;
      publicRenderState.authRequests = 0;

      for (const signedIn of [false, true]) {
        const response = await fetch(`${origin}${path}`, {
          headers: signedIn
            ? { cookie: `${cookie.name}=${cookie.value}; rezics_theme=dark; rezics_nav=collapsed` }
            : {},
        });
        expect(
          response.status,
          `${signedIn ? 'signed-in' : 'anonymous'} ${path}: ${await response.clone().text()}`,
        ).toBe(200);
        const nonce = /'nonce-([^']+)'/.exec(response.headers.get('content-security-policy')!)![1]!;
        const body = (await response.text()).replaceAll(nonce, 'NONCE');
        expect(body).not.toContain('name="csrf-token"');
        html.push(body);
      }

      expect(publicRenderState.sessionReads, `${path} must not read session state`).toBe(0);
      expect(publicRenderState.credentialReads, `${path} must not read credentials`).toBe(0);
      expect(publicRenderState.sessionQueries, `${path} must not query session identity`).toBe(0);
      expect(publicRenderState.authRequests, `${path} must not contact Auth`).toBe(0);
      expect(html[1]).toBe(html[0]);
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
