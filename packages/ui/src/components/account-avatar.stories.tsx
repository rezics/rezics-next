import type { Meta, StoryObj } from '@storybook/react-vite';
import { UserRound } from 'lucide-react';
import { AccountAvatar } from './account-avatar';
import { initials } from './avatar-initials';

const meta = {
  title: 'Media/Account Avatar',
  component: AccountAvatar,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Decorative local initials beside an identity the page can already show. Use a person icon when the account has no label. Organizations have square corners.',
      },
    },
  },
  args: { accountId: 'reader-east', children: 'RE' },
} satisfies Meta<typeof AccountAvatar>;
export default meta;

export const AccountIdentities: StoryObj<typeof meta> = {
  render: () => (
    <ul className="grid divide-y">
      {[
        { id: 'reader-east', name: 'Rina Ellis' },
        { id: 'reader-west', name: 'Rafael Evans' },
        { id: 'mei', name: '林梅' },
        { id: 'circle', name: 'Field Notes Circle', organization: true },
        { id: '58b9c810-e071-4d2f-a876-f77005630104', name: '' },
      ].map(({ id, name, organization }) => (
        <li key={id} className="flex items-center gap-3 py-3">
          <AccountAvatar accountId={id} organization={!!organization}>
            {name ? initials(name) : <UserRound className="size-5" />}
          </AccountAvatar>
          {name || <code className="text-sm">58b9…630104</code>}
        </li>
      ))}
    </ul>
  ),
};
