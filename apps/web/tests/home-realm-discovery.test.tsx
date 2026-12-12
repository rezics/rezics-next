import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { HomePublicOwnerActions, HomePublicOwnerContext } from '../src/features/feed/home-public-owner/view';
import { homeFeedDestination } from '../src/features/pages/home-feed-destination';
import type { FeedItem } from '../src/features/pages/home-feed-read';

const item = (id: string, address: string | null): Extract<FeedItem, { summary: { address: string | null } }> => ({
  id: `discovery:community:${id}`,
  source: 'discovery',
  occurredAt: null,
  key: { owner: 'community', kind: 'realm', route: 0, id },
  summary: { id, title: 'Reading room', address, summary: 'Notes on books.' },
  destination: { kind: 'realm', id, title: 'Reading room', address },
});

test('Home opens the same Realm by admitted address or identity and rejects changed discovery data', () => {
  const id = '00000000-0000-7000-8000-000000000011';
  const current = item(id, 'reading-room');
  const unnamed = item(id, null);
  expect(homeFeedDestination(current, 'en')).toBe('/en/realms/by-address/reading-room');
  expect(homeFeedDestination(unnamed, 'en')).toBe(`/en/realms/${id}`);
  const changed = { ...current, destination: { ...current.destination, address: 'changed' } };
  expect(homeFeedDestination(changed, 'en')).toBeUndefined();
  expect(renderToStaticMarkup(<HomePublicOwnerActions item={changed} locale="en" signedIn />)).toBe('');
  const html = renderToStaticMarkup(
    <>
      <HomePublicOwnerContext item={current} locale="en" />
      <HomePublicOwnerActions item={unnamed} locale="en" signedIn={false} />
    </>,
  );
  expect(html).toContain('data-home-public-owner-context="realm"');
  expect(html).toContain('data-home-realm-address="reading-room"');
  expect(html).toContain(`href="/en/realms/${id}"`);
  expect(html).toContain(m.rw_home_visit_realm({}, { locale: 'en' }));
  expect(html).toContain('Reading room');
  expect(html).not.toContain('data-slot="follow-control"');
});
