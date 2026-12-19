import { click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { loadDirectory, type DirectoryPage } from '../src/app-directory';
import { appDirectoryMessages } from '../src/app-directory-messages';
import { AppDirectory } from '../src/app-directory-view';

mountedSuite();

const t = appDirectoryMessages('en');
const cursor = '10d2585f-30ec-41f5-9280-b3124ab79ed5';
const organization = { organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab', handle: 'reader-studio' };
const app = {
  app_id: '42f20bf6-74a2-424b-a395-602284d7da70',
  organization: null,
  name: 'Reading companion',
  platform: 'web',
  homepage: 'https://reader.example.com/',
  privacy: 'https://reader.example.com/privacy',
  support: 'https://reader.example.com/support',
} as const;

test('the scan keeps identically named apps distinct and refuses duplicate products or a stalled cursor', async () => {
  const original = globalThis.fetch;
  const other = { ...app, app_id: '752d6532-f050-4c59-8a3d-695e2b76409a', organization };
  const valid = { apps: [app, other], next: other.app_id };
  let page: unknown = valid;
  globalThis.fetch = (async () => Response.json(page)) as typeof fetch;
  const read = () => loadDirectory(cursor, new AbortController().signal);
  try {
    expect(await read()).toEqual(valid);
    for (const invalid of [
      undefined,
      { ...organization, handle: '../settings' },
      { ...organization, email: 'person@example.test' },
    ]) {
      page = { apps: [app, { ...other, organization: invalid }], next: null };
      expect(await read()).toBe('unavailable');
    }
    page = { apps: [app, { ...app, platform: 'mobile' }], next: null };
    expect(await read()).toBe('unavailable');
    page = { apps: [], next: cursor };
    expect(await read()).toBe('unavailable');
  } finally {
    globalThis.fetch = original;
  }
});

test('a visitor can cross a filtered page and retry a rejected listing without sharing credentials or a referrer', async () => {
  const original = globalThis.fetch;
  const requests: {
    path: string;
    credentials: RequestCredentials | undefined;
    referrerPolicy: ReferrerPolicy | undefined;
  }[] = [];
  const filtered = { apps: [], next: cursor };
  const replies = [
    filtered,
    { apps: [{ ...app, support: 'https://other.example.com/support' }], next: null },
    { apps: [{ ...app, organization }], next: null },
    filtered,
  ];
  globalThis.fetch = (async (path, init) => {
    requests.push({ path: String(path), credentials: init?.credentials, referrerPolicy: init?.referrerPolicy });
    return Response.json(replies.shift());
  }) as typeof fetch;
  try {
    await render(<AppDirectory />);
    expect(text()).toContain(t.emptyPage);
    expect(text()).not.toContain(t.empty);
    await click(m.auth_inventory_next());
    expect(text()).toContain(t.unavailable);
    expect(host.querySelector('a[href^="https:"]')).toBeNull();
    await click(m.auth_login_retry());
    expect(document.activeElement).toBe(host.querySelector('h2'));
    expect(document.activeElement?.textContent).toContain(t.page(2));
    expect(text()).toContain(app.name);
    expect(text()).toContain('reader.example.com');
    const website = new URL(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com').origin;
    const publisher = website + '/en/@reader-studio';
    const links = [...host.querySelectorAll<HTMLAnchorElement>('[role=listitem] a')];
    expect(links.map((link) => link.href).sort()).toEqual([app.homepage, app.privacy, app.support, publisher].sort());
    expect(links.find((link) => link.href === publisher)?.textContent).toContain('@reader-studio');
    expect(host.innerHTML).not.toContain(organization.organization_id);
    for (const link of links) {
      expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(link.relList.contains('noreferrer')).toBe(true);
    }
    await click(m.auth_inventory_previous());
    expect(text()).toContain(t.emptyPage);
    expect(text()).not.toContain(app.name);
    const start = { path: '/connect/apps', credentials: 'omit', referrerPolicy: 'no-referrer' };
    const next = { ...start, path: '/connect/apps?after=' + cursor };
    expect(requests).toEqual([start, next, next, start]);
  } finally {
    globalThis.fetch = original;
  }
});

test('returning from an external visit rechecks the visible page and ignores a late page with a withdrawn link', async () => {
  const first = { apps: [app], next: app.app_id };
  const pending = Promise.withResolvers<DirectoryPage>();
  const requests: (string | null)[] = [];
  await render(
    <AppDirectory
      source={async (after) => {
        requests.push(after);
        if (requests.length === 1) return first;
        if (after) return pending.promise;
        return { apps: [], next: null };
      }}
    />,
  );
  await click(m.auth_inventory_next());
  expect(host.querySelector('a[href="' + app.homepage + '"]')).not.toBeNull();
  expect(host.querySelector('[role=progressbar]')).not.toBeNull();
  await tick(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
  expect(host.querySelector('a[href^="https:"]')).toBeNull();
  const show = new Event('pageshow');
  Object.defineProperty(show, 'persisted', { value: true });
  await tick(() => {
    window.dispatchEvent(show);
  });
  await tick(() =>
    pending.resolve({
      apps: [{ ...app, app_id: '752d6532-f050-4c59-8a3d-695e2b76409a' }],
      next: null,
    }),
  );
  expect(requests).toEqual([null, app.app_id, null]);
  expect(text()).toContain(t.empty);
  expect(host.querySelector('a[href^="https:"]')).toBeNull();
});
