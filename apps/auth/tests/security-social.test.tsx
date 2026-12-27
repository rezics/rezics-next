import { expect, test } from 'bun:test';
import { button, creationFixture, flush, mountPage } from './creation-page-fixture';
import { SecuritySocial } from '../src/security-social';
import { m } from '../src/paraglide/messages.js';
import { startSocial } from '../src/social';

creationFixture();

test('a link return cannot bind a replacement viewer and a disabled link remains removable by its owner', async () => {
  const writes: Array<{ path: string; body: unknown }> = [];
  let linked = true;
  globalThis.fetch = (async (path, init) => {
    if (path === '/signin/social/providers') return Response.json({ providers: [] });
    if (path === '/signin/social/links')
      return Response.json({ account_id: 'next', providers: linked ? ['github'] : [] });
    writes.push({ path: String(path), body: JSON.parse(String(init?.body)) });
    if (path === '/signin/social/start') return Response.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth' });
    if (path === '/signin/social/unlink') {
      linked = false;
      return Response.json({ unlinked: 'github' });
    }
    return Response.json({ linked: 'google' });
  }) as typeof fetch;
  expect(
    await startSocial(
      { action: 'link', accountId: 'previous', provider: 'google', query: '?client_id=old' },
      () => true,
    ),
  ).toEqual({ url: 'https://accounts.google.com/o/oauth2/v2/auth' });
  expect(writes[0]?.body).toMatchObject({ reviewed_account_id: 'previous', provider: 'google' });
  window.history.replaceState(null, '', '/security?social=link');
  const { host } = await mountPage(
    <SecuritySocial
      accountId="next"
      email="next@example.test"
      protectedAccount={false}
      disabled={false}
      begin={() => ({ signal: new AbortController().signal, isCurrent: () => true, finish: () => {} })}
      navigate={() => {}}
      visibility={() => {}}
      refreshSessions={async () => {}}
    />,
  );
  expect(host.textContent).toContain(m.auth_social_denied());
  expect(host.querySelector('a')).toBeNull();
  const label = m.auth_social_unlink({ provider: 'GitHub' });
  await flush(() => button(host, label)!.click());
  const dialog = host.querySelector<HTMLElement>('[role=dialog]')!;
  expect(dialog.textContent).toContain('next@example.test');
  expect(writes).toHaveLength(1);
  await flush(() => button(dialog, label)!.click());
  expect(writes.slice(1)).toEqual([
    { path: '/signin/social/unlink', body: { provider: 'github', reviewed_account_id: 'next' } },
  ]);
  expect(button(host, label)).toBeUndefined();
  expect(button(host, m.auth_social_link({ provider: 'GitHub' }))).toBeUndefined();
});
