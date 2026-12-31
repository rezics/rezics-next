import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import { expect, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { Cover } from './cover.tsx';
import { FeedCard, FeedCardVisual } from './feed-card.tsx';
import { ContentActionMenu } from './content-actions.tsx';

const title = 'The Quiet Harbours Atlas';
const subject = { id: 'harbours', title, types: ['schema:Book'] };
const meta = {
  title: 'Data Display/Feed Card',
  component: FeedCard,
  decorators: [withSurface],
  args: { title, href: '#atlas', titleLang: 'en' },
} satisfies Meta<typeof FeedCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithMatchAndCredit: Story = {
  render: (args) => (
    <ul className="max-w-3xl">
      <FeedCard
        {...args}
        titleContent={
          <>
            The Quiet <mark>Harbours</mark> Atlas
          </>
        }
        visual={
          <FeedCardVisual>
            <Cover subject={subject} {...storyCover(subject.id)} size="fill" frameClassName="rounded-sm" decorative />
          </FeedCardVisual>
        }
        byline={
          <a href="#author" className="underline-offset-4 hover:underline">
            Nao Mizuno
          </a>
        }
        menu={
          <ContentActionMenu
            title="More actions"
            contentTitle={title}
            entries={[
              { type: 'link', label: 'View editions', href: '#editions' },
              { type: 'link', label: 'View sources', href: '#sources' },
            ]}
          />
        }
        metadata={<p>Book · Fiction · 2018</p>}
        preview={<p>A night surveyor discovers that the tide has been quietly redrawing the old city.</p>}
      />
    </ul>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: title });
    link.focus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'Nao Mizuno' })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: /More actions/ })).toHaveFocus();
  },
};
