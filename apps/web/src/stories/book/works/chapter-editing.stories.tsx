import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareChapterProposals } from '../../../kernel/fake/chapter-annotations';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import {
  classicBookDefinitions,
  classicSubjectRead,
  classicSummary,
  longSerial,
  prepareLongSerial,
} from '../../../kernel/fixtures/classic-books';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

const meta = {
  title: 'Book/Works/Chapter editing',
  id: 'book-works-chapter-editing',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareEditor() {
  const release = prepareClassicBookFixture();
  const reset = prepareChapterProposals();
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/api/search/suggestions')
      return original(input, init);
    const text = url.searchParams.get('q')?.trim().toLowerCase();
    const subjects = [longSerial.keeper, ...[3001, 3003, 3004, 1600, 1601, 1602].map(longSerial.chapter)]
      .map((id) => {
        const { type, labels } = classicSubjectRead(id, 'en').subject;
        return { id, type, labels, summary: null };
      })
      .filter(({ labels }) => text && Object.values(labels).some((name) => name.toLowerCase().includes(text)));
    return Response.json({
      subjects,
      types: Object.fromEntries(subjects.map(({ type }) => [type, classicBookDefinitions.release.types[type]!.labels])),
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    reset();
    release();
  };
}

function Chapters({
  id = longSerial.id,
  view = 'contents',
  query = '',
}: {
  id?: string;
  view?: string;
  query?: string;
}) {
  prepareLongSerial();
  const locale = getLocale();
  return (
    <PageStory
      previewNewTabs
      prepareFixture={prepareEditor}
      visitor="Signed In"
      credentialMode="session"
      accountId={catalogueContributor}
      path={subjectViewHref({ id, label: classicSummary(id, locale).label.value }, locale, view, query)}
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
    />
  );
}

export const Contents: Story = { name: 'Edit a long serial', render: () => <Chapters /> };
export const Chapter: Story = {
  name: 'Tags, characters and reading links',
  render: () => <Chapters id={longSerial.chapter(1600)} view="overview" />,
};
export const Add: Story = {
  name: 'Add a chapter',
  render: () => <Chapters view="relation-edit" query="property=rezics%3Achapter" />,
};

export const Tag: Story = {
  name: 'Tag a chapter',
  render: () => <Chapters id={longSerial.chapter(1600)} view="relation-edit" query="property=schema%3Akeywords" />,
};
export const Appearance: Story = {
  name: 'Record a character appearance',
  render: () => <Chapters id={longSerial.chapter(1600)} view="relation-edit" query="property=schema%3Acharacter" />,
};
