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
  revealRows,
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
          'The Contents tab covers 25 standalone Book subjects and 1,000 Web chapters. Expand several volumes and parts in place. Show more reveals up to eight additional rows. Related placements use the same hosted chapter target.',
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
  name: 'Interaction · expand and collapse volumes and read chapter 1,000',
  tags: ['!dev', 'interaction'],
  render: WebLightNovel.render,
  play: async (context) => {
    await WebLightNovel.play(context);
    const canvas = within(context.canvasElement);
    const first = canvas.getByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1) });
    const firstBranch = first.closest<HTMLElement>('[data-slot="hosted-contents-branch"]')!;
    const root = context.canvasElement.querySelector<HTMLElement>('[data-slot="hosted-contents-branch"]')!;
    await expect(within(firstBranch).getAllByRole('link')).toHaveLength(8);
    await revealRows(firstBranch, 16);
    await revealRows(firstBranch, 24);
    const chapter21 = await canvas.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 21) });
    await expect(chapter21).toBeVisible();
    await expect(first).toBeVisible();
    await revealRows(firstBranch, 8, true);
    await expect(chapter21).not.toBeInTheDocument();
    await expect(first).toBeVisible();

    const firstVolume = canvas.getByRole('button', { name: catalogueStressVolume(1) });
    await expand(canvas, catalogueStressVolume(2));
    await expect(first).toBeVisible();
    await userEvent.click(firstVolume);
    await expect(firstVolume).toHaveAttribute('aria-expanded', 'false');
    await expect(first).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: catalogueStressVolume(2) })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await revealRows(root, 16);
    await revealRows(root, 24);
    await revealRows(root, 25);

    const finalVolume = canvas.getByRole('button', { name: catalogueStressVolume(25) });
    finalVolume.focus();
    const hasRtlDirection = getComputedStyle(finalVolume).direction === 'rtl';
    await userEvent.keyboard(hasRtlDirection ? '{ArrowLeft}' : '{ArrowRight}');
    const volume = within(finalVolume.closest('li')!);
    await expect(await volume.findByRole('button', { name: catalogueStressPartLabel(1) })).toBeVisible();
    await expect(finalVolume).toHaveFocus();
    await userEvent.keyboard(hasRtlDirection ? '{ArrowRight}' : '{ArrowLeft}');
    await expect(finalVolume).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Enter}');
    await expand(volume, catalogueStressPartLabel(2));
    const firstInPart = await volume.findByRole('link', {
      name: catalogueStressChapterTitle(novelCatalogueStress, 985),
    });
    await revealRows(firstInPart.closest<HTMLElement>('[data-slot="hosted-contents-branch"]')!, 16);
    const last = await volume.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 1000) });
    await expect(last).toBeVisible();
    await userEvent.click(last);
    await expect(
      await canvas.findByRole('heading', { level: 1, name: catalogueStressChapterTitle(novelCatalogueStress, 1000) }),
    ).toBeVisible();
    await expect(await canvas.findByRole('article')).toBeVisible();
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
    await showPublishedVolume15(context.canvasElement);
    const branch = await openPublishedChapters(canvas, subject.label);
    const part = await branch.findByRole('button', { name: catalogueStressPartLabel(1) });
    part.focus();
    const hasRtlDirection = getComputedStyle(part).direction === 'rtl';
    await userEvent.keyboard(hasRtlDirection ? '{ArrowLeft}' : '{ArrowRight}');
    const inlineChapter = await branch.findByRole('link', { name: chapterTitle });
    await expect(part).toHaveFocus();
    const inVolume = exactTarget(inlineChapter);
    await expect(inVolume.post).toBeTruthy();
    const inlineReturn = chapterReturn(inlineChapter).url;
    await expect(inlineReturn.pathname).toContain(`/subjects/${novelCatalogueStress.id}/`);
    await expect(inlineReturn.searchParams.has('cursor')).toBe(true);
    await expect(inlineReturn.searchParams.get('focus')).toMatch(/^series-works:/);

    await openFormat(canvas, m.book_contents_web());
    const firstWebVolume = await canvas.findByRole('button', { name: catalogueStressVolume(1) });
    await revealRows(firstWebVolume.closest<HTMLElement>('[data-slot="hosted-contents-branch"]')!, 16);
    await expand(canvas, catalogueStressVolume(15));
    await expand(canvas, catalogueStressPartLabel(1));
    const onWeb = exactTarget(await canvas.findByRole('link', { name: chapterTitle }));
    await expect(onWeb.post).toBe(inVolume.post);
    await expect(onWeb.revision).toBe(inVolume.revision);
    await expect(onWeb.digest).toBe(inVolume.digest);
    await expect(onWeb.occurrence).not.toBe(inVolume.occurrence);

    await openFormat(canvas, m.book_contents_published_volumes());
    await showPublishedVolume15(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: subject.label }));
    await atView(context, 'overview');
    await expect(await canvas.findByRole('heading', { level: 1, name: subject.label })).toBeVisible();
    await visit(context, 'contents');
    await openFormat(canvas, m.book_catalogue_read());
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
async function showPublishedVolume15(element: HTMLElement) {
  const root = element.querySelector<HTMLElement>(publishedWindow)!;
  const first = catalogueStressVolumeSubject(novelCatalogueStress, 1);
  const volume = catalogueStressVolumeSubject(novelCatalogueStress, 15);
  const list = within(root);
  const firstLink = await list.findByRole('link', { name: first.label });
  if (!list.queryByRole('link', { name: volume.label })) {
    await expect(root.querySelectorAll('[data-slot="volume-cover"]')).toHaveLength(8);
    await revealRows(root, 16);
  }
  await expect(firstLink).toBeVisible();
  const link = await list.findByRole('link', { name: volume.label });
  await expect(root.querySelectorAll('[data-slot="volume-cover"]')[14]).toBe(link);
  return link;
}

