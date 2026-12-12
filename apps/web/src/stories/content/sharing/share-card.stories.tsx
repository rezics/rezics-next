import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import recordedPage from '../../../kernel/recorded/subject-page.json';
import type { SubjectPageData } from '../../../features/pages/subject';
import { projectShareCardPage } from '../../../media/share-card-page';
import { shareCardDimensions, type ShareCardFormat } from '../../../media/share-card';
import { ShareCardView } from '../../../media/share-card-view';
import { locales } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

const meta = {
  title: 'Content/Sharing/Share Card',
  id: 'patterns-media-share-card',
  parameters: { layout: 'padded' },
} satisfies Meta<{ format: ShareCardFormat }>;
export default meta;
type Story = StoryObj<{ format: ShareCardFormat }>;

export const Current: Story = {
  args: { format: 'link' },
  render: ({ format }, context) => {
    const locale = locales.find((locale) => locale === context.globals.locale) ?? 'en';
    const page = recordedPage as SubjectPageData;
    const result = projectShareCardPage({ kind: 'page', page }, { id: page.subject!, locale });
    if (result.kind !== 'ready' || !result.page.book) throw new Error('Recorded public book projection unavailable');
    const { width, height } = shareCardDimensions(format);
    return (
      <PatternStory>
        <div
          role="img"
          aria-label={result.page.title}
          style={{
            width: '100%',
            maxWidth: width,
            aspectRatio: `${width} / ${height}`,
            overflow: 'hidden',
            containerType: 'inline-size',
          }}
        >
          <div style={{ width, height, transform: `scale(calc(100cqw / ${width}px))`, transformOrigin: 'top left' }}>
            <ShareCardView
              page={result.page}
              format={format}
              canonical={new URL(result.page.book.href, 'https://rezics.example').href}
              fontFamily="var(--font-work-title)"
            />
          </div>
        </div>
      </PatternStory>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img')).toHaveAccessibleName();
    await expect(canvas.getByText('REZICS')).toBeVisible();
  },
};

export const Poster: Story = { ...Current, args: { format: 'poster' } };
