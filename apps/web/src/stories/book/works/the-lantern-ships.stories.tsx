import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicSummary, longSerial, prepareLongSerial } from '../../../kernel/fixtures/classic-books';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../../features/pages/subject-visit-return';
import { PageStory } from '../../page';

const meta = {
  title: 'Book/Works/The Lantern Ships',
  id: 'book-works-the-lantern-ships',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Jump to 1600 in this fictional 2,000-chapter serial. A passage also appears at 16 and in a shorter edition. An interlude shares position 1601.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Serial({ removed = false }: { removed?: boolean }) {
  prepareLongSerial();
  const locale = getLocale();
  const address = (id: string, view: string, query = '') =>
    subjectViewHref({ id, label: classicSummary(id, locale).label.value }, locale, view, query);
  const chapter = longSerial.chapter(1600);
  const stale = new URLSearchParams({
    context: PAGE_GLOBAL_CONTEXT,
    focus: `chapter:${longSerial.membership(2500)}:${chapter}:1600`,
  });
  const path = removed
    ? withSubjectVisitReturn(
        address(chapter, 'overview'),
        address(longSerial.id, 'contents', stale.toString()) + '#literary-reader',
        locale,
      )
    : address(longSerial.id, 'contents');
  return (
    <PageStory
      previewNewTabs
      prepareFixture={prepareClassicBookFixture}
      visitor="Signed In"
      credentialMode="session"
      path={path}
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
    />
  );
}

export const Contents: Story = { name: '2,000 chapters', render: () => <Serial /> };
export const Removed: Story = {
  name: 'Removed placement',
  render: () => <Serial removed />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByText(m.book_catalogue_missing());
    await expect(page.getByRole('combobox', { name: m.book_catalogue_parent() })).toHaveValue('');
    await expect(page.queryByText(m.book_reader_next())).toBeNull();
  },
};

export const Repeated: Story = {
  name: 'Interaction · return to another placement of the same chapter',
  tags: ['!dev', 'interaction'],
  render: () => <Serial />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const jump = await page.findByRole('textbox', { name: m.book_catalogue_jump() });
    await userEvent.type(jump, '1600{Enter}');
    const placement = (number: number) =>
      canvasElement.querySelector(`[data-occurrence="${longSerial.membership(number)}"] a`);
    await waitFor(() => expect(placement(1600)).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const book = await page.findByRole('combobox', { name: m.book_catalogue_parent() });
    await waitFor(() => expect(book).toBeEnabled());
    await expect(book).toHaveValue(longSerial.membership(1600));
    await userEvent.selectOptions(book, longSerial.membership(16));
    await page.findByText(m.book_reader_previous());
    const parent = within(page.getByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(parent.getByRole('link'));
    await waitFor(() => expect(placement(16)).toHaveFocus());
  },
};
