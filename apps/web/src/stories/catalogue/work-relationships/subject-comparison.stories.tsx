import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { releaseDigest } from '@rezics/definitions';
import { useRef } from 'react';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import { comparisonHref } from '../../../features/catalogue/subject-comparison/address';
import { SubjectComparison } from '../../../features/catalogue/subject-comparison/entry';
import { comparisonRecord } from '../../../features/catalogue/subject-comparison/model';
import type { Evidence } from '../../../features/catalogue/subject-comparison/table';
import { ValueExplanationPage } from '../../../features/catalogue/value-explanation-page';
import { fieldLabel, pageText, type Related, type Subject } from '../../../features/pages/shared';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { GREGORIAN_CALENDAR } from '../../../subject/time-presentation';
import { classifySubjectInput } from '../../../subject/pasted-reference';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareChapterPlans, prepareExistingPlan } from '../../../kernel/fake/a-chapter-plans';
import { interruptEditionContents } from '../../../kernel/fake/chapter-search';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { longSerial, prepareLongSerial } from '../../../kernel/fixtures/classic-books';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { prepareReadingClub } from '../../../kernel/fake/realm-club';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import {
  fieldnotes,
  fieldnotesCurrent,
  fieldnotesPreview,
  paperClock,
  prepareSoftwareShowcase,
} from '../../../kernel/fake/software-showcase';
import { musicSubjects } from '../../../kernel/fake/music-showcase';
import { PageStory, PatternStory, type PageStoryContext } from '../../page';
import { musicLookup } from '../../support/subject-lookup';
import { chooseSelectOptionByName } from '../../support/select-option';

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
            const query = classifySubjectInput(text, location.origin);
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
    await expect(compare.queryByRole('button', { name: m.subject_compare_export() })).toBeNull();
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
    await expect(compare.getByRole('link', { name: m.subject_compare_link() })).toHaveAttribute(
      'href',
      comparisonHref(getLocale(), { left: musicSubjects.album.id, right: musicSubjects.event.id }),
    );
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

export const DirectEditions: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareBookShowcase}
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
      path={comparisonHref(getLocale(), {
        left: bookEditions[2]!.id,
        right: bookEditions[3]!.id,
        view: 'different',
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const table = await within(canvasElement).findByRole('table', {}, { timeout: 12000 });
    await expect(within(table).getByText('352')).toBeVisible();
    await expect(within(table).getByText('368')).toBeVisible();
    await expect(within(table).queryByText('Mara Chen')).toBeNull();
  },
};

function researchEditions() {
  const requests = prepareStoryServerRequests();
  const books = prepareBookShowcase();
  const notes = prepareKnowledgeCreateFixture(true, bookEditions[2]!.id);
  return () => {
    notes();
    books();
    requests();
  };
}

export const ResearchEditions: Story = {
  name: 'Research · check the page counts and keep a private note',
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      prepareFixture={researchEditions}
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
      path={comparisonHref(getLocale(), { left: bookEditions[2]!.id, right: bookEditions[3]!.id })}
    />
  ),
};

/** A filtered download must not reintroduce shared values or change the evidence behind either edition. */
export const ExportDifferences: Story = {
  ...DirectEditions,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', {}, { timeout: 12000 });
    await userEvent.click(canvas.getByRole('button', { name: m.screen_episode_reader_inspect() }));
    const evidence = [...table.querySelectorAll<HTMLAnchorElement>('a[data-comparison-statement]')].map(
      (link) => link.pathname + link.search,
    );
    await expect(evidence.length).toBeGreaterThan(0);
    const open = canvas.getByRole('button', { name: m.subject_compare_export() });
    await userEvent.click(open);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    const field = within(dialog).getByRole('textbox', {
      name: m.subject_compare_export_title(),
    }) as HTMLTextAreaElement;
    await expect(field.value).toMatch(/352[\s\S]*368/);
    await expect(field.value).not.toContain('Mara Chen');
    const notes = [...field.value.matchAll(/^\[\d+\] [^\n]+\n(https?:\/\/\S+)$/gm)].map(([, link]) => {
      const url = new URL(link!);
      return url.pathname + url.search;
    });
    await expect(notes).toEqual(evidence);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(open).toHaveFocus());
  },
};

export const SoftwareReleases: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={() => prepareSoftwareShowcase({ fileChoices: true })}
      audienceFixture="software"
      path={comparisonHref(getLocale(), {
        left: fieldnotesCurrent.id,
        right: fieldnotesPreview.id,
        needs: 'version-license-distribution-notes-files',
      })}
    />
  ),
};

