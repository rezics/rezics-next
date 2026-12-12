import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PostImageGallery } from '../../../threads/post-image-gallery';
import { HomeFeedActions, HomeFeedHeader } from '../../../features/feed/home-feed-actions';
import { FeedResults } from '../../../features/feed/feed-results';
import { homeFeedItemPresentation } from '../../../features/feed/home-feed-item';
import { preparedFeedCardReading } from '../../../kernel/fake/feed-card-reading';
import { getLocale } from '../../../paraglide/runtime.js';
import { Button } from '@rezics/ui/shadcn/button';

function Reading({ long = false }: { long?: boolean }) {
  const [retired, setRetired] = useState(false);
  const items = retired ? [] : preparedFeedCardReading(long);
  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-8">
      <h1 className="text-2xl font-semibold">Prepared mixed-feed reading</h1>
      <p className="my-3 text-sm text-muted-foreground">
        Prepared native-shaped examples. Not native eligibility or coverage evidence.
      </p>
      <Button type="button" className="mb-4" variant="outline" size="sm" onClick={() => setRetired(!retired)}>
        {retired ? 'Restore prepared source' : 'Retire prepared source'}
      </Button>
      <FeedResults
        regionLabel="Prepared feed"
        itemHeadingLevel={2}
        listAs="ol"
        result={{ state: 'ready', items, hasNext: false, availability: { state: 'complete' } }}
        messages={{
          loading: 'Loading',
          partial: 'Partial',
          empty: 'Prepared source retired',
          sparse: 'No rows',
          retry: 'Retry',
          restart: 'Restart',
          failure: {
            request: 'Invalid',
            auth: 'Sign in',
            denied: 'Denied',
            closed: 'Closed',
            cursor: 'Expired',
            deadline: 'Timeout',
            unavailable: 'Unavailable',
          },
        }}
        getItemKey={(item) => item.id}
        itemPresentation={(item) => {
          const presentation = homeFeedItemPresentation(item, getLocale());
          return {
            ...presentation,
            context: (
              <HomeFeedHeader item={item} locale={getLocale()} signedIn={false}>
                {presentation.context}
              </HomeFeedHeader>
            ),
            actions: <HomeFeedActions item={item} locale={getLocale()} signedIn={false} />,
          };
        }}
      />
    </main>
  );
}

const meta = {
  title: 'Feeds/Items/Content Cards',
  id: 'patterns-feed-card-reading',
  component: Reading,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Reading>;
export default meta;
type Story = StoryObj<typeof meta>;

const journey: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByRole('listitem')).toHaveLength(8);
  const work = canvas.getAllByRole('listitem')[0]!;
  const links = within(work).getAllByRole('link');
  links[0]!.focus();
  await userEvent.tab();
  await expect(links[1]).toHaveFocus();
  await userEvent.tab();
  await expect(work.querySelector('[data-slot="feed-card-menu"] button')).toHaveFocus();
  const discussion = canvas.getAllByRole('listitem')[1]!;
  const discussionLinks = within(discussion).getAllByRole('link');
  discussionLinks[0]!.focus();
  await userEvent.tab();
  await expect(discussionLinks[1]).toHaveFocus();
  await expect(discussionLinks[1]).toHaveAttribute('href', `/${getLocale()}/@prepared_reader`);
  await userEvent.tab();
  await expect(discussion.querySelector('[data-slot="feed-card-menu"] button')).toHaveFocus();
  await expect(discussion.querySelector('[data-slot="feed-action-bar"] [data-slot="feed-save"]')).toBeVisible();
  await expect(canvasElement.querySelector('a[href*="/library/progress"]')).toBeNull();
  await expect(canvasElement.querySelector('a a, a button, button a')).toBeNull();
  await expect(canvasElement.querySelector('[data-feed-card-reviewed-subject] a')).toHaveAttribute(
    'href',
    expect.stringContaining('/subjects/'),
  );
  await expect(canvasElement.querySelector('[data-feed-card-kind="realm"]')).toBeVisible();
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  await userEvent.click(canvas.getByRole('button', { name: 'Retire prepared source' }));
  await expect(canvas.queryAllByRole('listitem')).toHaveLength(0);
  await expect(canvas.queryAllByRole('link')).toHaveLength(0);
  await userEvent.click(canvas.getByRole('button', { name: 'Restore prepared source' }));
  await expect(canvas.getAllByRole('listitem')).toHaveLength(8);
};

export const MixedCards: Story = {};

export const ReadingJourney: Story = { tags: ['interaction'], play: journey };

export const LongKeyboard: Story = { args: { long: true }, tags: ['interaction'], play: journey };

export const PhotoLayouts: Story = {
  render: () => {
    const photos = [11, 12, 13, 10, 11].map((n, index) => {
      const width = n === 10 ? 320 : 960;
      const height = n === 10 ? 320 : 640;
      return {
        alt: `Field notes ${index + 1}`,
        image: {
          id: `0193e100-0000-7000-8000-0000000000${n}`,
          containerId: 'prepared',
          digest: '0'.repeat(64),
          width,
          height,
          variants: [{ format: 'webp' as const, width, height }],
          placeholder: null,
          focalPoint: null,
          credit: null,
        },
      };
    });
    return (
      <main className="mx-auto grid max-w-5xl gap-5 p-4 sm:grid-cols-2">
        {[1, 2, 3, 4, 5].map((count) => (
          <PostImageGallery
            key={count}
            images={photos.slice(0, count)}
            href={`/${getLocale()}/threads/prepared/field-notes`}
            locale={getLocale()}
          />
        ))}
      </main>
    );
  },
};
