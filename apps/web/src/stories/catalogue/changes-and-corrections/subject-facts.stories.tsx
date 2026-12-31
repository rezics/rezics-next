import { chooseSelectOptionByName, expectSelectValue } from '../../support/select-option';
import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { SubjectFacts } from '../../../features/catalogue/subject-facts-view';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import {
  archiveEdition,
  prepareSerialCheck,
  changeSerialCheck,
  serialEditionTitle,
} from '../../../kernel/fake/book-count-comparison';
import { subjectFactsFixture } from '../../../kernel/fake/subject-facts';
import type { StatementScenario } from '../../../kernel/fake/catalogue-statements';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { book, bookSubjectMap } from '../../../kernel/fixtures/book-showcase';
import { languageName } from '../../../subject/language';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, pagePaths, PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { identifiersProfileFixture, identifiersCitation } from '../../../kernel/fake/catalogue-identifiers-profile';

type Scenario = StatementScenario | 'partial' | 'loading' | 'empty' | 'read-denied' | 'read-unavailable';
function Workspace({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const fixture = useMemo(
    () =>
      subjectFactsFixture(
        ['loading', 'empty', 'read-denied', 'read-unavailable'].includes(scenario)
          ? 'ready'
          : (scenario as StatementScenario | 'partial'),
        locale,
      ),
    [scenario, locale],
  );
  const query = useQuery({
    queryKey: ['subject-facts-story', scenario, locale],
    retry: false,
    queryFn: async () => {
      if (scenario === 'loading') return new Promise<never>(() => {});
      if (scenario === 'read-denied') return { ok: false, reason: 'denied' } as const;
      if (scenario === 'read-unavailable') return { ok: false, reason: 'unavailable' } as const;
      const result = await fixture.transport.read();
      if (scenario === 'empty' && result.ok) {
        result.release = structuredClone(result.release);
        result.release.types[result.public.subject.type]!.properties = [];
      }
      return result;
    },
  });
  if (!query.data)
    return (
      <p role="status" className="p-6">
        {m.candidate_loading()}
      </p>
    );
  return <SubjectFacts initial={query.data} locale={locale} transport={fixture.transport} review={fixture.review} />;
}
function Example({ scenario = 'ready' }: { scenario?: Scenario }) {
  return (
    <PatternStory visitor="Signed In" path={`${pagePaths.subject}/edit`}>
      <AppShell>
        <Workspace scenario={scenario} />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Changes and Corrections/Edit Facts',
  id: 'pages-catalogue-edit-facts',
  component: Example,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The canonical subject’s multi-field workspace reuses the scalar editor controls and existing native-shaped proposal/review seam. Each included changed field keeps its own request and outcome. The stories demonstrate interface behavior; integrated native outcome verification, Web visual review and Root screenshots remain pending. Use locale, theme and viewport globals.',
      },
    },
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

async function editFields(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const locale = getLocale();
  const name = (property: 'schema:datePublished' | 'schema:inLanguage') =>
    pickText(definitions.release.properties[property].labels, locale).text;
  const date = within(await canvas.findByRole('region', { name: name('schema:datePublished') }));
  await expect(date.queryByRole('combobox', { name: m.facts_choose_value() })).toBeNull();
  await userEvent.click(date.getByRole('button', { name: m.facts_edit_field() }));
  const year = date.getByRole('textbox', { name: m.correction_year() });
  await userEvent.clear(year);
  await userEvent.type(year, '1946');
  const language = within(canvas.getByRole('region', { name: name('schema:inLanguage') }));
  await chooseSelectOptionByName(language.getByRole('combobox', { name: m.facts_choose_value() }), /\(en\)/);
  await userEvent.click(language.getByRole('button', { name: m.facts_edit_field() }));
  // Value language is authored data; changing the UI locale never changes this field.
  const value = language.getAllByRole('textbox', { name: m.correction_value() })[0]!;
  await userEvent.clear(value);
  await userEvent.type(value, 'de');
  return canvas;
}
async function submitFields(canvasElement: HTMLElement) {
  const canvas = await editFields(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
  return canvas;
}
export const Current: Story = {};

function publishedDatePath() {
  const locale = getLocale();
  const label = pickText(bookSubjectMap.get(book.id)!.labels, locale).text;
  return `${subjectHref({ id: book.id, label }, locale).href}/edit`;
}
export const FindAPublishedDate: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareSessionOnEntry
      prepareFixture={prepareBookShowcase}
      path={publishedDatePath()}
    />
  ),
  play: async ({ canvasElement }) => {
    const property = 'schema:datePublished';
    const label = pickText(definitions.release.properties[property].labels, getLocale()).text;
    const row = within(await within(canvasElement).findByRole('region', { name: label }));
    const action = row.getByRole('link', { name: m.facts_edit_field() });
    const entry = new URL(action.getAttribute('href')!, 'https://rezics.invalid');
    expect(entry.pathname).toBe('/auth/sign-in');
    const returnTo = new URL(entry.searchParams.get('return_to')!, entry);
    expect(returnTo.pathname).toBe(new URL(publishedDatePath(), entry).pathname);
    expect(returnTo.searchParams.get('property')).toBe(property);
    expect(returnTo.searchParams.get('statement')).toBe(bookSubjectMap.get(book.id)!.statements[property]![0]!.id);
    expect(row.queryByRole('textbox')).toBeNull();
  },
};
export const AdditionalLanguage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = pickText(definitions.release.properties['schema:inLanguage'].labels, getLocale()).text;
    const language = within(await canvas.findByRole('region', { name: label }));
    await userEvent.click(language.getByRole('button', { name: m.facts_add_value() }));
    await userEvent.type(language.getByRole('textbox', { name: m.correction_value() }), 'de');
    language.getByRole('button', { name: m.correction_cite_url() }).focus();
    await userEvent.keyboard('{Enter}');
    const url = language.getByRole('textbox', { name: m.correction_url() });
    await expect(url).toHaveFocus();
    await userEvent.type(url, 'https://example.org/editions/de{Enter}');
    await userEvent.click(language.getByRole('button', { name: m.facts_compare() }));
    const review = within(canvas.getByRole('region', { name: m.facts_review_title() }));
    await expect(review.getByRole('region', { name: m.facts_review_current() })).toHaveTextContent('fr');
    await expect(review.getByRole('region', { name: m.facts_addition() })).toHaveTextContent(
      'https://example.org/editions/de',
    );
    await expect(review.getByRole('heading', { name: label, level: 3 })).toHaveFocus();
  },
};
export const ExactCurrentValue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = pickText(definitions.release.properties['schema:inLanguage'].labels, getLocale()).text;
    const field = within(await canvas.findByRole('region', { name: label }));
    const select = field.getByRole('combobox', { name: m.facts_choose_value() });
    await expect(select).toHaveAccessibleName(m.facts_choose_value());
    await expect(field.getByRole('button', { name: m.facts_edit_field() })).toBeDisabled();
    await chooseSelectOptionByName(select, /\(fr\)/);
    await expect(select).toHaveTextContent('(fr)');
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    await expect(field.getAllByRole('textbox', { name: m.correction_value() })[0]!).toHaveValue('fr');
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const Denied: Story = { args: { scenario: 'read-denied' } };
export const Unavailable: Story = {
  args: { scenario: 'read-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.correction_reload() }));
    await expect(canvas.findByRole('button', { name: m.facts_submit() })).resolves.toBeVisible();
  },
};
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    await editFields(canvasElement);
  },
};
export const ReviewAndRevise: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editFields(canvasElement);
    const review = canvas.getByRole('button', { name: m.facts_review() });
    review.focus();
    await userEvent.keyboard('{Enter}');
    const comparison = canvas.getByRole('region', { name: m.facts_review_title() });
    expect(comparison).toHaveFocus();
    expect(comparison.scrollWidth).toBeLessThanOrEqual(comparison.clientWidth + 1);
    const fields = within(comparison).getAllByRole('button', { name: m.facts_review_open_field() });
    expect(fields).toHaveLength(2);
    await userEvent.click(fields[0]!);
    expect(canvas.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
    expect(within(comparison).getByText(m.facts_review_stale())).toBeVisible();
    await userEvent.click(review);
    expect(comparison).toHaveFocus();
    expect(canvas.getByRole('button', { name: m.facts_submit() })).toBeEnabled();
  },
};
export const Unchanged: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = pickText(definitions.release.properties['schema:datePublished'].labels, getLocale()).text;
    const date = within(await canvas.findByRole('region', { name: label }));
    await userEvent.click(date.getByRole('button', { name: m.facts_edit_field() }));
    await expect(canvas.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
    await expect(date.getByText(m.facts_unchanged())).toBeVisible();
  },
};
export const Submitted: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await submitFields(canvasElement);
    await expect(canvas.findByText(m.facts_results({ count: 2 }))).resolves.toBeVisible();
    const links = canvas.getAllByRole('link', { name: m.correction_review() });
    await userEvent.click(links[0]!);
    await expect(canvas.findByRole('heading', { name: m.candidate_proposed() })).resolves.toBeVisible();
    await expect(canvas.findByRole('heading', { name: m.candidate_title() })).resolves.toBeVisible();
    await expect(canvas.getByRole('heading', { level: 1, name: m.candidate_review() })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: m.facts_title() })).toBeVisible();
  },
};
export const PartialResults: Story = {
  args: { scenario: 'partial' },
  play: async ({ canvasElement }) => {
    const canvas = await submitFields(canvasElement);
    await expect(canvas.findByText(m.facts_results({ count: 1 }))).resolves.toBeVisible();
    await expect(canvas.findByText(m.correction_denied())).resolves.toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'stale' },
  play: async ({ canvasElement }) => {
    const canvas = await submitFields(canvasElement);
    await waitFor(() => expect(canvas.getAllByText(m.correction_stale())).toHaveLength(2));
    const date = pickText(definitions.release.properties['schema:datePublished'].labels, getLocale()).text;
    const language = pickText(definitions.release.properties['schema:inLanguage'].labels, getLocale()).text;
    const board = within(canvas.getByRole('region', { name: m.facts_result_board() }));
    const open = board.getByRole('button', { name: m.rwfactboard_open({ field: date }) });
    open.focus();
    await userEvent.keyboard('{Enter}');
    const dateField = within(canvas.getByRole('region', { name: date }));
    await expect(
      dateField.getByText(m.facts_private(), { exact: false, selector: '[data-fact-holder]' }),
    ).toHaveFocus();
    const year = dateField.getByRole('textbox', { name: m.correction_year() });
    await userEvent.clear(year);
    await userEvent.type(year, '1947');
    const next = dateField.getByRole('button', {
      name: m.rwfactboard_next({ field: `${language} · ${languageName('en', getLocale())} (en)` }),
    });
    next.focus();
    await userEvent.keyboard('{Enter}');
    const other = within(canvas.getByRole('region', { name: language }));
    await expect(other.getByText(m.facts_private(), { exact: false, selector: '[data-fact-holder]' })).toHaveFocus();
    await expect(other.getAllByRole('textbox', { name: m.correction_value() })[0]!).toHaveValue('de');
    const back = other.getByRole('button', { name: m.rwfactboard_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const review = within(canvas.getByRole('region', { name: m.facts_review_title() }));
    await expect(review.getByRole('heading', { name: language, level: 3 })).toHaveFocus();
    await expect(year).toHaveValue('1947');
    await expect(canvas.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await submitFields(canvasElement);
    await waitFor(() => expect(canvas.getAllByText(m.correction_invalid())).toHaveLength(2));
  },
};
export const UncertainRetry: Story = {
  args: { scenario: 'lost-response' },
  play: async ({ canvasElement }) => {
    const canvas = await submitFields(canvasElement);
    await waitFor(() => expect(canvas.getAllByText(m.facts_uncertain())).toHaveLength(2));
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    await expect(canvas.findByText(m.facts_results({ count: 2 }))).resolves.toBeVisible();
  },
};

// Additive UNRUN examples. Existing scenarios above retain their original fixtures and play functions.
function IndependentExample() {
  return (
    <PatternStory visitor="Signed In">
      <AppShell>
        <section aria-label="First mounted workspace">
          <Workspace scenario="ready" />
        </section>
        <section aria-label="Second mounted workspace">
          <Workspace scenario="ready" />
        </section>
      </AppShell>
    </PatternStory>
  );
}

async function independentKeyboard(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const label = pickText(definitions.release.properties['schema:inLanguage'].labels, getLocale()).text;
  const firstWorkspace = within(await canvas.findByRole('region', { name: 'First mounted workspace' }));
  const secondWorkspace = within(canvas.getByRole('region', { name: 'Second mounted workspace' }));
  const firstRegion = await firstWorkspace.findByRole('region', { name: label });
  const secondRegion = await secondWorkspace.findByRole('region', { name: label });
  const first = within(firstRegion);
  const second = within(secondRegion);
  const firstSelect = first.getByRole('combobox', { name: m.facts_choose_value() });
  const secondSelect = second.getByRole('combobox', { name: m.facts_choose_value() });
  await expect(firstSelect.id).not.toBe(secondSelect.id);
  await chooseSelectOptionByName(secondSelect, /\(fr\)/);
  await expect(first.getByRole('button', { name: m.facts_edit_field() })).toBeDisabled();
  await expectSelectValue(firstSelect, '');
  await chooseSelectOptionByName(firstSelect, /\(en\)/);
  const firstEdit = first.getByRole('button', { name: m.facts_edit_field() });
  firstEdit.focus();
  await expect(firstEdit).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(second.queryByRole('checkbox', { name: m.facts_include() })).toBeNull();
  const secondEdit = second.getByRole('button', { name: m.facts_edit_field() });
  secondEdit.focus();
  await userEvent.keyboard('{Enter}');
  const firstInclude = first.getByRole('checkbox', { name: m.facts_include() });
  const secondInclude = second.getByRole('checkbox', { name: m.facts_include() });
  const includeInputs: HTMLInputElement[] = [];
  for (const [region, control] of [
    [firstRegion, firstInclude],
    [secondRegion, secondInclude],
  ]) {
    const input = control!.parentElement!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    includeInputs.push(input);
    const label = region!.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`)!;
    await expect(label).toHaveTextContent(m.facts_include());
    await expect(canvasElement.ownerDocument.getElementById(label.htmlFor)).toBe(input);
    await expect(control).toHaveAccessibleName(m.facts_include());
  }
  await expect(includeInputs[0]!.id).not.toBe(includeInputs[1]!.id);
  await expect(first.getAllByRole('textbox', { name: m.correction_value() })[0]!).toHaveValue('en');
  await expect(second.getAllByRole('textbox', { name: m.correction_value() })[0]!).toHaveValue('fr');
  secondInclude.focus();
  await expect(secondInclude).toHaveFocus();
  await userEvent.keyboard('[Space]');
  await expect(secondInclude).not.toBeChecked();
  await expect(firstInclude).toBeChecked();
  const value = second.getAllByRole('textbox', { name: m.correction_value() })[0]!;
  await userEvent.clear(value);
  await userEvent.type(value, 'de');
  await expect(first.getAllByRole('textbox', { name: m.correction_value() })[0]!).toHaveValue('en');
  await expect(firstWorkspace.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
  await expect(secondWorkspace.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
  secondInclude.focus();
  await userEvent.keyboard('[Space]');
  await userEvent.click(secondWorkspace.getByRole('button', { name: m.facts_review() }));
  await expect(secondWorkspace.getByRole('button', { name: m.facts_submit() })).toBeEnabled();
  await expect(firstWorkspace.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
  return [firstRegion, secondRegion];
}

async function phoneTargets(regions: HTMLElement[]) {
  for (const region of regions) {
    const bounds = region.getBoundingClientRect();
    await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1);
    for (const control of region.querySelectorAll<HTMLElement>('button, select, a, [role="checkbox"]')) {
      // StatementFields owns its separate controls and acceptance; inspect this family's controls.
      const fieldset = control.closest('fieldset');
      if (fieldset && region.contains(fieldset)) continue;
      const rect = control.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      await expect(rect.height).toBeGreaterThanOrEqual(44);
      await expect(rect.width).toBeGreaterThanOrEqual(44);
      await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
      await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
    }
  }
}

export const IndependentKeyboard: Story = {
  render: () => <IndependentExample />,
  play: async ({ canvasElement }) => {
    await independentKeyboard(canvasElement);
  },
};

export const Independent: Story = {
  render: () => <IndependentExample />,
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: two actual workspaces and independent keyboard selection/inclusion. Browser, native and visual acceptance remain deferred.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await phoneTargets(await independentKeyboard(canvasElement));
  },
};

const longFieldLabel =
  'Exact catalogue match for the complete original annotated edition, including its full bibliographic identity, original language and statement-level evidence';
const longSelectedValue =
  'https://catalogue.example/editions/' +
  'the-complete-original-annotated-edition-'.repeat(10) +
  '?record=A%2Fb&language=ja#original';
const longCitation =
  'https://archive.example/records/' + 'unabridged-source-catalogue-'.repeat(8) + '?scan=original%2Fpage-24#citation';
const chosenStatement = '00000000-0000-4000-8000-00000000d113';

function LongEvidenceWorkspace() {
  const locale = getLocale();
  const fixture = useMemo(() => identifiersProfileFixture('ready', locale), [locale]);
  const query = useQuery({
    queryKey: ['subject-facts-family-long', locale],
    retry: false,
    queryFn: async () => {
      const result = await fixture.transport.read();
      if (!result.ok) return result;
      // Explicit supplied-data variants, using the same installed reader and controls.
      const read = structuredClone(result);
      read.release.properties['schema:sameAs']!.labels = { [locale]: longFieldLabel };
      const first = read.public.subject.statements['schema:sameAs']![0]!;
      const second = structuredClone(first);
      second.id = chosenStatement;
      second.value = { type: 'value', content: longSelectedValue };
      second.qualifiers = [
        {
          property: { id: 'schema:name', data_type: 'monolingualtext' },
          value: { type: 'value', content: { text: 'Édition originale intégrale', language: 'fr' } },
        },
      ];
      second.references[0]!.parts[0]!.value = { type: 'value', content: longCitation };
      read.public.subject.statements['schema:sameAs']!.push(second);
      return read;
    },
  });
  if (!query.data)
    return (
      <p role="status" className="p-6">
        {m.candidate_loading()}
      </p>
    );
  return <SubjectFacts initial={query.data} locale={locale} transport={fixture.transport} review={fixture.review} />;
}

export const LongSelectedEvidence: Story = {
  render: () => (
    <PatternStory visitor="Signed In">
      <AppShell>
        <LongEvidenceWorkspace />
      </AppShell>
    </PatternStory>
  ),
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: full long labels, two ordered selected assertions, French qualifier and Japanese citation text. Current evidence remains immutable beside the explicit private draft. Geometry and focus assertions await browser execution.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = await canvas.findByRole('region', { name: longFieldLabel });
    const field = within(region);
    const current = field.getByRole('heading', { name: m.candidate_current() }).closest('section')!;
    const evidence = [...current.querySelectorAll(':scope > ol > li')];
    await expect(evidence).toHaveLength(2);
    await expect(evidence[1]!).toHaveTextContent(longSelectedValue);
    await expect(evidence[1]!.querySelector('[lang="fr"]')).toHaveTextContent('Édition originale intégrale');
    await expect(evidence[1]!.querySelector('[lang="ja"]')).toHaveTextContent('原本の書誌');
    await expect(
      [...evidence[1]!.querySelectorAll<HTMLAnchorElement>('a')].map((link) => link.getAttribute('href')),
    ).toEqual([longSelectedValue, longCitation]);
    await expect(evidence[0]!.querySelector('a')).toHaveAttribute('href', identifiersCitation);
    await phoneTargets([region]);
    await userEvent.click(evidence[1]!.querySelector('summary')!);
    const citation = within(evidence[1] as HTMLElement).getByRole('link', { name: longCitation });
    await userEvent.keyboard('{Tab}');
    citation.focus();
    await expect(citation).toHaveFocus();
    await waitFor(() => expect(getComputedStyle(citation).outlineStyle).not.toBe('none'));
    const source = field.getByRole('combobox', { name: m.facts_choose_value() });
    await chooseSelectOptionByName(source, /record=A%2Fb&language=ja#original/);
    await expectSelectValue(source, chosenStatement);
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    const value = field.getAllByRole('textbox', { name: m.correction_url() })[0]!;
    await expect(value).toHaveValue(longSelectedValue);
    await userEvent.clear(value);
    await userEvent.type(value, 'https://catalogue.example/explicit-private-draft');
    await expect(current).toHaveTextContent(longSelectedValue);
    await expect(current).not.toHaveTextContent('https://catalogue.example/explicit-private-draft');
    await phoneTargets([region]);
  },
};

export const CheckSerialChapters: Story = {
  name: 'Check an edition against a public serial',
  parameters: {
    docs: {
      description: {
        story:
          'The edition says 40. You typed 41. Look beyond the empty first page and explicitly check a linked original with 39 publicly readable chapters. Try using the number, restoring your draft or reviewing the change before saving. Only this simulated visit changes.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={catalogueContributor}
      credentialMode="session"
      prepareSessionOnEntry
      path={`${subjectHref({ id: archiveEdition, label: serialEditionTitle }, getLocale()).href}/edit?property=rezics%3AchapterCount`}
      prepareFixture={prepareSerialCheck}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.facts_edit_field() }, { timeout: 15_000 }));
    const amount = canvas.getByRole('textbox', { name: m.correction_amount() });
    await userEvent.clear(amount);
    await userEvent.type(amount, '41');
    await userEvent.click(canvas.getByRole('button', { name: m.book_count_serial_check() }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName(2) }));
    const inspect = await canvas.findByRole('button', { name: m.book_count_serial_inspect() });
    await expect(canvas.queryByRole('button', { name: m.book_count_serial_use({ count: '39' }) })).toBeNull();
    await userEvent.click(inspect);
    await expect(await canvas.findByRole('button', { name: m.book_count_serial_use({ count: '39' }) })).toBeVisible();
    await expect(amount).toHaveValue('41');
  },
};

export const RestrictedDuringSerialReview: Story = {
  ...CheckSerialChapters,
  name: 'A chapter disappears from the same publication during review',
  parameters: {
    docs: {
      description: {
        story:
          'One chapter becomes unavailable after review. The release and opening do not change. Try checking again for 38 readable chapters or restoring your draft of 41.',
      },
    },
  },
  play: async (context) => {
    await CheckSerialChapters.play!(context);
    const { canvas, userEvent } = context;
    const citation = 'https://example.org/harbour';
    await userEvent.click(canvas.getByRole('button', { name: m.correction_cite_url() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.correction_url() }), citation);
    await userEvent.click(canvas.getByRole('button', { name: m.book_count_serial_use({ count: '39' }) }));
    const save = canvas.getByRole('button', { name: m.book_count_save() });
    await expect(save).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
    const attempts = changeSerialCheck('restricted');
    await userEvent.click(save);
    await expect(await canvas.findByText(m.book_count_serial_stale())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(citation);
    await expect(save).toBeDisabled();
    await expect(attempts()).toBe(0);
  },
};

export const SerialCheckRecovery: Story = {
  ...CheckSerialChapters,
  name: 'Keep an edition draft when the page expires and editing closes',
  parameters: {
    docs: {
      description: {
        story:
          'A fresh check loses its page. After choosing the book again, the editor loses permission to save. The original draft and independently entered citation stay in the form.',
      },
    },
  },
  play: async (context) => {
    await CheckSerialChapters.play!(context);
    const { canvas, userEvent } = context;
    const url = 'https://example.org/edition';
    const use = { name: m.book_count_serial_use({ count: '39' }) };
    await userEvent.click(canvas.getByRole('button', { name: m.correction_cite_url() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.correction_url() }), url);
    await userEvent.click(canvas.getByRole('button', use));
    const attempts = changeSerialCheck('expired-page');
    await userEvent.click(canvas.getByRole('button', { name: m.book_count_serial_refresh() }));
    await expect(await canvas.findByText(m.book_count_serial_missing())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('41');
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_catalogues_first() }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName(2) }));
    await userEvent.click(await canvas.findByRole('button', { name: m.book_count_serial_inspect() }));
    await userEvent.click(await canvas.findByRole('button', use));
    changeSerialCheck('read-only');
    await userEvent.click(canvas.getByRole('button', { name: m.correction_reload() }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: m.book_count_serial_refresh() })).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: m.book_count_serial_restore() + ' · 41' }));
    await expect(canvas.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('41');
    await expect(canvas.getByRole('heading', { name: m.book_count_draft() })).toHaveFocus();
    await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(url);
    await expect(canvas.getByRole('button', { name: m.book_count_save() })).toBeDisabled();
    await expect(attempts()).toBe(0);
  },
};