export const SoftwareApplications: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={() => prepareSoftwareShowcase()}
      audienceFixture="software"
      path={comparisonHref(getLocale(), {
        left: fieldnotes.id,
        right: paperClock.id,
      })}
    />
  ),
};

export const DirectCredits: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      audienceFixture="music"
      ratingsFixture="subject-ratings-global"
      path={comparisonHref(getLocale(), {
        left: musicSubjects.album.id,
        right: musicSubjects.event.id,
        view: 'shared',
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const table = await within(canvasElement).findByRole('table', {}, { timeout: 12000 });
    await expect(within(table).getAllByText('Mina Kato')).toHaveLength(2);
  },
};

let comparisonVisit: PageStoryContext | undefined;
function observeVisit(context: PageStoryContext) {
  comparisonVisit = context;
  return () => {
    if (comparisonVisit === context) comparisonVisit = undefined;
  };
}

function editionContents(
  prepare: () => () => void,
  visitor: 'Signed Out' | 'Signed In' = 'Signed Out',
  accountId: string = catalogueContributor,
) {
  prepareLongSerial();
  return (
    <PageStory
      visitor={visitor}
      {...(visitor === 'Signed In' && { accountId, credentialMode: 'session' as const })}
      onReady={observeVisit}
      prepareFixture={prepare}
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
      path={comparisonHref(getLocale(), {
        left: longSerial.edition,
        right: longSerial.revised,
        needs: 'translator-language',
      })}
    />
  );
}

function interruptedContents() {
  const close = prepareClassicBookFixture();
  const release = interruptEditionContents(longSerial.revised);
  return () => {
    release();
    close();
  };
}

export const EditionContents: Story = {
  name: 'Translations · selected and expanded editions',
  render: () => editionContents(prepareClassicBookFixture),
};

function prepareComparisonPlan() {
  const requests = prepareStoryServerRequests();
  const close = prepareClassicBookFixture();
  const plans = prepareChapterPlans();
  return () => {
    plans();
    close();
    requests();
  };
}

export const ChapterSelection: Story = {
  name: 'Translations · compare one chapter with both entries numbered 3 as a member',
  render: () => editionContents(prepareComparisonPlan, 'Signed In'),
};

export const ClubMeeting: Story = {
  name: 'Translations · plan a meeting in Readers Across Languages',
  render: () =>
    editionContents(
      () => {
        const releasePlan = prepareComparisonPlan();
        const releaseClub = prepareReadingClub();
        return () => {
          releaseClub();
          releasePlan();
        };
      },
      'Signed In',
      realmSettingsOwnerId,
    ),
};

function extendPlan(scenario: Parameters<typeof prepareExistingPlan>[0], withdrawn = false): Story {
  function prepare() {
    const requests = prepareStoryServerRequests();
    const close = prepareClassicBookFixture();
    const release = prepareExistingPlan(scenario, catalogueContributor);
    const restore = withdrawn
      ? interruptEditionContents(longSerial.revised, 3, longSerial.membership(2013))
      : undefined;
    return () => {
      restore?.();
      release();
      close();
      requests();
    };
  }
  return { render: () => editionContents(prepare, 'Signed In') };
}

export const ExtendPrivatePlan = extendPlan('ready');
export const InterruptedAppend = extendPlan('lost');
export const ChangedDuringAppend = extendPlan('stale');
export const WithdrawnBeforeAppend = extendPlan('ready', true);

export const OpenEditionPlan: Story = {
  name: 'Reading plan · reopen a downloaded Lantern Ships plan in Lists',
  render: () => {
    prepareLongSerial();
    return (
      <PageStory
        path="/collections?view=plan"
        visitor="Signed In"
        credentialMode="session"
        accountId={catalogueContributor}
        prepareFixture={prepareComparisonPlan}
      />
    );
  },
};

// Read the directory, the active pair and then the full group before the next request changes.
function planInterruption(withdrawn: boolean) {
  return () => {
    const close = prepareComparisonPlan();
    const release = interruptEditionContents(
      longSerial.revised,
      3,
      withdrawn ? longSerial.membership(2013) : undefined,
    );
    return () => {
      release();
      close();
    };
  };
}

const interruptedPlan = planInterruption(false);
const withdrawnInterlude = planInterruption(true);

export const InterruptedPlan: Story = {
  name: 'Reading plan · retry after returning to all three entries',
  render: () => editionContents(interruptedPlan),
};

export const WithdrawnInterlude: Story = {
  name: 'Reading plan · the second 3 disappears on save',
  render: () => editionContents(withdrawnInterlude, 'Signed In'),
};

export const InterruptedEdition: Story = {
  name: 'Translations · retry the expanded edition in Chapters',
  render: () => editionContents(interruptedContents),
};

export const ChapterReturn: Story = {
  ...EditionContents,
  name: 'Interaction · find a late match and return to the translator comparison',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const placement = (n: number) =>
      canvasElement.querySelector<HTMLAnchorElement>(`a[data-placement="${longSerial.membership(n)}"]`);
    const chapters = await canvas.findByRole('tab', { name: m.book_contents_chapters() }, { timeout: 12000 });
    const visit = comparisonVisit;
    if (!visit) throw new Error('Comparison route did not mount.');
    const href = visit.router.state.location.publicHref;
    await userEvent.click(chapters);
    const more = await canvas.findByRole('button', { name: m.disclosure_show_more() });
    await waitFor(() =>
      expect(placement(2001)?.closest('tr')).toHaveTextContent(m.literary_edition_chapters_unmatched()),
    );
    await userEvent.click(more);
    await waitFor(() => expect(placement(2018)).toHaveFocus());
    await expect(placement(2018)?.closest('tr')).toBe(placement(2001)?.closest('tr'));
    await userEvent.click(placement(2018)!);
    await canvas.findByRole('navigation', { name: m.subject_contents() });
    visit.router.history.back();
    await waitFor(() => expect(placement(2018)).toHaveFocus(), { timeout: 8000 });
    await userEvent.click(canvas.getByRole('tab', { name: m.subject_details() }));
    await expect(visit.router.state.location.publicHref).toBe(href);
    await expect(canvas.getByRole('table')).toHaveTextContent('Elena Park');
  },
};

