import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { hostedOpeningHref } from '../../../books/reader/address';
import { prepareSharedOriginal, sharedOriginal } from '../../../kernel/fake/shared-original';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Book/Reader/Shared Original',
  id: 'pages-book-shared-original',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function sharedLink(withdrawn: boolean) {
  const prepareFixture = prepareSharedOriginal(withdrawn);
  return () => (
    <PageStory
      visitor="Signed Out"
      path={hostedOpeningHref(sharedOriginal.catalogueId, getLocale())}
      prepareFixture={prepareFixture}
    />
  );
}

export const Guest: Story = {
  name: 'The Last Ferry · open the author’s link',
  render: sharedLink(false),
};

export const FirstChapterAndBack: Story = {
  ...Guest,
  name: 'Interaction · read the first chapter and return to the shared opening',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const { catalogueId, title, opening, chapter, text } = sharedOriginal;
    const href = hostedOpeningHref(catalogueId, getLocale());
    await canvas.findByRole('heading', { level: 1, name: title });
    await expect(canvasElement).toHaveTextContent(opening);
    const read = await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · ${chapter}` });
    await expect(canvasElement).not.toHaveTextContent('The Last Ferry Home');
    await expect(canvasElement.querySelector('a[href*="/subjects/"]')).toBeNull();
    const target = new URL(read.getAttribute('href')!, window.location.origin);
    await expect(target.pathname).toBe(href.split('?')[0]);
    await expect(target.searchParams.has('subject')).toBe(false);
    read.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: chapter });
    await expect(await canvas.findByText(text)).toBeVisible();
    const back = await canvas.findByRole('link', { name: m.arc_reader_book_opening() });
    await expect(back).toHaveAttribute('href', href);
    back.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: title });
    const resume = await canvas.findByRole('link', { name: m.book_reader_return_chapter() });
    const returned = new URL(resume.getAttribute('href')!, window.location.origin);
    await expect(returned.pathname).toBe(target.pathname);
    for (const field of ['release', 'occurrence', 'bodyDocument', 'bodyRevision', 'bodySha256']) {
      await expect(target.searchParams.get(field)).toBeTruthy();
      await expect(returned.searchParams.get(field)).toBe(target.searchParams.get(field));
    }
  },
};

export const Withdrawn: Story = {
  name: 'The same link after withdrawal',
  render: sharedLink(true),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.arc_opening_unavailable());
    await expect(canvasElement).not.toHaveTextContent(sharedOriginal.title);
    await expect(canvasElement).not.toHaveTextContent(sharedOriginal.opening);
    await expect(canvasElement.querySelector('a[href*="/read?"], a[href*="/subjects/"]')).toBeNull();
  },
};
