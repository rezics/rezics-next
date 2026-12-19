import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { websiteSignInHref } from '../src/session/return-target';
import { adaptSettingsSignInDocument } from '../src/session/settings-sign-in-document';

const settings = '/fr/settings?notification=reply&from=profile';
const origin = 'https://site.test';
const documentHeaders = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
const guardRedirect = (destination: string) =>
  new Response(null, { status: 302, headers: { location: websiteSignInHref(destination) } });

test('a cold Settings document preserves only a known browser anchor in the ordinary sign-in return', async () => {
  const response = adaptSettingsSignInDocument(
    new Request(origin + settings, { headers: documentHeaders }),
    guardRedirect(settings),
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
  for (const hash of ['#notifications', '#profile', '#search', '#constructor', '#%6eotifications', '']) {
    const requests: string[] = [];
    runInNewContext(script![2]!, {
      location: {
        ...new URL(origin + settings),
        pathname: '/fr/settings',
        search: new URL(origin + settings).search,
        hash,
        replace: (href: string) => requests.push(href),
      },
    });
    const accepted = hash === '#notifications' || hash === '#profile' || hash === '#search' ? hash : '';
    expect(requests).toEqual([websiteSignInHref(settings + accepted)]);
  }
});

test('Settings return document uses only the ordinary signed-out guard response', () => {
  for (const [path, init, response] of [
    ['/fr/settings', { method: 'HEAD', headers: documentHeaders }, guardRedirect('/fr/settings')],
    ['/fr/settings', { headers: { 'sec-fetch-mode': 'cors', accept: 'text/html' } }, guardRedirect('/fr/settings')],
    ['/fr/settings/payment-methods', { headers: documentHeaders }, guardRedirect('/fr/settings/payment-methods')],
    ['/fr/settings', { headers: documentHeaders }, guardRedirect('/fr/settings#notifications')],
    ['/fr/settings', { headers: documentHeaders }, new Response(null, { status: 503 })],
  ] as const) {
    expect(adaptSettingsSignInDocument(new Request(origin + path, init), response)).toBe(response);
  }
});
