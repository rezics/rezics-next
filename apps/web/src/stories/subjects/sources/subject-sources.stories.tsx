import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { pageReady, pagePaths, PageStory } from '../../page';

const meta = {
  title: 'Subjects/Sources/Source Records',
  id: 'pages-subject-sources',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function sourcePath(fixture: 'all' | 'empty') {
  return `${pagePaths.subject}?sourceRecords=${fixture}`;
}

export const AllSourceRecordFields: Story = {
  name: 'All source record fields',
  render: () => <PageStory visitor="Signed Out" path={sourcePath('all')} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const section = await canvas.findByRole('region', { name: m.subject_sources() });
    const sources = within(section);
    const records: [string, string][] = [
      ['Open Library Catalogue', 'https://openlibrary.org/works/OL45883W'],
      ['Library of Congress Catalogue', 'https://id.loc.gov/authorities/names/n79095566'],
      ['Exhibition notes', 'https://museum.example.test/exhibitions/prince'],
      ['Publisher bibliography', 'https://publisher.example.test/books/prince'],
      ['Matching statement reference', 'https://archive.example.test/little-prince'],
      [
        'A Long Catalogue Name That Wraps Across Several Lines on a Narrow Phone Screen',
        'https://catalogue.example.test/records/little-prince',
      ],
    ];
    await expect(sources.getByText('© REZICS fixtures')).toBeVisible();
    for (const [name, address] of records) {
      const link = sources.getByRole('link', { name });
      expect(link.getAttribute('href')).toBe(address);
    }
    expect(sources.getByRole('link', { name: 'CC-BY-4.0' }).getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by/4.0/',
    );
    expect(sources.getByText('ODbL-1.0', { exact: true })).toBeTruthy();
    expect(sources.getByText('Open Library contributors')).toBeTruthy();
    expect(sources.getByText('The Museum Research Team')).toBeTruthy();
    await expect(
      sources.getByText(
        'Catalogue editors, volunteer proofreaders, translators, and local librarians who checked this record against the original publication in several editions.',
      ),
    ).toBeTruthy();
    const shared = section.querySelectorAll('a[href="https://archive.example.test/little-prince"]');
    expect(shared).toHaveLength(2);
    expect(shared[0]?.closest('[data-slot="subject-bibliography"]')).toBeTruthy();
    expect(shared[1]?.closest('[data-slot="source-credits"]')).toBeTruthy();
  },
};

export const NoSourceRecords: Story = {
  name: 'No source records',
  render: () => <PageStory visitor="Signed Out" path={sourcePath('empty')} />,
  play: async (context) => {
    await pageReady(context);
    const region = await within(context.canvasElement).findByRole('region', { name: m.subject_sources() });
    const section = within(region);
    await expect(section.getByText('© REZICS fixtures')).toBeVisible();
    expect(section.queryByRole('link', { name: 'Open Library Catalogue' })).toBeNull();
  },
};
