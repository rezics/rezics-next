import { expect, test } from 'bun:test';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { AccountHome, AccountHomeView } from '../src/account-home-view';
import { AuthShell } from '../src/frame';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, overwriteGetLocale } from '../src/paraglide/runtime.js';
import { Route } from '../src/routes/index';

test('the account shell and signed-out guide disclose only fixed destinations without reading private identity', async () => {
  const previousFetch = globalThis.fetch;
  const previousLocale = getLocale();
  const website = new URL(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com').origin;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    throw new Error('Unexpected identity read during server rendering');
  }) as typeof fetch;
  try {
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const head = await Route.options.head?.({} as never);
      const shell = renderToString(
        <AuthShell>
          <AccountHome />
        </AuthShell>,
      );
      expect(head?.meta).toContainEqual({ title: m.auth_home_heading() + ' · REZICS' });
      expect(shell).toContain('href="/"');
      expect(shell).toContain('role="status"');
      expect(shell).toContain(Bun.escapeHTML(m.auth_home_identity_loading()));
      expect(shell).not.toContain('href="/login"');

      const guide = renderToStaticMarkup(
        <AccountHomeView state={{ kind: 'signed-out' }} retry={() => {}} retryFocusVersion={0} />,
      );
      const destinations = [...guide.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      expect(destinations.sort()).toEqual([
        '/account/delete',
        '/account/rename',
        '/activity',
        '/apps',
        '/automated/new',
        '/data',
        '/developers',
        '/device',
        '/login',
        '/organizations/new',
        '/privacy-contact',
        '/recovery',
        '/security#applications',
        '/security#authenticator',
        '/security#checkup',
        '/security#connections',
        '/security#devices',
        '/security#email',
        '/security#passkeys',
        '/security#password',
        '/sharing',
        '/signup',
        `${website}/${locale}/accounts`,
        `${website}/${locale}/settings#account`,
        `${website}/${locale}/settings#profile`,
      ]);
      expect(guide).not.toMatch(/<(form|input|button)\b/);
      const preparation = guide.match(/<details\b[^>]*>.*?<\/details>/s)?.[0];
      expect(preparation).toContain(Bun.escapeHTML(m.auth_home_selection_heading()));
      for (const notice of [
        m.auth_home_selection_description(),
        m.auth_home_members_description(),
        m.auth_home_organization_delete_description(),
        m.auth_home_transfer_description(),
        m.auth_home_opening_description(),
      ]) {
        expect(preparation).toContain(Bun.escapeHTML(notice));
      }
      for (const notice of [
        m.auth_home_delete_description(),
        m.auth_home_organization_description(),
        m.auth_home_automated_description(),
      ]) {
        expect(guide).toContain(Bun.escapeHTML(notice));
      }
    }
    expect(requests).toBe(0);
  } finally {
    globalThis.fetch = previousFetch;
    overwriteGetLocale(() => previousLocale);
  }
});
