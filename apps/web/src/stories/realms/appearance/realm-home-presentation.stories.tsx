import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { useQuery } from '@tanstack/react-query';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { RealmHomeHeader } from '../../../community/realm-home-header';
import { PresencePreview } from '../../../presence';
import { RealmPresence } from '../../../presence/indicators';
import { RealmMembership } from '../../../community/realm-membership';
import { loadRealmPage } from '../../../community/realm-page-model';
import { RealmPage } from '../../../session/community-application';
import type { RealmClaimAdapter } from '../../../community/realm-claim';
import { readRealmClaim, writeRealmClaim } from '../../../community/realm-claim-native';
import { isNotFound } from '@tanstack/react-router';
import { NotFoundPage } from '../../../shell/route-state';
import {
  appearanceAddress,
  appearancePath,
  available,
  appearanceRecording,
  configured,
} from '../../../kernel/fake/community';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { peopleControl } from '../../support/presence';
import { PatternStory } from '../../page';

type SourceState =
  | 'available'
  | 'no-images'
  | 'optional-unavailable'
  | 'unavailable'
  | 'denied'
  | 'orphan-readable'
  | 'orphan-protected-denied'
  | 'orphan-removed'
  | 'orphan-optional-unavailable';
type NativeRealm = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['realms']>['get']>>['data']>['realm'];

function Home({ state }: { state: SourceState }) {
  const orphan = state.startsWith('orphan-');
  const query = useQuery({
    queryKey: ['realm-home-pattern', state],
    retry: false,
    queryFn: async () => {
      const snapshot =
        state === 'no-images'
          ? configured
          : state === 'optional-unavailable' || state === 'orphan-optional-unavailable'
            ? {
                ...available,
                avatar: {
                  state: state === 'orphan-optional-unavailable' ? 'none' : 'unavailable',
                  value: null,
                } as const,
                banner: { state: 'unavailable', value: null } as const,
                rules: { state: 'unavailable', value: null } as const,
              }
            : available;
      const client = createKernelClient('https://kernel.story', {
        fetch: (async (input, init) => {
          const request = new Request(input, init);
          const path = new URL(request.url).pathname;
          const response = await appearanceRecording(request, snapshot);
          if (!response) throw new Error(`Unexpected Realm request: ${path}`);
          if (path === `/v1/realms/${available.realmId}/home`) {
            if (state === 'denied' || state === 'orphan-protected-denied' || state === 'orphan-removed')
              return Response.json({ code: 'not_found' }, { status: 404 });
            if (orphan)
              response.realm = {
                ...(response.realm as NativeRealm),
                ownershipState: 'orphaned',
                orphanedAt: '2026-09-01T00:00:00.000Z',
                claimEligibleAt: '2026-10-01T00:00:00.000Z',
                governanceReadOnly: true,
              } satisfies NativeRealm;
          }
          const { status, ...body } = response;
          return Response.json(body, { status });
        }) as typeof fetch,
      });
      const request = new Request(`https://site.story${appearancePath}`);
      const page = await loadRealmPage(client, request, {}, { address: appearanceAddress }, 'anonymous');
      // The existing claim consumer reads these same native responses; it adds no constructed admission.
      const claimAdapter: RealmClaimAdapter = {
        read: (realmId) => readRealmClaim(client, request, {}, { realmId, credentialMode: 'anonymous' }),
        request: (input) => writeRealmClaim(client, request, {}, input),
      };
      return { page, claimAdapter };
    },
  });
  if (isNotFound(query.error)) return <NotFoundPage />;
  if (!query.data) return <p role="status">{m.realm_shelf_unavailable()}</p>;
  if (orphan) return <RealmPage page={query.data.page} realmClaimAdapter={query.data.claimAdapter} />;
  const realm =
    state === 'unavailable'
      ? { ...query.data.page.realm, presentation: { state: 'unavailable', value: null } as const }
      : query.data.page.realm;
  return (
    <RealmHomeHeader
      realm={realm}
      presence={<RealmPresence realmId={realm.id} />}
      participation={<RealmMembership realm={realm} returnTo={`/${getLocale()}${appearancePath}`} />}
    />
  );
}

const meta = {
  title: 'Realms/Appearance/Home Content',
  id: 'patterns-community-realm-home-presentation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const example = (state: SourceState) => (
  <PatternStory path={appearancePath}>
    <div className="mx-auto max-w-5xl p-4 sm:p-8">
      <Home state={state} />
    </div>
  </PatternStory>
);

export const Available: Story = { render: () => example('available') };
export const ActiveHere: StoryObj<{ active: number }> = {
  args: { active: 16 },
  argTypes: { active: { ...peopleControl, description: 'Accounts active in this Realm.' } },
  render: ({ active }) => (
    <PresencePreview
      entries={[{ topic: { kind: 'realm.active', realmId: available.realmId }, value: { users: [], count: active } }]}
    >
      {example('available')}
    </PresencePreview>
  ),
};
export const WithoutImages: Story = { render: () => example('no-images') };
export const OptionalUnavailable: Story = { render: () => example('optional-unavailable') };
export const SourceUnavailable: Story = { render: () => example('unavailable') };
export const CurrentDenied: Story = { render: () => example('denied') };

export const OrphanReadable: Story = {
  render: () => example('orphan-readable'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { name: available.title, level: 1 })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_join() })).not.toBeInTheDocument();
    await expect(view.queryByRole('link', { name: m.realm_join() })).not.toBeInTheDocument();
    await expect(view.queryByText(m.realm_setup_entry())).not.toBeInTheDocument();
    await expect(view.queryByText(m.realm_appearance_heading())).not.toBeInTheDocument();
  },
};
export const OrphanProtectedDenied: Story = { render: () => example('orphan-protected-denied') };
export const OrphanRemoved: Story = { render: () => example('orphan-removed') };
export const OrphanOptionalUnavailable: Story = {
  render: () => example('orphan-optional-unavailable'),
};
