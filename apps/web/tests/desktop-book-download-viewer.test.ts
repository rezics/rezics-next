import { expect, test } from 'bun:test';
import type { SessionEnv } from '../src/session/client';
import { SESSION_COOKIE } from '../src/session/cookies';
import { desktopBookDownloadViewer, desktopBookDownloadViewerPath } from '../src/session/desktop-book-download-viewer';

const url = 'https://rezics.test' + desktopBookDownloadViewerPath;
const subject = '01800000-0000-7000-8000-000000000001';
const sessionId = 'A'.repeat(43);

function website(signedIn: () => Promise<unknown>) {
  const sessions = {
    idFromName: (id: string) => {
      expect(id).toBe(sessionId);
      return id;
    },
    get: () => ({ signedIn }),
  } as unknown as SessionEnv['SESSIONS'];
  return {
    AUTH_ISSUER: 'https://auth.rezics.test',
    API_RESOURCE: 'https://kernel.rezics.test',
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: 'test-only',
    WEBSITE_SCOPES: 'openid',
    SESSIONS: sessions,
  };
}

test('projects only the current Website account as private native download authority', async () => {
  const request = new Request(url, { headers: { cookie: `${SESSION_COOKIE}=${sessionId}` } });
  const response = await desktopBookDownloadViewer(
    request,
    website(async () => ({ signedIn: true, subject, csrfToken: 'do-not-project' })),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('x-rezics-book-download-viewer')).toBe('1');
  expect(await response.json()).toEqual({ state: 'signed-in', subject });
});

test('distinguishes confirmed guest and unavailable Website identity', async () => {
  const guest = await desktopBookDownloadViewer(
    new Request(url),
    website(async () => ({ signedIn: false, csrfToken: null })),
  );
  expect(await guest.json()).toEqual({ state: 'signed-out' });
  expect(guest.headers.get('x-rezics-book-download-viewer')).toBe('1');

  const unavailable = await desktopBookDownloadViewer(new Request(url), {});
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.has('x-rezics-book-download-viewer')).toBe(false);

  const unsupported = await desktopBookDownloadViewer(new Request(url, { method: 'POST' }), {});
  expect(unsupported.status).toBe(405);
  expect(unsupported.headers.get('allow')).toBe('GET');

  const operand = await desktopBookDownloadViewer(new Request(url + '?subject=other'), {});
  expect(operand.status).toBe(404);
  expect(operand.headers.has('x-rezics-book-download-viewer')).toBe(false);
});
