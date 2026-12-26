import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicSummary, longSerial, prepareLongSerial } from '../../../kernel/fixtures/classic-books';
import { chapterKinds } from '../../../kernel/fixtures/chapter-kinds';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../../features/pages/subject-visit-return';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Book/Works/The Lantern Ships',
  id: 'book-works-the-lantern-ships',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Jump to 1600 or search this fictional 2,000-chapter serial for extras with Mira Vale and Sol Reed. The passage also appears as main text at 16 and in a shorter edition. An interlude shares position 1601.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

let searchVisit: PageStoryContext | undefined;
function captureVisit(context: PageStoryContext) {
  searchVisit = context;
  return () => {
    if (searchVisit === context) searchVisit = undefined;
  };
}

function Serial({
  removed = false,
  subject = longSerial.id,
  history = false,
}: {
  removed?: boolean;
  subject?: string;
  history?: boolean;
}) {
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
    : address(subject, subject === longSerial.keeper ? 'overview' : 'contents');
  return (
    <PageStory
      {...(history ? { onReady: captureVisit } : {})}
      previewNewTabs
      accountId={catalogueContributor}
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
export const Volumes: Story = { name: 'Chapters across volumes', render: () => <Serial subject={longSerial.series} /> };
export const Character: Story = { name: 'Mira Vale', render: () => <Serial subject={longSerial.keeper} /> };
export const Removed: Story = {
  name: 'Removed placement',
  render: () => <Serial removed />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByText(m.book_catalogue_missing());
    await expectSelectValue(page.getByRole('combobox', { name: m.book_catalogue_parent() }), '');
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
    await expectSelectValue(book, longSerial.membership(1600));
    await chooseSelectValue(book, longSerial.membership(16));
    await page.findByText(m.book_reader_previous());
    const parent = within(page.getByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(parent.getByRole('link'));
    await waitFor(() => expect(placement(16)).toHaveFocus());
  },
};

export const ExtraWithBoth: Story = {
  name: 'Interaction · extras with two characters in the same chapter',
  tags: ['!dev', 'interaction'],
  render: () => <Serial history />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const trigger = await page.findByRole('button', { name: m.book_chapter_search_open() });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await page.findByRole('textbox', { name: m.book_catalogue_jump() });
    await userEvent.click(trigger);
    const locale = getLocale();
    const extra = chapterKinds.find(({ member }) => member === 'extra')!;
    await userEvent.click(page.getByRole('button', { name: m.book_chapter_search_kind() }));
    await userEvent.click(await page.findByRole('button', { name: extra.labels[locale]! }));
    await userEvent.click(page.getByRole('button', { name: m.subject_characters() }));
    for (const character of [longSerial.keeper, longSerial.pilot]) {
      const name = classicSummary(character, locale).label.value;
      await userEvent.click(await page.findByRole('button', { name }));
    }
    await expect(page.queryByText('The returning captain')).toBeNull();
    await userEvent.click(page.getByRole('checkbox', { name: m.book_chapter_search_all() }));
    await userEvent.click(page.getByRole('button', { name: m.search_submit() }));
    const matches = () => canvasElement.querySelectorAll<HTMLAnchorElement>('[data-slot="chapter-search-results"] a');
    await waitFor(() => expect(matches()).toHaveLength(1));
    await expect(matches()[0]).toHaveTextContent('1600');
    await userEvent.click(matches()[0]!);
    const parent = await page.findByRole('combobox', { name: m.book_catalogue_parent() });
    await waitFor(() => expectSelectValue(parent, longSerial.membership(1600)));
    if (!searchVisit) throw new Error('Missing the mounted chapter visit');
    searchVisit.router.history.back();
    await waitFor(() => expect(matches()[0]).toHaveFocus());
    await userEvent.click(matches()[0]!);
    await page.findByRole('combobox', { name: m.book_catalogue_parent() });
    const contents = within(await page.findByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(contents.getByRole('link'));
    await waitFor(() => expect(matches()[0]).toHaveFocus());
    await userEvent.click(page.getByRole('button', { name: m.book_chapter_search_browse() }));
    await page.findByRole('textbox', { name: m.book_catalogue_jump() });
    await expect(matches()).toHaveLength(0);
  },
};

export const CharacterChapters: Story = {
  name: 'Interaction · chapter appearances keep repeated placements',
  tags: ['!dev', 'interaction'],
  render: () => <Serial subject={longSerial.keeper} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: m.book_chapter_search_appearances() }));
    const matches = () => canvasElement.querySelectorAll('[data-slot="chapter-search-results"] a');
    await waitFor(() => expect(matches()).toHaveLength(3));
    await expect(matches()[0]).toHaveTextContent('16');
    await expect(matches()[1]).toHaveTextContent('1600');
    await expect(matches()[2]).toHaveTextContent('1601');
  },
};
