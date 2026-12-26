import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { releaseDigest } from '@rezics/definitions';
import { useRef } from 'react';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import { SubjectComparison } from '../../../features/catalogue/subject-comparison/entry';
import { comparisonRecord } from '../../../features/catalogue/subject-comparison/model';
import type { Evidence } from '../../../features/catalogue/subject-comparison/table';
import { ValueExplanationPage } from '../../../features/catalogue/value-explanation-page';
import { pageText, type Related, type Subject } from '../../../features/pages/shared';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { GREGORIAN_CALENDAR } from '../../../subject/time-presentation';
import { pollSubjectLookup } from '../../../threads/community-poll-subject';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { musicSubjects } from '../../../kernel/fake/music-showcase';
import { PageStory, PatternStory } from '../../page';

const id = (n: number) => '01939240-28a1-7c61-870c-' + String(n).padStart(12, '0');
const release = releaseDigest(bundledRelease);
const related: Related = {
  [id(10)]: { labels: { en: 'Mika Ito' } },
  [id(11)]: { labels: { en: 'Sam Rivera' } },
  [id(12)]: { labels: { en: 'Sam Rivera' } },
  [id(13)]: { labels: { en: 'Dusk Signals · production notes' } },
  [id(14)]: { labels: { en: 'Unrevealed performer' } },
};
function recordedFact(n: number, property: string, content: unknown): Subject['statements'][string][number] {
  const field = bundledRelease.properties[property]!;
  related[property] = { labels: field.labels };
  return {
    id: id(n),
    rank: 'normal',
    property: { id: property, data_type: field.datatype },
    value: { type: 'value', content },
    rezics: { release, revision: 1 },
    qualifiers: [],
    references: [
      {
        hash: 'a'.repeat(64),
        parts: [
          {
            property: { id: 'schema:citation', data_type: 'wikibase-item' },
            value: { type: 'value', content: id(13) },
          },
        ],
      },
    ],
  };
}
const date = (time: string, precision: number) => ({ time, precision, calendarmodel: GREGORIAN_CALENDAR });
function record(n: number, type: string, title: string, statements: Subject['statements']): Subject {
  return {
    id: id(n),
    context: candidateContext,
    type,
    revision: 1,
    release,
    resolution: {},
    relationCounts: {},
    labels: { en: title },
    aliases: {},
    descriptions: {},
    sourceRecords: [],
    statements,
  };
}
const film = record(1, 'schema:Movie', 'Dusk Signals', {
  'schema:musicBy': [recordedFact(101, 'schema:musicBy', id(10)), recordedFact(102, 'schema:musicBy', id(11))],
  'schema:inLanguage': [recordedFact(103, 'schema:inLanguage', 'ja')],
  'schema:datePublished': [recordedFact(104, 'schema:datePublished', date('+2024-05-16T00:00:00Z', 11))],
  'schema:duration': [
    recordedFact(105, 'schema:duration', { amount: '+5760', unit: 'http://www.wikidata.org/entity/Q11574' }),
  ],
});
const song = record(2, 'schema:MusicRecording', 'Cloud Atlas Road', {
  'schema:byArtist': [
    recordedFact(201, 'schema:byArtist', id(10)),
    {
      ...recordedFact(202, 'schema:byArtist', id(14)),
      qualifiers: [
        {
          property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
          value: { type: 'value', content: { amount: '+1', unit: '1' } },
        },
      ],
    },
  ],
  'schema:musicBy': [recordedFact(203, 'schema:musicBy', id(12)), recordedFact(204, 'schema:musicBy', id(15))],
  'schema:inLanguage': [recordedFact(205, 'schema:inLanguage', 'ja')],
  'schema:datePublished': [recordedFact(206, 'schema:datePublished', date('+2023-00-00T00:00:00Z', 9))],
});
const sparse = record(3, 'schema:MusicRecording', 'Cloud Atlas Road', {});
const typeLabel = (item: Subject, locale: string) => pageText(bundledRelease.types[item.type]?.labels, locale);
const project = (item: Subject, locale: string) => comparisonRecord(item, related, typeLabel(item, locale), locale);
const Inspect: Evidence = ({ address, locale, title }) => {
  const item = address.id === film.id ? film : song;
  const statement = item.statements[address.property]?.find((row) => row.id === address.statement);
  if (!statement) return null;
  return (
    <ValueExplanationPage
      embedded
      locale={locale}
      result={{
        kind: 'ready',
        page: {
          id: item.id,
          title: pageText(item.labels, locale),
          typeLabel: typeLabel(item, locale),
          context: item.context,
          propertyLabel: pageText(related[address.property]?.labels, locale),
          labels: { 'schema:citation': pageText(bundledRelease.properties['schema:citation']?.labels, locale) },
          href: subjectHref({ id: item.id, label: title }, locale).href,
          related,
          statement,
        },
      }}
    />
  );
};
function Example({ firstFailure = false }: { firstFailure?: boolean }) {
  const locale = getLocale();
  const title = film.labels.en!;
  const fail = useRef(firstFailure);
  return (
    <PatternStory visitor="Signed Out" path={subjectHref({ id: film.id, label: title }, locale).href}>
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <SubjectComparison
          source={film}
          id={film.id}
          title={title}
          context={film.context}
          locale={locale}
          reader={null}
          search={async (text) => {
            const query = pollSubjectLookup(text, location.origin);
            return [film, song, sparse]
              .filter((item) =>
                query.kind === 'exact'
                  ? item.id === query.subjectId
                  : query.kind === 'name' && item.labels.en!.toLowerCase().includes(text.toLowerCase()),
              )
              .map((item) => ({
                id: item.id,
                title: item.labels.en!,
                types: [item.type],
                typeLabel: typeLabel(item, locale).text,
                cover: null,
              }));
          }}
          read={async ({ other }) => {
            if (fail.current) {
              fail.current = false;
              return null;
            }
            return { left: project(film, locale), right: project(other === song.id ? song : sparse, locale) };
          }}
          evidence={Inspect}
        />
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Work Relationships/Compare entries',
  id: 'catalogue-subject-comparison',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Choose: Story = {};

async function openComparison(canvasElement: HTMLElement) {
  const summary = await within(canvasElement).findByText(m.subject_compare_open(), {}, { timeout: 12000 });
  await userEvent.click(summary);
  const compare = within(summary.closest('details')!);
  const field = await compare.findByRole('combobox', {}, { timeout: 8000 });
  return { compare, field };
}

async function chooseRecording(canvasElement: HTMLElement) {
  const { compare, field } = await openComparison(canvasElement);
  await userEvent.type(field, 'Cloud');
  const choices = await within(canvasElement.ownerDocument.body).findAllByRole('option');
  await userEvent.click(choices[0]!);
  return compare;
}

export const FilmAndRecording: Story = {
  play: async ({ canvasElement }) => {
    const compare = await chooseRecording(canvasElement);
    const table = await compare.findByRole('table');
    const both = within(table).getByText(m.subject_compare_shared()).closest('tbody')!;
    const different = within(table).getByText(m.subject_compare_different()).closest('tbody')!;
    await expect(both.querySelectorAll('[href*="' + id(10) + '"]')).toHaveLength(2);
    await expect(within(different).getAllByText('Sam Rivera')).toHaveLength(2);
    await expect(different.querySelector('[href*="' + id(11) + '"]')).toBeVisible();
    await expect(different.querySelector('[href*="' + id(12) + '"]')).toBeVisible();
    await expect(table.innerHTML).not.toContain(id(15));
    await expect(table.innerHTML).not.toContain('Unrevealed performer');
  },
};

export const Retry: Story = {
  args: { firstFailure: true },
  play: async ({ canvasElement }) => {
    const compare = await chooseRecording(canvasElement);
    await compare.findByRole('button', { name: m.subject_section_retry() });
    await expect(compare.queryByRole('table')).toBeNull();
    await expect(compare.getByRole('combobox')).toHaveValue('');
  },
};

/** Mounted route, exact preview, both current page reads and statement visits use the ordinary Web owners. */
export const AlbumAndConcert: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={catalogueContributor}
      credentialMode="session"
      path={subjectHref({ id: musicSubjects.album.id, label: musicSubjects.album.labels.en! }, getLocale()).href}
      audienceFixture="music"
      ratingsFixture="subject-ratings-global"
    />
  ),
  play: async ({ canvasElement }) => {
    const { compare, field } = await openComparison(canvasElement);
    await userEvent.type(field, musicSubjects.event.id);
    const option = await within(canvasElement.ownerDocument.body).findByRole('option', {
      name: /An Evening at North Quay/,
    });
    await userEvent.click(option);
    const table = await compare.findByRole('table', {}, { timeout: 8000 });
    await expect(within(table).getAllByText('Mina Kato')).toHaveLength(2);
    await userEvent.click(compare.getByRole('button', { name: m.screen_episode_reader_inspect() }));
    const performer = () => compare.getByRole('link', { name: /An Evening at North Quay.*Mina Kato/ });
    const destination = performer().getAttribute('href');
    await userEvent.click(performer());
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await within(dialog).findByText('Mina Kato', {}, { timeout: 8000 });
    await userEvent.click(within(dialog).getByRole('button', { name: m.subject_compare_return() }));
    await waitFor(() => expect(performer()).toHaveFocus(), { timeout: 8000 });
    await expect(performer()).toHaveAttribute('href', destination);
  },
};