export const InlineChapterReturnsToPublishedWindow: Story = {
  name: 'Interaction · inline chapter returns to its published window',
  tags: ['!dev', 'interaction'],
  render: () => <CatalogueStory series={novelCatalogueStress} />,
  play: async (context) => {
    await atView(context, 'contents');
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const volume = catalogueStressVolumeSubject(novelCatalogueStress, 15);
    const original = await showPublishedVolume15(canvasElement);
    const originalRowId = original.id;
    const branch = await openPublishedChapters(canvas, volume.label);
    const part = await branch.findByRole('button', { name: catalogueStressPartLabel(1) });
    part.focus();
    await userEvent.keyboard(getComputedStyle(part).direction === 'rtl' ? '{ArrowLeft}' : '{ArrowRight}');
    const chapter = await branch.findByRole('link', { name: catalogueStressChapterTitle(novelCatalogueStress, 561) });
    exactTarget(chapter);
    const { address: returnAddress, url: workReturn } = chapterReturn(chapter);
    await expect(workReturn.pathname).toContain(`/subjects/${novelCatalogueStress.id}/`);
    await expect(workReturn.searchParams.get('cursor')).toBeTruthy();
    await expect(workReturn.searchParams.get('node')).toBe('series-works');
    await expect(workReturn.hash).toBe('#literary-reader');
    const focus = workReturn.searchParams.get('focus');
    if (!focus) throw new Error('The return address must identify the original volume row');
    await expect(originalRowId).toBe(`literary-row-${encodeURIComponent(focus)}`);

    await expect(part).toHaveFocus();
    await userEvent.click(chapter);
    await expect(
      await canvas.findByRole('heading', { level: 1, name: catalogueStressChapterTitle(novelCatalogueStress, 561) }),
    ).toBeVisible();
    await expect(await canvas.findByRole('article')).toBeVisible();
    const returnLabel = m.publication_back();
    const navigation = within(await canvas.findByRole('navigation', { name: returnLabel }));
    const readerReturn = navigation.getByRole('link', { name: returnLabel });
    await expect(readerReturn).toHaveAttribute('href', returnAddress);
    // Keyboard navigation reveals the phone reader's hidden controls.
    await userEvent.tab();
    await userEvent.click(readerReturn);

    await atView(context, 'contents');
    const returned = await canvas.findByRole('link', { name: volume.label });
    await expect(returned).toHaveAttribute('id', originalRowId);
    await expect(canvasElement.querySelectorAll('[data-slot="volume-cover"]')[2]).toBe(returned);
    await waitFor(() => expect(returned).toHaveFocus());
  },
};
