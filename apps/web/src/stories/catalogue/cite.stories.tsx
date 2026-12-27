import type { Meta, StoryObj } from '@storybook/react-vite';
import { citationFinder } from '../../features/catalogue/cite/find';
import { projectSource } from '../../features/catalogue/cite/source';
import { CiteWorkspace } from '../../features/catalogue/cite/workspace';
import { literaryDirection } from '../../features/catalogue/literary-reader/examples';
import { prepareBookShowcase } from '../../kernel/fake/book-showcase';
import { musicSubjects } from '../../kernel/fake/music-showcase';
import { bookEditions, bookShowcaseDefinitions, bookSubjectRead } from '../../kernel/fixtures/book-showcase';
import { AppShell } from '../../shell/app-shell';
import { PatternStory } from '../page';
import { getLocale } from '../../paraglide/runtime.js';
import { defaultReader } from '../../subject/reader';
import type { Related } from '../../subject/types';
import { PageStory } from '../page';
import { musicLookup } from '../support/subject-lookup';

function WriterStory({ start }: { start?: 'edition' | 'missing' }) {
  const locale = getLocale();
  const { digest, release: definitions } = bookShowcaseDefinitions;
  const entries = [...bookEditions.slice(2, 4), musicSubjects.recording, musicSubjects.early].map((subject) => {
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
