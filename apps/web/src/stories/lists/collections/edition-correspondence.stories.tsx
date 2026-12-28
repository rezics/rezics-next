import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readingNote } from '@rezics/operations/resource';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { largeBoardThread } from '../../../kernel/fake/board-conversation';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { exactCollectionShare, type SharedChapter } from '../../../kernel/fake/collection-exact-share';
import { classicSummary, longSerial, prepareLongSerial } from '../../../kernel/fixtures/classic-books';
import { clubLabels } from '../../../library/collections/club-labels';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { editionFixture } from './edition-fixture';

const meta = {
  title: 'Lists/Collections/Reading across editions',
  id: 'pages-collection-edition-correspondence',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const members = ['01a2b408-0000-7000-8000-000000000221', '01a2b408-0000-7000-8000-000000000222'];
const discussion = largeBoardThread(2);
const collectionId = exactCollectionShare.collection.id;
const selected = 'Selected chapters · No. 5';
const expanded = 'Expanded edition · No. 7';

// The two afterwords share a title but have distinct Subjects in the catalogue.
function afterword(index: 0 | 1): SharedChapter {
  const holderId = index ? longSerial.revised : longSerial.edition;
  const subjectId = longSerial.chapter(index ? 2005 : 2004);
  return {
    id: members[index]!,
    subjectId,
    title: classicSummary(subjectId).label.value,
    destination: {
      state: 'available',
      context: PAGE_GLOBAL_CONTEXT,
      holderId,
      holderTitle: classicSummary(holderId).label.value,
      statement: longSerial.membership(index ? 2017 : 2007),
      position: index ? '7' : '5',
      language: 'en',
      languageStatement: longSerial.membership(3040 + index),
    },
  };
}

function prepare() {
  prepareLongSerial();
  const releaseBooks = prepareClassicBookFixture();
  const releaseClub = editionFixture(
    [afterword(0), afterword(1)],
    readingNote({
      day: '2027-01-12',
      chapter: selected,
      prompt: 'What did the translator leave out of the selection?',
      discussion: { thread: discussion.id },
      challenge: { members, minimum: 2 },
    }),
    { day: '2027-01-05', chapter: expanded, prompt: 'What changed in the archive notes?' },
  ).prepare();
  return () => {
    releaseClub();
    releaseBooks();
  };
}

export const ReaderWithAnotherEdition: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      previewNewTabs
      path={'/collections/' + collectionId + '/members/' + members[0]}
      prepareFixture={prepare}
    />
  ),
};

export const ConfirmOneReveal: Story = {
  ...ReaderWithAnotherEdition,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByText(selected);
    const disclosure = () => canvasElement.querySelector<HTMLElement>('[data-edition-correspondence]')!;
    await waitFor(() => expect(disclosure()).toBeVisible());
    await userEvent.click(disclosure().querySelector('summary')!);
    const comparison = within(disclosure());
    await userEvent.click(await comparison.findByRole('button', { name: new RegExp(expanded) }));
    await waitFor(() => {
      const editions = comparison.getAllByRole('link');
      expect(editions[0]?.getAttribute('href')).toContain(longSerial.edition);
      expect(editions[1]?.getAttribute('href')).toContain(longSerial.revised);
    });
    await expect(canvas.getByRole('button', { name: clubLabels().reveal })).toBeVisible();
    await userEvent.click(disclosure().querySelector<HTMLButtonElement>('ol + div button')!);
    const reveal = await canvas.findByRole('button', { name: clubLabels().ready });
    await expect(canvas.queryByText(discussion.title!)).toBeNull();
    const challenge = canvasElement.querySelector<HTMLElement>('[data-reading-challenge]')!;
    await userEvent.click(challenge.querySelector('summary')!);
    await expect(await within(challenge).findByText(/1 \/ 2/)).toBeVisible();
    await userEvent.click(reveal);
    await expect(await canvas.findByText(discussion.title!)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_spoiler_hide() }));
    await expect(canvas.getByRole('button', { name: clubLabels().reveal })).toBeVisible();
  },
};
