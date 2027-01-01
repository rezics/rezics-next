import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { websiteSignInHref } from '../src/session/return-target';
import { adaptSignInDocument } from '../src/session/settings-sign-in-document';

const settings = '/fr/settings?notification=reply&from=profile';
const origin = 'https://site.test';
const documentHeaders = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
const guardRedirect = (destination: string) =>
  new Response(null, { status: 302, headers: { location: websiteSignInHref(destination) } });

test('a cold Settings document preserves only a known browser anchor in the ordinary sign-in return', async () => {
  const response = await adaptSignInDocument(
    new Request(origin + settings, { headers: documentHeaders }),
    guardRedirect(settings),
    {},
  );
  const html = await response.text();
  const script = /<script nonce="([^"]+)">([^]*?)<\/script>/.exec(html);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('content-language')).toBe('fr');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  expect(response.headers.get('content-security-policy')).toContain(`'nonce-${script?.[1]}'`);
  expect(html).toContain(`<noscript><meta http-equiv="refresh" content="0;url=${websiteSignInHref(settings)}"/>`);
  expect(html).toContain(`href="${websiteSignInHref(settings)}"`);
  const challenge = '#publishing?bot=0199a010-0000-7000-8000-000000000003&pairing=' + 'A'.repeat(43);
  const sections = [
    '#feeds',
    '#notifications',
    '#profile',
    '#search',
    '#contribution-progress',
    '#muted-discussions',
    '#trash',
  ];
  const rejected = [
    '#constructor',
    '#%6eotifications',
    '#contribution-progress?from=check-in',
    '#muted-discussions?from=thread',
    '#trash?ticket=private',
    '',
  ];
  for (const hash of [...sections, ...rejected, challenge]) {
    const requests: string[] = [];
    const saved: string[] = [];
    runInNewContext(script![2]!, {
      sessionStorage: { setItem: (_: string, value: string) => saved.push(JSON.parse(value).hash) },
      location: {
        ...new URL(origin + settings),
        pathname: '/fr/settings',
        search: new URL(origin + settings).search,
        hash,
        replace: (href: string) => requests.push(href),
      },
    });
    expect(saved).toEqual(hash === challenge ? [challenge.slice(1)] : []);
    const accepted = hash === challenge ? '#publishing' : sections.includes(hash) ? hash : '';
    expect(requests).toEqual([websiteSignInHref(settings + accepted)]);
  }
});

test('Settings return document uses only the ordinary signed-out guard response', async () => {
  for (const [path, init, response] of [
    ['/fr/settings', { method: 'HEAD', headers: documentHeaders }, guardRedirect('/fr/settings')],
    ['/fr/settings', { headers: { 'sec-fetch-mode': 'cors', accept: 'text/html' } }, guardRedirect('/fr/settings')],
    ['/fr/settings/payment-methods', { headers: documentHeaders }, guardRedirect('/fr/settings/payment-methods')],
    ['/fr/settings', { headers: documentHeaders }, guardRedirect('/fr/settings#notifications')],
    ['/fr/settings', { headers: documentHeaders }, new Response(null, { status: 503 })],
  ] as const) {
    expect(await adaptSignInDocument(new Request(origin + path, init), response, {})).toBe(response);
  }
});

test('a dedicated private start rests after logout or cancellation and needs a deliberate new sign-in', async () => {
  const studio = 'https://studio.site.test';
  const env = {
    PUBLIC_ORIGIN: origin,
    SITE_ORIGINS: origin + ',' + studio,
    PRODUCT_ENTRIES: JSON.stringify([{ origin: studio, mode: 'site', product: 'studio' }]),
  };
  const start = '/fr/studio';
  const adapt = (site: string, path: string, response: Response) =>
    adaptSignInDocument(
      new Request(site + path, { headers: documentHeaders }),
      response,
      env,
      async () => '/style.css',
    );
  const response = await adapt(studio, start, guardRedirect(start));
  const html = await response.text();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('content-language')).toBe('fr');
  expect(response.headers.has('location')).toBe(false);
  expect(html).not.toContain('http-equiv="refresh"');
  expect(html).not.toContain('location.replace(');
  expect(html).toContain('href="/_apps/studio/fr.webmanifest"');
  expect(html).toContain(`href="${websiteSignInHref(start)}"`);
  expect(html).toContain(`href="${origin}/fr/products"`);
  const deep = start + '?section=drafts';
  const guard = guardRedirect(deep);
  expect(await adapt(studio, deep, guard)).toBe(guard);
  const main = guardRedirect(start);
  expect(await adapt(origin, start, main)).toBe(main);
});