/** Replacing an edition must not silently move the request to the next visible option. */
export const RequestedEdition: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      onReady={observeVisit}
      prepareFixture={prepareBookShowcase}
      audienceFixture="book"
      ratingsFixture="book-showcase-ratings"
      path={comparisonHref(getLocale(), {
        left: bookEditions[2]!.id,
        right: bookEditions[3]!.id,
        view: 'different',
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const visit = () => {
      if (!comparisonVisit) throw new Error('Comparison route did not mount.');
      return comparisonVisit.router;
    };
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_compare_needs() }, { timeout: 12000 }));
    const editor = within(await body.findByRole('dialog'));
    const choose = (field: string, value: string) => {
      const name = fieldLabel(pageText(bundledRelease.properties[field]!.labels, getLocale()), getLocale()).text;
      return chooseSelectOptionByName(editor.getByRole('combobox', { name }), value);
    };
    await choose('schema:translator', 'Mara Chen');
    await choose('schema:numberOfPages', '368');
    await userEvent.click(editor.getByRole('button', { name: m.subject_compare_title() }));
    await waitFor(() => expect(canvas.getAllByText(m.subject_compare_need_match())).toHaveLength(3));
    const previous = visit().state.location.publicHref;
    const address = new URL(previous, location.origin);
    const needs = address.searchParams.get('needs');
    if (!needs) throw new Error('The comparison lost its requirements.');
    address.searchParams.set('right', bookEditions[11]!.id);
    visit().history.push(address.pathname + address.search);
    await canvas.findByText(m.subject_compare_need_gone(), {}, { timeout: 8000 });
    await expect(canvas.getByText(m.subject_compare_need_unknown())).toBeVisible();
    await expect(canvas.getAllByText(m.subject_compare_need_match())).toHaveLength(2);
    visit().history.back();
    await waitFor(
      () => {
        expect(visit().state.location.publicHref).toBe(previous);
        expect(canvas.getAllByText(m.subject_compare_need_match())).toHaveLength(3);
      },
      { timeout: 8000 },
    );
    visit().history.push(previous + '&needs=pages');
    await canvas.findByRole('heading', { name: m.not_found_heading() }, { timeout: 8000 });
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

