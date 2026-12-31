import { visitedPageName } from '../../../support/visited-page-name';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  RealmDiscoverySection,
  type RealmDiscoveryEntry,
  type RealmDiscoveryState,
} from '../../../../community/realm-discovery';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { DiscoveryFixture, discoveryRealm } from './fixtures';

const meta = {
  title: 'Discover/Search/Realm Discovery Results',
  id: 'patterns-community-realm-discovery',
  component: RealmDiscoverySection,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RealmDiscoverySection>;
export default meta;
type Story = StoryObj;

export const Available: Story = {
  render: () => <DiscoveryFixture />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('link', { name: discoveryRealm.name })).toHaveAttribute(
      'href',
      expect.stringContaining(`/realms/${discoveryRealm.realmId}`),
    );
    await expect(view.getByText(discoveryRealm.description)).toBeVisible();
  },
};
const composedAvatarRealm: RealmDiscoveryEntry = {
  ...discoveryRealm,
  name: 'Community gardeners',
  description: 'Share local growing advice and seasonal harvests.',
  avatar: {
    id: '0192f3a0-6c1e-7b2a-a003-000000000001',
    containerId: discoveryRealm.realmId,
    digest: 'b'.repeat(64),
    width: 320,
    height: 240,
    variants: [
      { format: 'avif', width: 96, height: 72 },
      { format: 'webp', width: 160, height: 120 },
    ],
    placeholder: { thumbhash: 'authored-placeholder', color: '#c7d9c1' },
    focalPoint: { x: 0.25, y: 0.75 },
    credit: {
      rightsHolder: 'Community contributor',
      via: { name: 'Commons source', url: 'https://commons.wikimedia.org/wiki/File:Garden.jpg' },
      license: 'CC BY-SA 4.0',
      obligations: ['cc:Attribution', 'cc:ShareAlike'],
    },
  },
};
const initialsRealm: RealmDiscoveryEntry = {
  ...discoveryRealm,
  realmId: '0192f3a0-6c1e-7b2a-a004-000000000001',

  name: 'Open Gardeners',
  description: '',
  avatar: null,
};
const composedRealms = [composedAvatarRealm, initialsRealm] as const;

export const Membership: Story = {
  name: 'Joining a listed Realm',
  render: () => (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <RealmDiscoverySection
        sort="all"
        locale={getLocale()}
        state={{
          kind: 'ready',
          realms: [
            {
              ...initialsRealm,
              name: 'Harbour Translators',
              address: 'harbour-translations',
              visibility: 'protected',
              joinPolicy: 'approval_required',
            },
            { ...composedAvatarRealm, name: 'Community gardeners', address: 'gardens', avatar: null },
            {
              ...initialsRealm,
              realmId: '0192f3a0-6c1e-7b2a-a004-000000000002',
              name: 'Book restorers',
              visibility: 'protected',
              joinPolicy: 'invite_only',
            },
            {
              ...initialsRealm,
              realmId: '0192f3a0-6c1e-7b2a-a004-000000000003',
              name: 'Local history group',
              visibility: 'protected',
              joinPolicy: 'closed',
            },
          ],
          next: null,
        }}
      />
    </div>
  ),
};

function ComposedRowsFixture() {
  const [state, setState] = useState<RealmDiscoveryState>({
    kind: 'ready',
    realms: composedRealms,
    next: 'story-continuation',
  });
  return (
    <div className="mx-auto w-full max-w-xl p-4 sm:p-6">
      <RealmDiscoverySection
        sort="popular"
        state={state}
        locale={getLocale()}
        onNext={() => setState({ kind: 'unavailable' })}
        onRetry={() => setState({ kind: 'ready', realms: composedRealms, next: null })}
      />
    </div>
  );
}

export const ComposedRows: Story = {
  name: 'Recover After Continuation',
  render: () => <ComposedRowsFixture />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const primary = await view.findByRole('link', { name: composedAvatarRealm.name });
    await expect(primary).toHaveAttribute('href', expect.stringContaining(`/realms/${composedAvatarRealm.realmId}`));
    await expect(view.getByText(composedAvatarRealm.description)).toBeVisible();
    await expect(view.queryByRole('link', { name: 'Commons source' })).toBeNull();
    await expect(canvasElement).not.toHaveTextContent('Community contributor');
    await expect(canvasElement.querySelector('[data-slot="realm-discovery-initials"]')).toHaveTextContent('OG');
    await expect(await view.findByRole('link', { name: initialsRealm.name })).toBeVisible();

    await userEvent.click(view.getByRole('button', { name: visitedPageName('next') }));
    await expect(await view.findByText(m.realm_discovery_unavailable())).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.realm_discovery_retry() }));
    await expect(await view.findByRole('link', { name: composedAvatarRealm.name })).toBeVisible();
    await expect(view.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  },
};
export const Sparse: Story = {
  name: 'Continue From a Sparse Page',
  render: () => <DiscoveryFixture variant="sparse" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await expect(view.queryByRole('link')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: visitedPageName('next') }));
    await expect(await view.findByText(discoveryRealm.name)).toBeVisible();
    await expect(view.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  },
};
export const Empty: Story = { render: () => <DiscoveryFixture variant="empty" /> };
export const Loading: Story = { render: () => <DiscoveryFixture variant="loading" /> };
export const Unavailable: Story = {
  name: 'Retry Unavailable Results',
  render: () => <DiscoveryFixture variant="unavailable" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.realm_discovery_unavailable())).toBeVisible();
    await expect(view.queryByRole('link')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.realm_discovery_retry() }));
    await expect(await view.findByText(discoveryRealm.name)).toBeVisible();
    await expect(view.queryByText(m.realm_discovery_unavailable())).toBeNull();
    await expect(view.queryByText(m.realm_discovery_empty())).toBeNull();
  },
};
export const Closed: Story = {
  render: () => <DiscoveryFixture variant="closed" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.realm_discovery_closed())).toBeVisible();
    await expect(view.queryByRole('link')).toBeNull();
    await expect(view.queryByRole('button')).toBeNull();
  },
};
