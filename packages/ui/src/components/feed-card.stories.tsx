import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import { expect, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { Cover } from './cover.tsx';
import { FeedCard, FeedCardVisual } from './feed-card.tsx';
import { ContentActionMenu } from './content-actions.tsx';
import { BookPlus } from 'lucide-react';
import { Badge } from '../shadcn/badge.tsx';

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
            The Quiet <mark className="rounded-xs bg-destination/10 font-semibold text-foreground">Harbours</mark> Atlas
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
        metadata={args.metadata ?? <p>Book · Fiction · 2018</p>}
        preview={
          args.preview ?? <p>A night surveyor discovers that the tide has been quietly redrawing the old city.</p>
        }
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

export const BookResult: Story = {
  ...WithMatchAndCredit,
  args: {
    layout: 'book',
    headerAction: (
      <a
        href="#shelf"
        aria-label="Add The Quiet Harbours Atlas to your shelf"
        className="ui-touch-target inline-flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
      >
        <BookPlus aria-hidden className="size-4" />
      </a>
    ),
    metadata: (
      <div className="flex w-full items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Fiction · 81K words</span>
        <Badge variant="secondary" className="rounded-sm font-normal">
          Mystery
        </Badge>
      </div>
    ),
    preview: (
      <p className="line-clamp-2 text-sm leading-normal text-muted-foreground">
        Each morning, the night surveyor finds one more street missing from the harbour map. When the tide takes the
        road to her own house, she starts drawing it back.
      </p>
    ),
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    canvas.getByRole('link', { name: title }).focus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: /to your shelf/ })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: /More actions/ })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'Nao Mizuno' })).toHaveFocus();
  },
};
