import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, within } from 'storybook/test';
import { Avatar, AvatarFallback } from '../shadcn/avatar.tsx';
import { dismissed, settled, withSurface } from '../stories/support.tsx';
import { ContentItem } from './content-item.tsx';
import { ResourcePreview } from './resource-preview.tsx';

const meta = {
  title: 'Overlays/Resource Preview',
  component: ResourcePreview,
  decorators: [withSurface],
  args: {
    title: 'Mira Okabe',
    subtitle: '@mira',
    description: 'I write about field recordings, music and games.',
    visual: (
      <Avatar size="lg" aria-hidden>
        <AvatarFallback>MO</AvatarFallback>
      </Avatar>
    ),
    children: (
      <a className="underline" href="#mira">
        Mira Okabe
      </a>
    ),
  },
} satisfies Meta<typeof ResourcePreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Account: Story = {};

export const RealmDirectory: Story = {
  render: () => {
    const title = 'Field recording club';
    const avatar = (
      <Avatar aria-hidden size="lg">
        <AvatarFallback>FR</AvatarFallback>
      </Avatar>
    );
    return (
      <ul className="max-w-lg">
        <ContentItem
          title={title}
          href="#field-recording"
          visual={avatar}
          linkPreview={{ title, subtitle: 'Realm', description: 'Share the sounds of your city.', visual: avatar }}
          trailing={<a href="#rules">Rules</a>}
        />
      </ul>
    );
  },
};

export const RealmAvatarInteraction: Story = {
  ...RealmDirectory,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: 'Field recording club' });
    const avatar = canvas.getByText('FR').getBoundingClientRect();
    const target = canvasElement.ownerDocument.elementFromPoint(
      avatar.x + avatar.width / 2,
      avatar.y + avatar.height / 2,
    );
    await expect(target?.closest('a')).toBe(link);
    await userEvent.hover(link);
    const card = await settled(await screen.findByRole('tooltip'));
    await expect(card).toHaveTextContent('Share the sounds of your city.');
    await userEvent.unhover(link);
    await dismissed(card);
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'Rules' })).toHaveFocus();
  },
};
