import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { pickText } from '@rezics/composition';
import { chooseSelectOptionByName, expectSelectValue } from '../../support/select-option';
import {
  anime,
  animeEpisodes,
  animeSeasons,
  animeSpecial,
  animeSummary,
} from '../../../kernel/fixtures/anime-showcase';
import { selectAnimeShowcase } from '../../../kernel/fake/anime-showcase';
import { unitSymbols } from '../../../subject/quantity-presentation';
import { subjectHref } from '../../../subject/subject-href';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { SpecialistVisit } from '../../../features/catalogue/specialist-visit';
import { screenCreatePath } from '../../../features/catalogue/screen-create-location';
import { ScreenProfile } from '../../../features/catalogue/screen-profile-view';
import { screenName } from '../../../features/catalogue/screen-profile';
import { screenProfileFixture, type ScreenScenario } from '../../../kernel/fake/catalogue-screen-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';
import type { Release } from '@rezics/definitions';

function ScreenStory({
  scenario = 'ready',
  correction = false,
  type = 'schema:Movie',
  parent,
}: {
  scenario?: ScreenScenario;
  correction?: boolean;
  type?: string;
  parent?: 'schema:TVSeries' | 'schema:TVSeason';
}) {
  const locale = getLocale();
  const fixture = useMemo(
    () => screenProfileFixture(scenario, locale, correction, type, parent),
    [scenario, locale, correction, type, parent],
  );
  return (
    <PatternStory
      path={correction ? `/subjects/${fixture.id}/the-observatory/screen` : '/catalogue/screen'}
      visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        <SpecialistVisit>
          <ScreenProfile
            locale={locale}
            id={correction ? fixture.id : undefined}
            series={parent ? fixture.id : undefined}
            part={type === 'schema:TVSeason' ? type : 'schema:Episode'}
            session={scenario === 'signed-out' ? 'signed-out' : 'signed-in'}
            transport={fixture.transport}
            onNavigate={() => {
              /* Keep the exact ordinary-reader link visible. */
            }}
            search={async () => [
              {
                id: '00000000-0000-4000-8000-000000000301',
                title: 'Observatory season',
                types: ['schema:TVSeason'],
                typeLabel: 'Season',
                cover: null,
              },
              {
                id: '00000000-0000-4000-8000-000000000302',
                title: 'A. Observer',
                types: ['schema:Person'],
                typeLabel: 'Person',
                cover: null,
              },
            ]}
          />
        </SpecialistVisit>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Screen Works/Film Television and Episode Editor',
  id: 'pages-catalogue-film-television-and-episode-editor',
  component: ScreenStory,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component: 'Start a blank screen entry or review the credits and running time of an existing episode.',
      },
    },
  },
} satisfies Meta<typeof ScreenStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SeasonOfSeries: Story = {
  args: { type: 'schema:TVSeason', parent: 'schema:TVSeries' },
};
export const SpecialInSeason: Story = {
  args: { type: 'schema:Episode', parent: 'schema:TVSeason' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByLabelText(m.screen_episode_position());
    await userEvent.type(input, 'Special 0.5');
    await userEvent.click(canvas.getByRole('button', { name: m.screen_episode_membership_confirm() }));
    await expect(await canvas.findByText(m.screen_episode_membership_confirmed())).toBeVisible();
  },
};
const field = (id: string) => screenName(definitions.release as Release, id, getLocale()).text;
async function chooseField(trigger: HTMLElement, id: string) {
  const type = (definitions.release as Release).types[id];
  const label = type ? pickText(type.labels, getLocale()).text : (unitSymbols[id] ?? field(id));
  await chooseSelectOptionByName(trigger, label);
  await expect(trigger).toHaveTextContent(label);
  await expectSelectValue(trigger, id);
}

