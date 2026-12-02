import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  catalogueStressChapterTitle,
  catalogueStressPartLabel,
  catalogueStressVolume,
  catalogueStressVolumeSubject,
  novelCatalogueStress,
} from '../../../kernel/fixtures/book-catalogue-stress';
import { m } from '../../../paraglide/messages.js';
import {
  CatalogueStory,
  catalogueStoryReady,
  exactTarget,
  expand,
  openFormat,
  openPublishedChapters,
} from '../../support/book-catalogue-story';
import { atView, tabs } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/The Meridian Register',
  id: 'pages-book-catalogue-stress',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Generated stress data for the ordinary Contents page. The light novel has 25 standalone Book subjects and 1,000 Web chapters in nested volume and part windows. Related placements use the same hosted chapter target.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Home: Story = {
  render: () => <CatalogueStory series={novelCatalogueStress} view="overview" />,
  play: (context) => catalogueStoryReady(context, novelCatalogueStress, 'overview'),
};

export const PublishedLightNovel: Story = {
  name: 'Contents · Published volumes',
  tags: ['interaction'],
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
  name: 'Contents · 1,000 Web chapters',
  tags: ['interaction'],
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
    const finalVolume = await canvas.findByRole('button', { name: catalogueStressVolume(25) });
    finalVolume.focus();
    const hasRtlDirection = getComputedStyle(finalVolume).direction === 'rtl';
    await userEvent.keyboard(hasRtlDirection ? '{ArrowLeft}' : '{ArrowRight}');
    await expect(finalVolume).toHaveAttribute('aria-expanded', 'true');
    await expect(finalVolume).toHaveFocus();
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
    const part = await branch.findByRole('button', { name: catalogueStressPartLabel(1) });
    part.focus();
    const hasRtlDirection = getComputedStyle(part).direction === 'rtl';
    await userEvent.keyboard(hasRtlDirection ? '{ArrowLeft}' : '{ArrowRight}');
    await expect(part).toHaveAttribute('aria-expanded', 'true');
    await expect(part).toHaveFocus();
    const inlineChapter = await branch.findByRole('link', { name: chapterTitle });
    const inVolume = exactTarget(inlineChapter);
    await expect(inVolume.post).toBeTruthy();
    const inlineHref = new URL(inlineChapter.getAttribute('href')!, window.location.origin);
    const inlineReturn = new URL(inlineHref.searchParams.get('workReturn')!, window.location.origin);
    await expect(inlineReturn.pathname).toContain(`/subjects/${novelCatalogueStress.id}/`);
    await expect(inlineReturn.searchParams.has('cursor')).toBe(true);
    await expect(inlineReturn.searchParams.get('focus')).toMatch(/^series-works:/);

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
    const standaloneChapter = await canvas.findByRole('link', { name: chapterTitle });
    const standalone = exactTarget(standaloneChapter);
    await expect(standalone).toEqual(inVolume);
    const standaloneHref = new URL(standaloneChapter.getAttribute('href')!, window.location.origin);
    const standaloneReturn = new URL(standaloneHref.searchParams.get('workReturn')!, window.location.origin);
    await expect(standaloneReturn.pathname).toContain(`/subjects/${subject.id}/`);
    await expect(standaloneReturn.hash).toBe('#book-contents-chapters');
    await userEvent.click(standaloneChapter);
    await userEvent.click(await canvas.findByRole('link', { name: m.publication_back(), exact: true }));
    await atView(context, 'contents');
    await expect(await canvas.findByRole('tab', { name: m.book_contents_web() })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  },
};

const publishedWindow = '[data-slot="literary-window"][data-node="series-works"]';
const volumeLinks = 'li[data-statement-id] > a[id^="literary-row-"]';

function volumeOrder(canvas: HTMLElement) {
  return [...canvas.querySelectorAll(`${publishedWindow} ${volumeLinks}`)].map((link) => link.id);
}

export const InlineChapterReturnsToPublishedWindow: Story = {
  name: 'Interaction · inline chapter returns to its published window',
  tags: ['interaction'],
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await catalogueStoryReady(context, novelCatalogueStress, 'contents');
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const firstVolume = catalogueStressVolumeSubject(novelCatalogueStress, 1);
    await canvas.findByRole('link', { name: firstVolume.label });
    const continuation = canvasElement.querySelector<HTMLAnchorElement>(`${publishedWindow} nav a[href*="cursor="]`);
    if (!continuation) throw new Error('The published volumes must have a second window');
    const pageTwo = new URL(continuation.href);
    const cursor = pageTwo.searchParams.get('cursor');
    await expect(cursor).toBeTruthy();
    await userEvent.click(continuation);

    const volume = catalogueStressVolumeSubject(novelCatalogueStress, 15);
    const branch = await openPublishedChapters(canvas, volume.label);
    const originalRow = canvas.getByRole('link', { name: volume.label, exact: true });
    const ranked = volumeOrder(canvasElement);
    await expect(ranked.indexOf(originalRow.id)).toBe(2);
    await expect(canvas.queryByRole('link', { name: firstVolume.label })).toBeNull();

    const part = await branch.findByRole('button', { name: catalogueStressPartLabel(1) });
    part.focus();
    await userEvent.keyboard(getComputedStyle(part).direction === 'rtl' ? '{ArrowLeft}' : '{ArrowRight}');
    await expect(part).toHaveAttribute('aria-expanded', 'true');
    const chapter = await branch.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 561) });
    exactTarget(chapter);
    const destination = new URL(chapter.getAttribute('href')!, window.location.origin);
    const returnAddress = destination.searchParams.get('workReturn');
    if (!returnAddress) throw new Error('The inline chapter must carry its work return address');
    const workReturn = new URL(returnAddress, window.location.origin);
    await expect(workReturn.pathname).toContain(`/subjects/${novelCatalogueStress.id}/`);
    await expect(workReturn.searchParams.get('cursor')).toBe(cursor);
    await expect(workReturn.searchParams.get('node')).toBe(pageTwo.searchParams.get('node'));
    await expect(workReturn.hash).toBe('#literary-reader');
    const focus = workReturn.searchParams.get('focus');
    await expect(focus).toBeTruthy();
    await expect(originalRow.id).toBe(`literary-row-${encodeURIComponent(focus!)}`);

    for (let step = 0; step < 32 && chapter.ownerDocument.activeElement !== chapter; step++) await userEvent.tab();
    await expect(chapter).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(
      await canvas.findByText(
        'This is generated chapter 561 of The Meridian Register, a catalogue stress-test fixture.',
        { exact: true },
      ),
    ).toBeVisible();
    const returnLabel = m.publication_back();
    const navigation = within(await canvas.findByRole('navigation', { name: returnLabel, exact: true }));
    const readerReturn = navigation.getByRole('link', { name: returnLabel, exact: true });
    await expect(readerReturn).toHaveAttribute('href', returnAddress);
    await userEvent.click(readerReturn);

    await catalogueStoryReady(context, novelCatalogueStress, 'contents');
    const returned = await canvas.findByRole('link', { name: volume.label, exact: true });
    await expect(returned).toHaveAttribute('id', originalRow.id);
    await expect(volumeOrder(canvasElement)).toEqual(ranked);
    await waitFor(() => expect(returned).toHaveFocus());
  },
};
