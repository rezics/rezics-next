import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../kernel/fake/knowledge-memos';
import { m } from '../../paraglide/messages.js';
import { projectFile, type Row } from '../../features/catalogue/cite/project';
import { citationFinder } from '../../features/catalogue/cite/find';
import { projectSource } from '../../features/catalogue/cite/source';
import { CiteWorkspace } from '../../features/catalogue/cite/workspace';
import { literaryDirection } from '../support/literary-reader-examples';
import { prepareBookShowcase } from '../../kernel/fake/book-showcase';
import { musicSubjects } from '../../kernel/fake/music-showcase';
import { book, bookEditions, bookShowcaseDefinitions, bookSubjectRead } from '../../kernel/fixtures/book-showcase';
import { AppShell } from '../../shell/app-shell';
import { PatternStory } from '../page';
import { getLocale } from '../../paraglide/runtime.js';
import { defaultReader } from '../../subject/reader';
import type { Related } from '../../subject/read-contract';
import { PageStory } from '../page';
import { musicLookup } from '../support/subject-lookup';

function WriterStory({ start }: { start?: 'edition' | 'missing' | 'imprint' }) {
  const locale = getLocale();
  const { digest, release: definitions } = bookShowcaseDefinitions;
  const editions = bookEditions.slice(2, 4).map((subject) =>
    start === 'imprint'
      ? {
          ...subject,
          labels: { en: book.label },
          statements: {
            ...subject.statements,
            'schema:datePublished': bookEditions[3]!.statements['schema:datePublished']!,
          },
        }
      : subject,
  );
  const entries = [...editions, musicSubjects.recording, musicSubjects.early].map((subject) => {
    const related =
      subject.type === 'bf:Instance'
        ? bookSubjectRead(subject.id, locale).related
        : (Object.fromEntries(
            (subject.statements['schema:byArtist'] ?? []).map(({ value }, i) => [
              value.type === 'value' ? String(value.content) : '',
              { labels: { en: i ? 'Harbour Ensemble' : 'Mina Kato' } },
            ]),
          ) as Related);
    const directions = Object.keys(subject.statements).map((property) => literaryDirection(property, 'forward'));
    const source = projectSource({ subject, related, locale, digest, definitions, directions, reader: defaultReader })!;
    return { source, type: subject.type };
  });
  const read = async (id: string) => entries.find((item) => item.source.id === id)?.source ?? null;
  const find = citationFinder(
    locale,
    read,
    async (text, _signal, filter) =>
      entries
        .filter(
          ({ source, type }) => (!filter || type === filter) && source.title.toLowerCase().includes(text.toLowerCase()),
        )
        .map(({ source, type }) => ({
          id: source.id,
          title: source.title,
          typeLabel: source.type,
          year: Number(source.details?.match(/\d{4}-/)?.[0]?.slice(0, 4)) || null,
          cover: null,
          types: [type],
        })),
    async (isbn) => ({
      state: 'ready',
      complete: true,
      editions: entries
        .filter(({ source }) => source.isbn === isbn)
        .map(({ source }) => ({ id: source.id, label: source.title })),
    }),
  );
  return (
    <PatternStory path="/cite" visitor="Signed Out">
      <AppShell>
        <CiteWorkspace
          locale={locale}
          initial={start === 'edition' ? bookEditions[2]!.id : start === 'missing' ? bookEditions[6]!.id : undefined}
          read={read}
          find={find}
        />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Cite',
  id: 'catalogue-cite',
  component: WriterStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Build a bibliography using the public projection of two editions and two recordings. Search for Atlas, ISBN 9784991000027 or Low Water. The reader and finder use synthetic records.',
      },
    },
  },
} satisfies Meta<typeof WriterStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Writer: Story = {};
export const Returning: Story = { args: { start: 'edition' } };
export const Missing: Story = { args: { start: 'missing' } };

export const PublicEntries: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      audienceFixture="music"
      ratingsFixture="subject-ratings-global"
      path={`/${getLocale()}/cite`}
      prepareFixture={musicLookup}
    />
  ),
};
const sameNameEditions = () => prepareBookShowcase('isbn-comparison');
export const PublicEditions: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
      path={`/${getLocale()}/cite`}
      prepareFixture={sameNameEditions}
    />
  ),
};

function writingFixture() {
  const requests = prepareStoryServerRequests();
  const books = sameNameEditions();
  const memos = prepareMemos('recent');
  return () => {
    memos();
    books();
    requests();
  };
}

export const WriteInNotes: Story = {
  parameters: {
    admitted: ['knowledge_memo.create', 'knowledge_memo.read', 'knowledge_memo.list', 'knowledge_memo.revise'],
    docs: {
      description: {
        story:
          'Choose the relevant chapters and continue writing in a private memo. The synthetic account keeps its memos in memory.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
      path={`/${getLocale()}/cite`}
      prepareFixture={writingFixture}
    />
  ),
};

export const RepeatedBookNotes: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Check a title against the paperback, then choose a short name and title on the second passage. Compare the hardback at the end of the list.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const paperback = bookEditions[3]!;
    const hardback = bookEditions[2]!;
    const rows = ['p. 10', 'pp. 45–46', 'p. 50', 'p. 74', 'pp. 115–119', '123', 'p. 205', 'pp. 308–309'].map(
      (location) => ({
        id: paperback.id,
        revision: paperback.revision,
        location,
        authors: [{ literal: 'Evelyn van der Meer' }],
      }),
    );
    await openBookNotes(canvasElement, [...rows, { id: hardback.id, revision: hardback.revision, location: 'p. 10' }]);
  },
};

export const TransliteratedNames: Story = {
  name: 'Shorten two credited names with different word order',
  play: async ({ canvasElement }) => {
    const { id, revision } = bookEditions[3]!;
    await openBookNotes(
      canvasElement,
      ['p. 10', 'pp. 45–46', 'p. 50'].map((location) => ({
        id,
        revision,
        location,
        authors: [{ literal: '艾拉·德·梅爾' }, { literal: 'カネダ・アキ' }],
      })),
    );
  },
};

export const SameBookPage: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A writer has already cited the paperback in full. Return to page 10 later in the paper without adding another passage.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const { id, revision } = bookEditions[3]!;
    await openBookNotes(canvasElement, [
      { id, revision, location: 'p. 10', authors: [{ given: 'Evelyn', family: 'van der Meer' }] },
    ]);
  },
};

export const SameImprint: Story = {
  args: { start: 'imprint' },
  parameters: {
    docs: {
      description: {
        story:
          'Two printings have different ISBNs but identical book entries. Compare the checked editions before copying.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await openBookNotes(
      canvasElement,
      bookEditions.slice(2, 4).map(({ id, revision }) => ({
        id,
        revision,
        location: 'p. 10',
        authors: [{ given: 'Evelyn', family: 'van der Meer' }],
      })),
    );
    await userEvent.click(await within(canvasElement).findByRole('tab', { name: m.cite_bibliography() + ' (2)' }));
  },
};

async function openBookNotes(canvasElement: HTMLElement, rows: Row[]) {
  const canvas = within(canvasElement);
  await userEvent.upload(
    canvasElement.querySelector<HTMLInputElement>('input[type=file][accept=".json,application/json"]')!,
    new File([projectFile(rows, false)], 'notes.rezics.json', { type: 'application/json' }),
  );
  await userEvent.click(await canvas.findByRole('button', { name: m.cite_export() }));
  await userEvent.click(await canvas.findByRole('tab', { name: 'Chicago' }));
}
