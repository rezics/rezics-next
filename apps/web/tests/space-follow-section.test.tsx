import { expect, test } from 'bun:test';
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
  const html = renderToStaticMarkup(<SpaceFollowSection {...common} signedOut={false} canManage />);
  expect(html).toContain('data-follow-target="native-space-id"');
  expect(html).not.toContain('data-follow-target="native-realm-id"');
  expect(html).toContain('/en/library/following?kind=space');
  expect(html).toContain(m.shell_manage_following());
  expect(html).toMatch(/aria-describedby="([^"]+)".*?<p id="\1"/s);
});

test('signed-out readers sign in with the actual return destination, not the Space id', () => {
  const html = renderToStaticMarkup(<SpaceFollowSection {...common} signedOut canManage={false} />);
  expect(html).toContain('/auth/sign-in?return_to=%2Fen%2Frealms%2Fnative-realm-id');
  expect(html).not.toContain('data-follow-target');
  expect(html).not.toContain('/library/following');
});
