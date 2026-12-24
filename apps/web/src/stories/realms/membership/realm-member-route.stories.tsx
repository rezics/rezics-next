import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { interfaceRealmId as realmId, interfaceRealmTitle } from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import type { NativeRealmMemberRow, NativeRealmMembersPage } from '../../../community/members/native';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const unavailable = { state: 'unavailable', reason: 'no_mounted_method' } as const;
const members = [
  ['Mina Lee', 'mina'],
  ['Mina Lee', 'mina-books'],
  ['Mizuki 森', null],
  [null, null],
  ['Diego Torres', 'diego'],
  ['Léa Roy', 'lea'],
] as const;

function roster() {
  const previous = globalThis.fetch;
  let recover = true;
  const items = members.map(([name, handle], i): NativeRealmMemberRow => {
    const accountId = `01a1a000-0000-7000-8000-00000000010${i}`;
    const episode = 'membership-' + i;
    return {
      accountId,
      episode,
      membership: 'member',
      displayName: name ?? 'Member',
      identity: name ? { id: accountId, kind: 'actor', state: 'active', handle, displayName: name } : null,
      banState: 'unknown',
      actions: {
        addMember: { state: 'prohibited', reason: 'already_member' },
        ban: unavailable,
        unban: unavailable,
        reviseRole: unavailable,
        removeMember:
          i === 1
            ? {
                state: 'available',
                method: 'DELETE',
                path: `/v1/realms/${realmId}/members/${accountId}`,
                body: { episode },
                expectedStatus: 202,
                outcome: 'Accepted; a membership workflow may still be pending.',
              }
            : unavailable,
      },
    };
  });
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== storyKernelOrigin || !url.pathname.startsWith(`/v1/realms/${realmId}/members`))
      return previous(input, init);
    const request = new Request(input, init);
    if (request.method !== 'GET' || request.headers.get('authorization') !== 'Bearer recorded-story-token')
      return new Response(null, { status: 403 });
    const selected = items.find((item) => item.accountId === url.searchParams.get('accountId')) ?? null;
    if (selected === items[1] && recover) {
      recover = false;
      return new Response(null, { status: 503 });
    }
    return Response.json({
      realmId,
      realmLabel: interfaceRealmTitle,
      pageBound: 20,
      state: 'ready',
      viewer: { accountId: realmSettingsOwnerId, authority: 'story-owner' },
      items,
      next: null,
      selected,
    } satisfies NativeRealmMembersPage);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = previous;
  };
}
const meta = {
  title: 'Realms/Membership/Member roster',
  id: 'pages-community-member-roster',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={`/realms/${realmId}/manage?section=community`}
      prepareFixture={roster}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const InspectMembers: Story = {
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.realm_members_heading() }));
    await expect(
      await view.findByRole('button', { name: m.realm_members_inspect_account({ account: 'mina-books' }) }),
    ).toBeVisible();
  },
};
