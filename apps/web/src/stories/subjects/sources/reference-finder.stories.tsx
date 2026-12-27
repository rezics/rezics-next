import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { SubjectSourcesPage } from '../../../features/catalogue/subject-sources-page';
import type { SourcePart, SourcesPageData } from '../../../features/catalogue/subject-sources';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const label = (text: string) => ({ text, lang: 'en' });
function part(id: string, name: string, content: unknown, data_type = 'string'): SourcePart {
  return { label: label(name), snak: { property: { id, data_type }, value: { type: 'value', content } } };
}
function register(edition: string, page: number) {
  return [
    part('schema:name', 'Title', { language: 'en', text: 'Harbour Press annual register' }, 'monolingualtext'),
    part('schema:url', 'URL', 'https://register.example.test/editions/' + edition, 'url'),
    part('schema:pagination', 'Page', String(page)),
  ];
}
const id = '00000000-0000-8000-8000-000000000044';
const href = '/en/subjects/' + id + '/the-copper-estuary';
const artists = [
  'Nia Reed',
  'Lina Bay',
  'Lou Fen',
  'Aya Bell',
  'Kim Wade',
  'Pia Lake',
  'Jules Pine',
  'Rio Dune',
  'Eli Day',
  'Ola Sky',
  'Mina Vale',
].map((name, index) => ({
  id: '00000000-0000-8000-8000-' + String(index + 100).padStart(12, '0'),
  name,
}));
const page: SourcesPageData = {
  id,
  href,
  sourcesHref: href + '/sources',
  title: label('The Copper Estuary'),
  typeLabel: label('Book edition'),
  related: Object.fromEntries(artists.map(({ id, name }) => [id, { labels: { en: name } }])),
  sources: { records: [], credit: null },
  fields: [
    {
      property: 'schema:numberOfPages',
      label: label('Page count'),
      facts: ['288', '304'].map((count, index) => ({
        snak: part('schema:numberOfPages', 'Page count', { amount: '+' + count, unit: '1' }, 'quantity').snak,
        qualifiers: [],
        citations: index ? [register('revised', 47), register('revised', 83)] : [register('original', 47)],
      })),
    },
    {
      property: 'schema:illustrator',
      label: label('Illustrator'),
      facts: artists.map((artist, index) => ({
        snak: part('schema:illustrator', 'Illustrator', artist.id, 'wikibase-item').snak,
        qualifiers: [],
        citations: [register('revised', 92 + index)],
      })),
    },
  ],
};

const meta = {
  title: 'Subjects/Sources/Reference finder',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PatternStory path={page.sourcesHref} visitor="Signed Out">
      <AppShell>
        <SubjectSourcesPage locale={getLocale()} result={{ kind: 'ready', page }} routeFragment="references" />
      </AppShell>
    </PatternStory>
  ),
} satisfies Meta;
export default meta;
export const SameTitleEditions: StoryObj<typeof meta> = {};

// The same numbered reference has two locators on one statement and other uses on different statements.
export const ExactUseReturn: StoryObj<typeof meta> = {
  tags: ['!dev'],
  play: async ({ canvas, userEvent }) => {
    const search = await canvas.findByRole('searchbox', { name: m.sources_find() });
    await userEvent.type(search, 'Mina 83');
    expect(canvas.getByText(m.search_no_results())).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, 'revised 83');
    const inspect = canvas.getByRole('button', { name: m.sources_view_fact() });
    expect(inspect).toHaveAccessibleDescription(/304.*83/);
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByRole('heading', { name: '304' })).toHaveFocus();
    expect(canvas.getByText(m.sources_selected_citation()).closest('li')).toHaveTextContent('83');
    await userEvent.click(canvas.getByRole('button', { name: m.sources_return_reference({ number: '2' }) }));
    expect(inspect).toHaveFocus();
    expect(search).toHaveValue('revised 83');
  },
};
