import { expect, test } from 'bun:test';
import config from '../cloudflare.config';
import { classifyAuthRequest } from '../src/route-failure';

const browser = {
  accept: 'text/html,application/xhtml+xml',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-dest': 'document',
};

test('only admitted browser documents reach the missing UI route; native, POST and asset paths stay outside it', () => {
  const classify = (path: string, method = 'GET', headers: Record<string, string> = browser) =>
    classifyAuthRequest(
      new Request(`https://auth.test${path}`, { method, headers }),
      new URL(`https://auth.test${path}`).pathname,
    );

  expect(classify('/')).toBe('ui-page');
  expect(classify('/login')).toBe('ui-page');
  expect(classify('/device')).toBe('ui-page');
  expect(classify('/account/delete')).toBe('ui-page');
  expect(classify('/privacy-contact', 'GET', {})).toBe('ui-page');
  expect(classify('/privacy-contact', 'HEAD', {})).toBe('ui-page');
  expect(classify('/typo?authorization_code=private')).toBe('browser-document');
  expect(classify('/authorize?code=private')).toBe('native');
  expect(classify('/.well-known/openid-configuration')).toBe('native');
  expect(classify('/logout/confirm')).toBe('native');
  expect(classify('/token', 'POST')).toBe('native');
  expect(classify('/device_authorization', 'POST')).toBe('native');
  expect(classify('/device/reduce', 'POST')).toBe('native');
  expect(classify('/device/status', 'POST')).toBe('native');
  expect(classify('/device/verify/inspect', 'POST')).toBe('native');
  expect(classify('/device/verify/decide', 'POST')).toBe('native');
  expect(classify('/consent', 'POST')).toBe('upstream');
  expect(classify('/typo', 'POST')).toBe('other');
  expect(classify('/auth-assets/missing.svg')).toBe('asset');
  expect(classify('/typo', 'GET', { accept: 'application/json' })).toBe('other');
  expect(classify('/_serverFn/private-read', 'POST', { ...browser, 'sec-fetch-site': 'cross-site' })).toBe(
    'server-function',
  );
});

test('cross-site server functions remain forbidden and private', async () => {
  const { default: authServer } = await import('../src/server');
  const response = await authServer.fetch(
    new Request('https://auth.test/_serverFn/private-read?token=private-token', {
      method: 'POST',
      headers: {
        origin: 'https://outside.test',
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/json',
      },
      body: '{}',
    }),
  );

  expect(response.status).toBe(403);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.text()).toBe('');
});

test('assets do not become HTML recovery pages', async () => {
  const { default: authServer } = await import('../src/server');
  const response = await authServer.fetch(
    new Request('https://auth.test/auth-assets/missing.svg', { headers: browser }),
  );

  expect(response.status).toBe(404);
  expect(response.headers.get('content-type') ?? '').not.toContain('text/html');
  expect(await response.text()).toBe('Not Found');
});

test('issuer redirects with queries reach the Worker without rendering native endpoints', () => {
  const routes = config.worker.triggers.map(({ pattern }) => pattern);
  for (const path of ['/login', '/consent', '/device', '/recovery', '/step-up']) {
    expect(routes).toContain('auth.rezics.com' + path + '*');
    expect(classifyAuthRequest(new Request('https://auth.rezics.com' + path + '?state=opaque'), path)).toBe('ui-page');
  }
  expect(routes).not.toContain('auth.rezics.com/*');
});
