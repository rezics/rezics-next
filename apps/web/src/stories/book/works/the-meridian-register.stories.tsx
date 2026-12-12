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
import { atView, visit } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Published and Web Novels',
  id: 'pages-book-catalogue-stress',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Contents tab covers 25 standalone Book subjects and 1,000 Web chapters. Browse one volume or part at a time. Related placements use the same hosted chapter target.',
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

export const WebLightNovel = {
  name: 'Contents · 1,000 Web chapters',
  tags: ['interaction'],
  render: () => <CatalogueStory series={novelCatalogueStress} view="overview" />,
  play: async (context) => {
    await catalogueStoryReady(context, novelCatalogueStress, 'overview');
    const canvas = within(context.canvasElement);
    const action = '[data-slot="subject-primary-actions"] a[href$="#book-contents-chapters"]';
    await waitFor(() => expect(context.canvasElement.querySelector(action)).toBeVisible());
    const read = context.canvasElement.querySelector<HTMLAnchorElement>(action)!;
    await expect(read).toHaveAttribute('href', expect.stringMatching(/\/contents#book-contents-chapters$/));
    await userEvent.click(read);
    await atView(context, 'contents');
    await expect(await canvas.findByRole('tab', { name: m.book_contents_web() })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expand(canvas, catalogueStressVolume(1));
    await expand(canvas, catalogueStressPartLabel(1));
    await expect(
      await canvas.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1) }),
    ).toBeVisible();
  },
} satisfies Story;

export const WebChapterOneThousand: Story = {
  name: 'Interaction · return to a volume and read chapter 1,000',
  tags: ['!dev', 'interaction'],
  render: WebLightNovel.render,
  play: async (context) => {
    await WebLightNovel.play(context);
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

    await expect(context.canvasElement.querySelectorAll('[data-slot="hosted-contents-branch"]')).toHaveLength(1);
    await expand(firstBranch, catalogueStressVolume(1));
    const firstPart = await firstBranch.findByRole('button', { name: catalogueStressPartLabel(1) });
    await waitFor(() => expect(firstPart).toHaveFocus());
    await expand(firstBranch, m.book_reader_root());
    await expand(firstBranch, m.book_reader_more());
    const finalVolume = await canvas.findByRole('button', { name: catalogueStressVolume(25) });
    finalVolume.focus();
    const hasRtlDirection = getComputedStyle(finalVolume).direction === 'rtl';
    await userEvent.keyboard(hasRtlDirection ? '{ArrowLeft}' : '{ArrowRight}');
    const part = await firstBranch.findByRole('button', { name: catalogueStressPartLabel(1) });
    await waitFor(() => expect(part).toHaveFocus());
    await userEvent.keyboard(hasRtlDirection ? '{ArrowRight}' : '{ArrowLeft}');
    const restored = await firstBranch.findByRole('button', { name: catalogueStressVolume(25) });
    await waitFor(() => expect(restored).toHaveFocus());
    await userEvent.keyboard('{Enter}');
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

function chapterReturn(chapter: HTMLElement) {
  const href = chapter.getAttribute('href');
  if (!href) throw new Error('Expected a chapter destination');
  const address = new URL(href, window.location.origin).searchParams.get('workReturn');
  if (!address) throw new Error('The chapter must carry its work return address');
  return { address, url: new URL(address, window.location.origin) };
}

export const SharedChapterAndStandaloneVolume: Story = {
  name: 'Interaction · shared chapter and standalone volume',
  tags: ['!dev', 'interaction'],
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
    const inlineChapter = await branch.findByRole('link', { name: chapterTitle });
    await waitFor(() => expect(inlineChapter).toHaveFocus());
    const inVolume = exactTarget(inlineChapter);
    await expect(inVolume.post).toBeTruthy();
    const inlineReturn = chapterReturn(inlineChapter).url;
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
    await visit(context, 'contents');
    await expand(canvas, catalogueStressPartLabel(1));
    const standaloneChapter = await canvas.findByRole('link', { name: chapterTitle });
    const standalone = exactTarget(standaloneChapter);
    await expect(standalone).toEqual(inVolume);
    const standaloneReturn = chapterReturn(standaloneChapter).url;
    await expect(standaloneReturn.pathname).toContain(`/subjects/${subject.id}/`);
    await expect(standaloneReturn.hash).toBe('#book-contents-chapters');
    await userEvent.click(standaloneChapter);
    await userEvent.click(await canvas.findByRole('link', { name: m.publication_back() }));
    await atView(context, 'contents');
    await expect(await canvas.findByRole('button', { name: catalogueStressPartLabel(1) })).toBeVisible();
    await expect(canvas.queryByRole('tab', { name: m.manga_reader_parts() })).toBeNull();
  },
};

const publishedWindow = '[data-slot="literary-window"][data-node="series-works"]';
const volumeLinks = 'li[data-statement-id] > a[id^="literary-row-"]';

function volumeOrder(canvas: HTMLElement) {
  return [...canvas.querySelectorAll(`${publishedWindow} ${volumeLinks}`)].map((link) => link.id);
}

export const InlineChapterReturnsToPublishedWindow: Story = {
  name: 'Interaction · inline chapter returns to its published window',
  tags: ['!dev', 'interaction'],
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await atView(context, 'contents');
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
    const originalRowId = canvas.getByRole('link', { name: volume.label }).id;
    const ranked = volumeOrder(canvasElement);
    await expect(ranked.indexOf(originalRowId)).toBe(2);
    await expect(canvas.queryByRole('link', { name: firstVolume.label })).toBeNull();

    const part = await branch.findByRole('button', { name: catalogueStressPartLabel(1) });
    part.focus();
    await userEvent.keyboard(getComputedStyle(part).direction === 'rtl' ? '{ArrowLeft}' : '{ArrowRight}');
    const chapter = await branch.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 561) });
    exactTarget(chapter);
    const { address: returnAddress, url: workReturn } = chapterReturn(chapter);
    await expect(workReturn.pathname).toContain(`/subjects/${novelCatalogueStress.id}/`);
    await expect(workReturn.searchParams.get('cursor')).toBe(cursor);
    await expect(workReturn.searchParams.get('node')).toBe(pageTwo.searchParams.get('node'));
    await expect(workReturn.hash).toBe('#literary-reader');
    const focus = workReturn.searchParams.get('focus');
    if (!focus) throw new Error('The return address must identify the original volume row');
    await expect(originalRowId).toBe(`literary-row-${encodeURIComponent(focus)}`);

    await waitFor(() => expect(chapter).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(
      await canvas.findByText(
        'This is generated chapter 561 of The Meridian Register, a catalogue stress-test fixture.',
        { exact: true },
      ),
    ).toBeVisible();
    const returnLabel = m.publication_back();
    const navigation = within(await canvas.findByRole('navigation', { name: returnLabel }));
    const readerReturn = navigation.getByRole('link', { name: returnLabel });
    await expect(readerReturn).toHaveAttribute('href', returnAddress);
    await userEvent.click(readerReturn);

    await atView(context, 'contents');
    const returned = await canvas.findByRole('link', { name: volume.label });
    await expect(returned).toHaveAttribute('id', originalRowId);
    await expect(volumeOrder(canvasElement)).toEqual(ranked);
    await waitFor(() => expect(returned).toHaveFocus());
  },
};
