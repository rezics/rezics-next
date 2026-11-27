import { expect, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SpaceFollowSection } from '../src/community/space-follow-section';
import { m } from '../src/paraglide/messages.js';

const Follow = ({ targetId }: { targetId: string }) => <span data-follow-target={targetId} />;
const common = {
  targetId: 'native-space-id',
  Follow,
  locale: 'en',
  returnTo: '/en/realms/native-realm-id',
  showsRealm: true,
};

test('the Realm presentation describes the carrying Space follow and its filtered management route', () => {
  const html = renderToStaticMarkup(<SpaceFollowSection {...common} session="signed-in" />);
  expect(html).toContain('data-follow-target="native-space-id"');
  expect(html).not.toContain('data-follow-target="native-realm-id"');
  expect(html).toContain('/en/library/following?kind=space');
  expect(html).toContain(m.shell_manage_following());
  expect(html).toMatch(/aria-describedby="([^"]+)".*?<p id="\1"/s);
});

test('signed-out readers sign in with the actual return destination, not the Space id', () => {
  const html = renderToStaticMarkup(<SpaceFollowSection {...common} session="signed-out" />);
  expect(html).toContain('/auth/sign-in?return_to=%2Fen%2Frealms%2Fnative-realm-id');
  expect(html).toContain(m.search_space_sign_in());
  expect(html).not.toContain('data-follow-target');
  expect(html).not.toContain('/library/following');
});

test.each([
  ['unknown', m.library_follow_loading],
  ['unavailable', m.library_follow_unavailable],
] as const)('an %s session explains why Space follow is not actionable', (session, label) => {
  const html = renderToStaticMarkup(<SpaceFollowSection {...common} session={session} />);
  expect(html).toContain('role="status"');
  expect(html).toContain(label());
  expect(html).not.toContain('data-follow-target');
  expect(html).not.toContain('/auth/sign-in');
  expect(html).not.toContain('/library/following');
});

test('an unavailable session can reload the exact current Realm page without following', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: `https://site.test${common.returnTo}?cursor=next#realm-boards-heading` });
  const globals = {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const initial = window.location.href;
  const reload = spyOn(window.location, 'reload').mockImplementation(() => {});
  const { createRoot } = await import('react-dom/client');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    await act(async () => root.render(<SpaceFollowSection {...common} session="unknown" />));
    expect(host.querySelector('button')).toBeNull();
    await act(async () => root.render(<SpaceFollowSection {...common} session="unavailable" />));
    expect(host.querySelector('[data-follow-target]')).toBeNull();
    const retry = host.querySelector('button');
    expect(retry?.textContent).toBe(m.shell_client_reload());
    expect(reload).not.toHaveBeenCalled();
    await act(async () => retry!.click());
    expect(reload).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe(initial);
  } finally {
    await act(async () => root.unmount());
    reload.mockRestore();
    await window.happyDOM.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
