import type { Meta, StoryObj } from '@storybook/react-vite';
import { UserRound } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '../shadcn/button';
import { AccountAvatar } from './account-avatar';
import { initials } from './avatar-initials';
import { shortenIdentifier } from './short-identifier';

const east = '01a17a3a-20f5-72aa-9f14-f4cc56678188';

const meta = {
  title: 'Media/Account Avatar',
  component: AccountAvatar,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Decorative portraits accompany visible identity text. Keep the handle for namesakes and use an icon when no label is available. Organizations have rounded square marks.',
      },
    },
  },
  args: { accountId: east, children: 'RR' },
} satisfies Meta<typeof AccountAvatar>;
export default meta;

export const AccountIdentities: StoryObj<typeof meta> = {
  render: () => (
    <ul className="grid divide-y">
      {[
        { id: east, name: 'Rae Reader', handle: 'rae_east' },
        { id: '01a17a3a-20f5-72aa-9f14-f4cc56678189', name: 'Rae Reader', handle: 'rae_west' },
        { id: 'mei', name: '林梅', handle: 'mei' },
        { id: 'circle', name: 'Field Notes Circle', handle: 'fieldnotes', organization: true },
        { id: '58b9c810-e071-4d2f-a876-f77005630104', name: '' },
        { id: null, name: '' },
      ].map(({ id, name, handle, organization }) => (
        <li key={id ?? 'unknown'} className="flex items-center gap-3 py-3">
          <AccountAvatar accountId={id} organization={!!organization}>
            {name ? initials(name) : <UserRound className="size-5" />}
          </AccountAvatar>
          <div>
            <bdi className="font-medium">
              {name || (id ? <code className="text-sm">{shortenIdentifier(id)}</code> : 'Community member')}
            </bdi>
            {handle && <p className="text-muted-foreground text-sm">@{handle}</p>}
          </div>
        </li>
      ))}
    </ul>
  ),
};

const portrait = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#214365" d="M0 0h64v64H0z"/><circle fill="#f9de91" cx="39" cy="24" r="13"/><path fill="#1d7368" d="M0 42 16 23 55 64H0z"/><path fill="#76c3a8" d="M12 64 49 26 64 40V64z"/></svg>',
)}`;
const images = { Portrait: portrait, 'Image error': 'data:image/png;base64,AAAA', 'No image': undefined };

function ImageExample() {
  const [selected, select] = useState<keyof typeof images>('Portrait');
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-2">
        <AccountAvatar accountId={east} size="sm" src={images[selected]}>
          {initials('Rae Reader')}
        </AccountAvatar>
        <p className="text-sm font-medium">
          Rae Reader <span className="font-normal text-muted-foreground">@rae_east</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(images) as (keyof typeof images)[]).map((option) => (
          <Button
            key={option}
            size="sm"
            variant={selected === option ? 'default' : 'outline'}
            aria-pressed={selected === option}
            onClick={() => select(option)}
          >
            {option}
          </Button>
        ))}
      </div>
    </div>
  );
}

export const ImageRecovery: StoryObj<typeof meta> = {
  render: () => <ImageExample />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const select = (name: string) => userEvent.click(view.getByRole('button', { name }));
    const ready = () => waitFor(() => expect(canvasElement.querySelector('img')).toBeVisible());
    await ready();
    await select('No image');
    const fallback = await view.findByText('RR');
    const tone = getComputedStyle(fallback).backgroundColor;
    await select('Portrait');
    await ready();
    await select('Image error');
    await expect(getComputedStyle(await view.findByText('RR')).backgroundColor).toBe(tone);
    await select('Portrait');
    await ready();
  },
};
