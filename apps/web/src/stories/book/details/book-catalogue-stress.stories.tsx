import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  catalogueStressChapterTitle,
  catalogueStressPartLabel,
  catalogueStressVolume,
  catalogueStressVolumeSubject,
  mangaCatalogueStress,
  novelCatalogueStress,
  type CatalogueStressSeries,
} from '../../../kernel/fixtures/book-catalogue-stress';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { atView, tabs } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Details/Catalogue Stress',
  id: 'pages-book-catalogue-stress',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Generated stress data for the ordinary Contents page. The light novel has 25 standalone Book subjects and 1,000 Web chapters in nested volume and part windows. The manga has a serialized chapter listing and eight separately addressable volumes. Related placements use the same hosted chapter target.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

function CatalogueStory({ series }: { series: CatalogueStressSeries }) {
  return (
    <PageStory
      visitor="Signed Out"
      previewNewTabs
      path={subjectViewHref(series, getLocale(), 'contents')}
      ratingsFixture="subject-ratings-empty"
    />
  );
}

async function expand(canvas: Canvas, name: string) {
  const button = await canvas.findByRole('button', { name });
  const canExpand = button.hasAttribute('aria-expanded');
  await userEvent.click(button);
  if (canExpand) {
    await waitFor(() => expect(canvas.getByRole('button', { name })).toHaveAttribute('aria-expanded', 'true'));
  }
}

async function openFormat(canvas: Canvas, name: string) {
  const tab = await canvas.findByRole('tab', { name });
  await userEvent.click(tab);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

function exactTarget(link: HTMLElement) {
  const href = link.getAttribute('href');
  if (!href) throw new Error('Expected a chapter destination');
  const { searchParams } = new URL(href, window.location.origin);
  const occurrence = searchParams.get('occurrence');
  const post = searchParams.get('bodyPost');
  const revision = searchParams.get('bodyRevision');
  const digest = searchParams.get('bodySha256');
  if (!occurrence || !post || !revision || !digest) throw new Error('Expected an exact native chapter destination');
  return { occurrence, post, revision, digest };
}

async function openPublishedChapters(canvas: Canvas, label: string) {
  const volume = await canvas.findByRole('link', { name: label });
  const row = volume.closest('li')!;
  await userEvent.click(await within(row).findByText(m.book_contents_volume_chapters(), { selector: 'summary' }));
  return within(row);
}

export const PublishedLightNovel: Story = {
  name: 'Light novel · published volumes',
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const volume = catalogueStressVolumeSubject(novelCatalogueStress, 1);
    const branch = await openPublishedChapters(canvas, volume.label);
    await expand(branch, catalogueStressPartLabel(1));
    await expect(
      await branch.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1) }),
    ).toBeVisible();
  },
};

export const WebLightNovel: Story = {
  name: 'Light novel · 1,000 Web chapters',
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    await openFormat(canvas, m.book_contents_web());
    await expand(canvas, catalogueStressVolume(1));
    await expand(canvas, catalogueStressPartLabel(1));
    await expect(
      await canvas.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1) }),
    ).toBeVisible();
  },
};

export const WebChapterOneThousand: Story = {
  name: 'Interaction · nested windows and chapter 1,000',
  tags: ['interaction'],
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await WebLightNovel.play!(context);
    const canvas = within(context.canvasElement);
    const first = canvas.getByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1) });
    const firstBranch = within(first.closest<HTMLElement>('[data-slot="hosted-contents-branch"]')!);
    await expect(firstBranch.getAllByRole('link')).toHaveLength(20);
    await expand(firstBranch, m.book_reader_more());
    const chapter21 = await canvas.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 21) });
    await expect(chapter21).toBeVisible();
    await expect(first).not.toBeInTheDocument();
    await expand(firstBranch, m.book_reader_previous_page());
    await expect(
      await firstBranch.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1) }),
    ).toBeVisible();

    const volumeOne = canvas.getByRole('button', { name: catalogueStressVolume(1) });
    const root = volumeOne.closest('[data-slot="hosted-contents-branch"]')! as HTMLElement;
    await userEvent.click(volumeOne);
    await expand(within(root), m.book_reader_more());
    await expand(canvas, catalogueStressVolume(25));
    await expand(canvas, catalogueStressPartLabel(2));
    const last = await canvas.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1000) });
    await expect(last).toBeVisible();
    await userEvent.click(last);
    await expect(
      await canvas.findByText(
        'This is generated chapter 1000 of The Meridian Register, a catalogue stress-test fixture.',
      ),
    ).toBeVisible();
  },
};

export const SharedChapterAndStandaloneVolume: Story = {
  name: 'Interaction · shared chapter and standalone volume',
  tags: ['interaction'],
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const subject = catalogueStressVolumeSubject(novelCatalogueStress, 15);
    const chapterTitle = catalogueStressChapterTitle(novelCatalogueStress, 561);
    await canvas.findByRole('link', { name: catalogueStressVolumeSubject(novelCatalogueStress, 1).label });
    const continuation = context.canvasElement.querySelector<HTMLAnchorElement>(
      '[data-slot="literary-window"][data-node="series-works"] nav a[href*="cursor="]',
    )!;
    await userEvent.click(continuation);
    const branch = await openPublishedChapters(canvas, subject.label);
    await expand(branch, catalogueStressPartLabel(1));
    const inVolume = exactTarget(await branch.findByRole('link', { name: chapterTitle }));
    await expect(inVolume.post).toBeTruthy();

    await openFormat(canvas, m.book_contents_web());
    await expand(canvas, catalogueStressVolume(15));
    await expand(canvas, catalogueStressPartLabel(1));
    const onWeb = exactTarget(await canvas.findByRole('link', { name: chapterTitle }));
    await expect(onWeb.post).toBe(inVolume.post);
    await expect(onWeb.revision).toBe(inVolume.revision);
    await expect(onWeb.digest).toBe(inVolume.digest);
    await expect(onWeb.occurrence).not.toBe(inVolume.occurrence);

    await openFormat(canvas, m.book_contents_published_volumes());
    await userEvent.click(await canvas.findByRole('link', { name: subject.label }));
    await atView(context, 'overview');
    await expect(await canvas.findByRole('heading', { level: 1, name: subject.label })).toBeVisible();
    const contents = tabs(context.canvasElement).querySelector<HTMLAnchorElement>('a[data-view="contents"]')!;
    await userEvent.click(contents);
    await atView(context, 'contents');
    await openFormat(canvas, m.book_contents_web());
    await expand(canvas, catalogueStressPartLabel(1));
    const standalone = exactTarget(await canvas.findByRole('link', { name: chapterTitle }));
    await expect(standalone).toEqual(inVolume);
  },
};

export const MangaChaptersAndVolumes: Story = {
  name: 'Manga · chapters and volumes',
  render: () => <CatalogueStory series={mangaCatalogueStress} />,
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const first = catalogueStressChapterTitle(mangaCatalogueStress, 1);
    const volume = catalogueStressVolumeSubject(mangaCatalogueStress, 1);
    const branch = await openPublishedChapters(canvas, volume.label);
    const collected = exactTarget(await branch.findByRole('link', { name: first }));
    await openFormat(canvas, m.book_contents_manga_chapters());
    const serialized = exactTarget(await canvas.findByRole('link', { name: first }));
    await expect(serialized.post).toBeTruthy();
    await expect(serialized.post).toBe(collected.post);
    await expect(serialized.revision).toBe(collected.revision);
    await expect(serialized.digest).toBe(collected.digest);
    await expect(serialized.occurrence).not.toBe(collected.occurrence);
  },
};