/** History carries the two admitted IDs and view. Neither the picker draft nor a statement is a route. */
export const ChangeAndReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      onReady={observeVisit}
      audienceFixture="music"
      ratingsFixture="subject-ratings-global"
      path={comparisonHref(getLocale(), { left: musicSubjects.album.id, right: musicSubjects.event.id })}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await canvas.findByRole('table', {}, { timeout: 12000 });
    const visit = comparisonVisit;
    if (!visit) throw new Error('Comparison route did not mount.');
    const { album, event, recording } = musicSubjects;
    const atPair = (left: string, right: string) =>
      waitFor(
        () => {
          expect(visit.router.state.location.publicHref).toBe(
            comparisonHref(getLocale(), { left, right, view: 'shared' }),
          );
          const columns = within(canvas.getByRole('table')).getAllByRole('columnheader');
          expect(columns[0]!.querySelector('a')?.href).toContain(left);
          expect(columns[1]!.querySelector('a')?.href).toContain(right);
        },
        { timeout: 8000 },
      );
    await chooseSelectOptionByName(
      canvas.getByRole('combobox', { name: m.subject_compare_view() }),
      m.subject_compare_shared(),
    );
    await atPair(album.id, event.id);
    await userEvent.click(canvas.getByRole('button', { name: m.screen_episode_reader_inspect() }));
    const credit = () => canvas.getByRole('link', { name: /An Evening at North Quay.*Mina Kato/ });
    await userEvent.click(credit());
    const inspection = await body.findByRole('dialog');
    await within(inspection).findByText('Mina Kato', {}, { timeout: 8000 });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(credit()).toHaveFocus(), { timeout: 8000 });
    await atPair(album.id, event.id);
    async function replace(label: string, target: string) {
      await userEvent.click(canvas.getByRole('button', { name: label }));
      const dialog = await body.findByRole('dialog');
      await userEvent.type(within(dialog).getByRole('combobox'), target);
      await userEvent.click(await within(dialog).findByRole('option', {}, { timeout: 8000 }));
    }
    await replace(m.subject_compare_change_first(), recording.id);
    await atPair(recording.id, event.id);
    await replace(m.subject_compare_change_second(), album.id);
    await atPair(recording.id, album.id);
    visit.router.history.back();
    await atPair(recording.id, event.id);
    visit.router.history.back();
    await atPair(album.id, event.id);
    visit.router.history.push(visit.router.state.location.publicHref + '&realm=' + id(4));
    await canvas.findByRole('heading', { name: m.not_found_heading() }, { timeout: 8000 });
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.report_copy() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.subject_compare_export() })).toBeNull();
  },
};

const start = () => (
  <PageStory
    visitor="Signed Out"
    audienceFixture="music"
    ratingsFixture="subject-ratings-global"
    path={comparisonHref(getLocale())}
    prepareFixture={musicLookup}
  />
);
export const Start: Story = { render: start };

const sameNameEditions = () => prepareBookShowcase('isbn-comparison');
const editions = () => (
  <PageStory
    visitor="Signed Out"
    audienceFixture="book"
    ratingsFixture="book-showcase-ratings"
    path={comparisonHref(getLocale())}
    prepareFixture={sameNameEditions}
  />
);
export const ChooseEditions: Story = { render: editions };

export const SecondEntryKnown: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      audienceFixture="music"
      ratingsFixture="subject-ratings-global"
      path={comparisonHref(getLocale(), { right: musicSubjects.event.id, view: 'shared' })}
      prepareFixture={musicLookup}
    />
  ),
};
export const InvalidAddress: Story = {
  render: () => <PageStory visitor="Signed Out" path={comparisonHref(getLocale()) + '?left=invalid'} />,
};
export const SameEntry: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      audienceFixture="music"
      ratingsFixture="subject-ratings-global"
      path={comparisonHref(getLocale(), { left: musicSubjects.album.id, right: musicSubjects.album.id })}
      prepareFixture={musicLookup}
    />
  ),
};

export const FromNames: Story = {
  tags: ['!dev', 'interaction'],
  render: start,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const choose = async (label: string, query: string, title: RegExp) => {
      const field = await canvas.findByRole('combobox', { name: label }, { timeout: 12000 });
      await userEvent.type(field, query);
      await userEvent.click(await canvas.findByRole('option', { name: title }, { timeout: 8000 }));
      await canvas.findByRole('link', { name: title }, { timeout: 8000 });
    };
    await choose(m.subject_compare_first(), 'Harbour Sessions', /Harbour Sessions/);
    await choose(m.subject_compare_second(), 'North Quay', /An Evening at North Quay/);
    await chooseSelectOptionByName(
      canvas.getByRole('combobox', { name: m.subject_compare_view() }),
      m.subject_compare_shared(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.subject_compare_title() }));
    await canvas.findByRole('table', {}, { timeout: 8000 });
    await userEvent.click(canvas.getByRole('button', { name: m.subject_compare_swap() }));
    await waitFor(
      () => {
        const columns = within(canvas.getByRole('table')).getAllByRole('columnheader');
        expect(columns[0]!.querySelector('a')?.href).toContain(musicSubjects.event.id);
        expect(columns[1]!.querySelector('a')?.href).toContain(musicSubjects.album.id);
      },
      { timeout: 8000 },
    );
  },
};
