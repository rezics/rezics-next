import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { bookShowcasePage } from '../../../kernel/fake/book-showcase';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { BookStory } from '../../support/book-showcase-story';
import recordedPage from '../../../kernel/recorded/subject-page.json';
import type { SubjectPageData } from '../../../features/pages/subject';
import { projectShareCardPage } from '../../../media/share-card-page';
import { shareCardDimensions } from '../../../media/share-card';
import type { ShareCardFormat } from '../../../media/share-card-projection';
import { ShareCardView } from '../../../media/share-card-view';
import { locales } from '../../../paraglide/runtime.js';
import { shareCardImage } from '../../../shell/share-card';
import { PatternStory } from '../../page';

type Preview = { example?: ShareCardFormat | 'edition' };

const meta = {
  title: 'Content/Sharing/Share Card',
  id: 'patterns-media-share-card',
  parameters: { layout: 'padded' },
} satisfies Meta<Preview>;
export default meta;
type Story = StoryObj<Preview>;

export const Current: Story = {
  args: { example: 'link' },
  render: ({ example }, context) => {
    const format = example === 'poster' ? 'poster' : 'link';
    const locale = locales.find((locale) => locale === context.globals.locale) ?? 'en';
    const page =
      example === 'edition'
        ? bookShowcasePage(bookEditions[2]!.id, 'overview', { locale })
        : (recordedPage as SubjectPageData);
    const result = projectShareCardPage({ kind: 'page', page }, { id: page.subject!, locale });
    if (result.kind !== 'ready' || !result.page.book) throw new Error('Recorded public book projection unavailable');
    const { width, height } = shareCardDimensions(format);
    return (
      <PatternStory>
        <div
          role="img"
          aria-label={shareCardImage(result).alt}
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

export const Poster: Story = { ...Current, args: { example: 'poster' } };

export const EditionPreview: Story = { ...Current, args: { example: 'edition' } };

export const EditionVisit: Story = {
  name: 'Open the shared hardback and share it again',
  parameters: { layout: 'fullscreen' },
  render: () => <BookStory member={false} subject="edition" />,
};
