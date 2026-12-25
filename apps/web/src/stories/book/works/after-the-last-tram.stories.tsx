import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  catalogueStressChapterTitle,
  catalogueStressVolumeSubject,
  mangaCatalogueStress,
} from '../../../kernel/fixtures/book-catalogue-stress';
import { m } from '../../../paraglide/messages.js';
import { MangaShowcase } from '../../subjects/manga/manga-showcase';
import { atView } from '../../support/book-showcase-story';
import {
  CatalogueStory,
  catalogueStoryReady,
  exactTarget,
  openFormat,
  openPublishedChapters,
} from '../../support/book-catalogue-story';

const meta = {
  title: 'Book/Works/Manga Chapters and Volumes',
  id: 'book-works-after-the-last-tram',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  render: () => <MangaShowcase />,
  play: (context) => catalogueStoryReady(context, mangaCatalogueStress, 'overview'),
};

export const CoverlessSeries: Story = {
  render: () => <CatalogueStory series={mangaCatalogueStress} view="overview" />,
  play: (context) => catalogueStoryReady(context, mangaCatalogueStress, 'overview'),
};

export const Contents: Story = {
  render: () => <MangaShowcase view="contents" member />,
  play: (context) => atView(context, 'contents'),
};

export const MangaChaptersAndVolumes: Story = {
  name: 'Interaction · chapter and volume identity',
  tags: ['!dev', 'interaction'],
  render: () => <MangaShowcase view="contents" member />,
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const first = catalogueStressChapterTitle(mangaCatalogueStress, 1);
    const volume = catalogueStressVolumeSubject(mangaCatalogueStress, 1);
    const branch = await openPublishedChapters(canvas, volume.label);
    const collected = exactTarget(await branch.findByRole('link', { name: first }));
    const collectedChapter = await branch.findByRole('link', { name: /The Blue Dots$/ });
    const collectedPath = new URL(collectedChapter.getAttribute('href')!, document.baseURI);
    await openFormat(canvas, m.book_contents_chapters());
    const serialChapter = new URL(
      (await canvas.findByRole('link', { name: /The Blue Dots$/ })).getAttribute('href')!,
      document.baseURI,
    );
    await expect(serialChapter.pathname).toBe(collectedPath.pathname);
    await expect(serialChapter.searchParams.get('via')).not.toBe(collectedPath.searchParams.get('via'));
    await expect(await canvas.findByRole('link', { name: /A Night at the Depot$/ })).toBeVisible();
    await openFormat(canvas, m.book_catalogue_read());
    const serialized = exactTarget(await canvas.findByRole('link', { name: first }));
    await expect(serialized.post).toBeTruthy();
    await expect(serialized.post).toBe(collected.post);
    await expect(serialized.revision).toBe(collected.revision);
    await expect(serialized.digest).toBe(collected.digest);
    await expect(serialized.occurrence).not.toBe(collected.occurrence);
  },
};