async function assertOwnedTarget(control: HTMLElement, region: HTMLElement, document: Document) {
  const rect = control.getBoundingClientRect();
  const bounds = region.getBoundingClientRect();
  const view = document.defaultView!;
  const phoneWidth = document.documentElement.clientWidth < 768;
  const coarsePointer = view.matchMedia('(pointer: coarse)').matches;
  const minimumHeight = phoneWidth || coarsePointer ? 44 : 32;
  await expect(control).toBeVisible();
  await expect(rect.height).toBeGreaterThanOrEqual(minimumHeight);
  if (!phoneWidth && !coarsePointer) await expect(rect.height).toBeLessThan(44);
  await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
  await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
  await expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
}
async function fill(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await chooseField(await canvas.findByRole('combobox', { name: m.catalogue_create_type() }), 'schema:Episode');
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'The observatory');
  const fieldPicker = canvas.getByRole('combobox', { name: m.character_add_fact() });
  const add = within(fieldPicker.closest('fieldset')!).getByRole('button', { name: m.correction_add() });
  for (const property of ['schema:duration', 'schema:episodeNumber', 'schema:isPartOf']) {
    if (property === 'schema:isPartOf') {
      await userEvent.click(canvas.getByRole('button', { name: m.screen_episode_membership_title() }));
    } else {
      await chooseField(fieldPicker, property);
      await userEvent.click(add);
    }
    const section = within(canvas.getByRole('heading', { level: 3, name: field(property) }).closest('section')!);
    if (property === 'schema:duration') {
      await userEvent.type(section.getByRole('textbox', { name: m.correction_amount() }), '+1440');
      await chooseField(
        section.getByRole('combobox', { name: m.correction_unit() }),
        'http://www.wikidata.org/entity/Q11574',
      );
    } else if (property === 'schema:episodeNumber') {
      await userEvent.type(section.getByRole('textbox', { name: m.correction_value() }), '0.5');
    } else {
      await userEvent.type(section.getByRole('combobox', { name: field(property) }), 'Observatory');
      const body = within(canvasElement.ownerDocument.body);
      await userEvent.click(await body.findByRole('option', { name: /Observatory season/ }));
    }
  }
  await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
  return canvas;
}
export const ProgrammeEpisode: Story = {
  name: 'Add one episode of a show',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={catalogueContributor}
      prepareSessionOnEntry
      path={screenCreatePath('schema:Episode')}
    />
  ),
};
export const Route: Story = {
  render: () => (
    <PageStory visitor="Signed In" accountId={catalogueContributor} prepareSessionOnEntry path="/catalogue/screen" />
  ),
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const document = canvasElement.ownerDocument;
    await expect(await canvas.findByRole('heading', { level: 1, name: m.screen_title() })).toBeVisible();
    await expect(canvasElement.querySelectorAll('main#main-content')).toHaveLength(1);
    await chooseField(await canvas.findByRole('combobox', { name: m.catalogue_create_type() }), 'schema:Episode');
    const addField = canvas.getByRole('combobox', { name: m.character_add_fact() });
    const fields = addField.closest('fieldset')!;
    const add = within(fields).getByRole('button', { name: m.correction_add() });
    await assertOwnedTarget(addField, fields, document);
    await assertOwnedTarget(add, fields, document);
    await chooseField(addField, 'schema:director');
    addField.focus();
    await userEvent.tab();
    await expect(add).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    const directorHeading = await canvas.findByRole('heading', { level: 3, name: field('schema:director') });
    const director = within(directorHeading.closest('section')!);
    const qualifier = director.getByRole('combobox', { name: m.correction_add_qualifier() });
    await assertOwnedTarget(qualifier, directorHeading.closest('section')!, document);
    await chooseField(qualifier, 'schema:position');
    const addQualifier = within(qualifier.closest<HTMLElement>('[data-add-part]')!).getByRole('button', {
      name: m.correction_add(),
    });
    await assertOwnedTarget(addQualifier, directorHeading.closest('section')!, document);
    qualifier.focus();
    await userEvent.tab();
    await expect(addQualifier).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const removeQualifier = director.getByRole('button', { name: m.correction_remove_qualifier() });
    const removeFact = director.getByRole('button', { name: m.relation_remove() });
    const citation = director.getByRole('textbox', { name: m.correction_url() });
    for (const action of [removeQualifier, removeFact, citation])
      await assertOwnedTarget(action, directorHeading.closest('section')!, document);
    const url = 'https://example.org/credits/observatory-director';
    await userEvent.type(citation, url);
    await expect(citation).toHaveValue(url);

    removeQualifier.focus();
    await userEvent.keyboard('{Enter}');
    await expect(removeQualifier).not.toBeInTheDocument();
    await expect(citation).toHaveValue(url);
    await expect(removeFact).toBeVisible();
    removeFact.focus();
    await userEvent.keyboard('{Enter}');
    const confirmation = within(
      director.getByRole('group', { name: m.candidate_confirm_title({ action: m.relation_remove() }) }),
    );
    await expect(confirmation.getByRole('button', { name: m.candidate_cancel() })).toHaveFocus();
    await expect(citation).toHaveValue(url);
    const confirm = confirmation.getByRole('button', { name: m.relation_remove() });
    await assertOwnedTarget(confirm, directorHeading.closest('section')!, document);
    await userEvent.tab();
    await expect(confirm).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(directorHeading).not.toBeInTheDocument();

    await chooseField(addField, 'schema:duration');
    await userEvent.click(add);
    const duration = within(
      canvas.getByRole('heading', { level: 3, name: field('schema:duration') }).closest('section')!,
    );
    await userEvent.type(duration.getByRole('textbox', { name: m.correction_amount() }), '+1440');
    await chooseField(
      duration.getByRole('combobox', { name: m.correction_unit() }),
      'http://www.wikidata.org/entity/Q11574',
    );
    await expect(duration.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('+1440');
  },
};
function currentScreen(id: string) {
  const locale = getLocale();
  const { label } = animeSummary(id, locale);
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`${subjectHref({ id, label: label.value }, locale).href}/screen`}
      prepareFixture={() => {
        selectAnimeShowcase('rich');
        return () => selectAnimeShowcase();
      }}
    />
  );
}
export const CurrentRoute: Story = {
  tags: ['!dev'],
  globals: { locale: 'en' },
  render: () => currentScreen(anime.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { name: anime.label, level: 1 });
    await expect(within(heading).getByRole('link')).toHaveAttribute('href', subjectHref(anime, getLocale()).href);
    const task = await within(heading.closest('article')!).findByText(m.screen_credits_parts(), {
      selector: 'summary',
    });
    task.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(task.closest('details')).toHaveAttribute('open'));
    await userEvent.keyboard('{Enter}');
    await expect(task).toHaveFocus();
  },
};
export const Ready: Story = { name: 'Blank screen entry' };
export const Loading: Story = { args: { scenario: 'loading' } };
export const PublicEpisode: Story = {
  args: { correction: true, type: 'schema:Episode', scenario: 'signed-out' },
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('heading', { name: m.candidate_current() });
    const link = within(title.closest('article')!).getByRole('link', { name: m.facts_title() });
    await expect(new URL(link.getAttribute('href')!, 'https://example.test').searchParams.get('return_to')).toContain(
      '/the-observatory/screen#correction-task-facts',
    );
    await expect(canvasElement.querySelector('[data-slot="specialist-task"]')).toBeNull();
    await expect(title).toBeVisible();
  },
};
export const CorrectionLoading: Story = { args: { correction: true, scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { args: { scenario: 'signed-out' } };
export const Unavailable: Story = { args: { scenario: 'definitions-unavailable' } };
export const Saving: Story = {
  args: { scenario: 'saving' },
  play: async ({ canvasElement }) => {
    await fill(canvasElement);
  },
};
export const Created: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      expect.stringContaining('00000000-0000-4000-8000-00000000c001'),
    );
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_denied())).toBeVisible();
  },
};
export const DurationCorrection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const movie = (definitions.release as Release).types['schema:Movie']!;
    await chooseSelectOptionByName(
      await canvas.findByRole('combobox', { name: m.catalogue_create_type() }),
      pickText(movie.labels ?? {}, getLocale()).text,
    );
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'The observatory');
    const name = field('schema:duration');
    await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.character_add_fact() }), name);
    await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    const summary = (await canvas.findByText(m.catalogue_create_invalid())).closest<HTMLElement>('[role="alert"]')!;
    const link = within(summary).getByRole('link', { name });
    const row = canvas.getByRole('heading', { name }).closest('section')!;
    const target = canvasElement.ownerDocument.getElementById(`${row.id}-fact-value`)!;
    await expect(link).toHaveAttribute('href', `#${encodeURIComponent(target.id)}`);
    link.focus();
    await userEvent.keyboard('{Enter}');
    await expect(target.contains(canvasElement.ownerDocument.activeElement)).toBe(true);
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('The observatory');
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_invalid())).toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_conflict())).toBeVisible();
  },
};
export const Retry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
  },
};
export const ReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
  },
};
export const Concealed: Story = { args: { correction: true, scenario: 'concealed' } };
export const Film: Story = { render: () => currentScreen(animeSpecial.id) };
export const Series: Story = { render: () => currentScreen(anime.id) };
export const Season: Story = { render: () => currentScreen(animeSeasons[0]!.id) };
export const Episode: Story = { render: () => currentScreen(animeEpisodes[0]!.id) };
export const Stale: Story = {
  args: { correction: true, scenario: 'stale' },
  play: async (context) => {
    const canvas = await proposeDate(context);
    await expect(await canvas.findByText(m.correction_stale())).toBeVisible();
  },
};
export const Proposed: Story = {
  args: { correction: true },
  play: async (context) => {
    const canvas = await proposeDate(context);
    await expect(await canvas.findByText(m.correction_proposed())).toBeVisible();
  },
};
export const Partial: Story = {
  args: { correction: true, scenario: 'partial' },
  play: async (context) => {
    const canvas = await proposeDate(context, true);
    await expect(await canvas.findByText(m.correction_proposed())).toBeVisible();
    await expect(await canvas.findByText(m.correction_denied())).toBeVisible();
  },
};
async function proposeDate({ canvasElement }: { canvasElement: HTMLElement }, partial = false) {
  const canvas = within(canvasElement);
  const facts = await canvas.findByText(m.facts_title(), { selector: 'summary' });
  facts.focus();
  await userEvent.keyboard('{Enter}');
  await expect(facts.closest('details')).toHaveAttribute('open');
  const heading = (await canvas.findAllByRole('heading', { name: field('schema:datePublished') })).at(-1)!;
  const row = within(heading.closest('section')!);
  await userEvent.click(row.getByRole('button', { name: m.facts_edit_field() }));
  const date = row.getByRole('textbox', { name: m.correction_year() });
  await userEvent.clear(date);
  await userEvent.type(date, '2026');
  await userEvent.click(facts);
  const classification = canvas.getByText(m.screen_classification(), { selector: 'summary' });
  await userEvent.click(classification);
  await expect(classification.closest('details')).toHaveAttribute('open');
  await userEvent.click(classification);
  await userEvent.click(facts);
  await expect(date).toHaveValue('2026');
  if (partial) {
    const languageHeading = canvas.getByRole('heading', { name: field('schema:inLanguage') });
    const languageRow = within(languageHeading.closest('section')!);
    const choices = languageRow.getByRole('combobox', { name: m.facts_choose_value() });
    await chooseSelectOptionByName(choices, /\(en\)/);
    await userEvent.click(languageRow.getByRole('button', { name: m.facts_edit_field() }));
    const value = languageRow.getByRole('textbox', { name: m.correction_value() });
    await userEvent.clear(value);
    await userEvent.type(value, 'ja');
  }
  await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
  return canvas;
}
