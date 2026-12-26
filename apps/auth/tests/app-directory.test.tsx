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
  const read = () => loadDirectory({ after: cursor }, new AbortController().signal);
  try {
    expect(await read()).toEqual(valid);
    await render(<AppDirectory source={async () => valid} />);
    const names = [...host.querySelectorAll('h3 a')].map((link) => link.textContent);
    expect(names[0]).toContain(t.personal);
    expect(names[1]).toContain('@' + organization.handle);
    expect(host.querySelector(`[role=listitem] button[aria-label^="${m.auth_owned_copy()}"]`)).toBeNull();
    expect(text()).not.toContain(app.app_id);
    expect(text()).not.toContain(other.app_id);
    expect(host.innerHTML).not.toContain(organization.organization_id);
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

test('when publisher and host also match, every link names the distinct visible app code', async () => {
  const twin = { ...app, app_id: '42f20bf6-74a2-424b-a395-692284d7da70' };
  await render(<AppDirectory source={async () => ({ apps: [app, twin], next: null })} />);
  const rows = [...host.querySelectorAll('[role=listitem]')];
  const codes = rows.map((row) => row.querySelector('button code')?.textContent);
  expect(rows).toHaveLength(2);
  expect(codes[0]).not.toBe(codes[1]);
  for (const [index, item] of [app, twin].entries()) {
    const row = rows[index]!;
    expect(codes[index]).toBeTruthy();
    expect(row.textContent).not.toContain(item.app_id);
    expect(row.querySelector('h3 a')?.getAttribute('href')).toBe('/apps?app_id=' + item.app_id);
    for (const link of row.querySelectorAll('a')) expect(link.textContent).toContain(codes[index]!);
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
    const detail = host.querySelector('[role=listitem] a[href="/apps?app_id=' + app.app_id + '"]');
    expect(detail?.textContent).toContain(app.name);
    const links = [...host.querySelectorAll<HTMLAnchorElement>('[role=listitem] a[href^="http"]')];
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
      source={async (target) => {
        if (!('after' in target)) throw new Error('Unexpected single app read');
        const { after } = target;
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

test('only an exact single app link can start a detail read and a missing listing never starts a scan', async () => {
  const requests: string[] = [];
  const original = globalThis.fetch;
  const query = '?app_id=' + app.app_id;
  globalThis.fetch = (async (path) => {
    requests.push(String(path));
    return Response.json({ apps: [], next: null });
  }) as typeof fetch;
  try {
    for (const invalid of [
      '?app_id=',
      '?app_id=' + app.app_id.toUpperCase(),
      '?app_id=42f20bf6-74a2-524b-a395-602284d7da70',
      query.replace('app_id', 'app%5Fid'),
      query + '&app_id=' + cursor,
      query + '&after=' + cursor,
      '?after=' + cursor,
    ]) {
      await render(<AppDirectory query={invalid} />);
      expect(text()).toContain(t.invalid);
      expect(host.querySelector('a[href="/apps"]')).not.toBeNull();
    }
    expect(requests).toHaveLength(0);
    await render(<AppDirectory query={query} />);
    expect(text()).toContain(t.missing);
    expect(text()).not.toContain(t.empty);
    expect(host.querySelector('a[href^="https:"]')).toBeNull();
    expect(text()).not.toContain(t.copy);
    expect(requests).toEqual(['/connect/apps' + query]);
  } finally {
    globalThis.fetch = original;
  }
});

test('retry stays on the exact app, external links are explicit, and copying only shares the directory URL', async () => {
  const original = globalThis.fetch;
  const query = '?app_id=' + app.app_id;
  const requests: string[] = [];
  const published = { ...app, organization };
  const other = { ...app, app_id: '752d6532-f050-4c59-8a3d-695e2b76409a' };
  const replies = [
    { apps: [other], next: null },
    { apps: [published, other], next: null },
    { apps: [published], next: app.app_id },
    { apps: [published], next: null },
    { apps: [], next: null },
  ];
  const copied: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (value: string) => {
        if (copied.length) throw new Error('Clipboard unavailable');
        copied.push(value);
      },
    },
  });
  globalThis.fetch = (async (path, init) => {
    requests.push(String(path));
    if (init?.credentials !== 'omit' || init.referrerPolicy !== 'no-referrer' || init.redirect !== 'error')
      throw new Error('Unexpected public request');
    return Response.json(replies.shift());
  }) as typeof fetch;
  try {
    await render(<AppDirectory query={query} />);
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(text()).toContain(t.unavailable);
      expect(host.querySelector('a[href^="https:"]')).toBeNull();
      expect(text()).not.toContain(t.copy);
      await click(m.auth_login_retry());
    }
    expect(text()).toContain(app.name);
    expect(text()).toContain('@' + organization.handle);
    expect(text()).toContain(t.visit);
    expect(host.querySelector('a[href="/apps"]')).not.toBeNull();
    for (const url of [app.homepage, app.privacy, app.support]) {
      const link = host.querySelector<HTMLAnchorElement>('a[href="' + url + '"]')!;
      expect(link.textContent).toContain(url);
      expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(link.relList.contains('noreferrer')).toBe(true);
    }
    const canonical = window.location.origin + '/apps' + query;
    expect(copied).toHaveLength(0);
    await click(t.copy);
    expect(copied).toEqual([canonical]);
    expect(text()).toContain(t.copied);
    await click(t.copy);
    expect(text()).toContain(t.copyFailed);
    expect(text()).toContain(canonical);
    expect(text()).not.toContain(t.copied);
    expect(requests).toEqual(Array(4).fill('/connect/apps' + query));
    await render(<AppDirectory query={'?app_id=' + cursor} />);
    expect(requests.at(-1)).toBe('/connect/apps?app_id=' + cursor);
    expect(text()).toContain(t.missing);
    expect(text()).not.toContain(canonical);
    expect(host.querySelector('a[href^="https:"]')).toBeNull();
  } finally {
    globalThis.fetch = original;
  }
});
