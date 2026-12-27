import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useEffect, useMemo } from 'react';
import { fromPlainText } from '@rezics/document';
import { pickText } from '@rezics/composition';
import { RecipeEditor } from '../../../features/catalogue/recipe-editor-view';
import {
  recipeCookingExample,
  recipeExample,
  recipeFixture,
  recipeId,
  ingredientId,
  dietId,
  type RecipeScenario,
} from '../../../kernel/fake/recipe-editor';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';
import {
  createObserver,
  recoverLanguageRow,
  retryLanguageRecovery,
  type ObserveCreate,
} from '../catalogue-language-row-recovery';

function RecipeStory({
  scenario = 'ready',
  correction = false,
  signedOut = false,
  onCreate,
  onFixture,
  evidenceReview = false,
  method,
  cooking,
}: {
  scenario?: RecipeScenario;
  correction?: boolean;
  evidenceReview?: boolean;
  method?: 'original' | 'revised' | 'missing';
  cooking?: 'measured' | 'wording' | 'salad' | 'tart';
  signedOut?: boolean;
  onCreate?: ObserveCreate;
  onFixture?: (fixture: ReturnType<typeof recipeFixture>) => void;
}) {
  const locale = getLocale();
  const subject =
    cooking === 'tart'
      ? '00000000-0000-4000-8000-00000000f006'
      : cooking === 'salad'
        ? '00000000-0000-4000-8000-00000000f005'
        : recipeId;
  const fixture = useMemo(
    () => recipeFixture(correction ? 'ready' : scenario, locale, subject),
    [scenario, locale, correction, subject],
  );
  useEffect(() => onFixture?.(fixture), [fixture, onFixture]);
  const transport = useMemo(
    () =>
      correction
        ? {
            ...fixture.corrections,
            readMethod: async (id: string) => (method === 'missing' ? undefined : fixture.documents.get(id)),
            load: async () => {
              const item = cooking ? recipeCookingExample(fixture, cooking) : recipeExample();
              if (evidenceReview) {
                const evidence = item.statements['schema:recipeIngredient']![0]!.references;
                evidence[0]!.parts.push({
                  ...structuredClone(evidence[0]!.parts[0]!),
                  property: { id: 'schema:sameAs' },
                });
                evidence.push(structuredClone(evidence[0]!));
              }
              const revised = method === 'revised';
              if (method) {
                const steps = [
                  'Soften the onions in the pot.',
                  'Stir the soup.',
                  'Add the lentils, diced carrots and vegetable stock.',
                  'Stir the soup.',
                  'Spoon the soup into bowls and scatter the parsley on top.',
                ];
                if (revised) steps.splice(1, 0, 'Set aside a spoonful of onions for the bowls.');
                let block = 0;
                item.statements['schema:recipeInstructions']![0]!.value = {
                  type: 'value',
                  content: {
                    language: 'en',
                    licence: 'CC-BY-4.0',
                    document: fromPlainText(steps.join('\n'), 'text', () => 'soup-' + ++block),
                  },
                };
              }
              await fixture.transport.create({ item, key: crypto.randomUUID() });
              if (method) {
                // A fresh visit must see stable identities, even for identical paragraphs.
                const subject = fixture.publicRead.subject;
                const row = subject.statements['schema:recipeInstructions']![0]!;
                const ref = row.value.content as { document: string; digest: string };
                const doc = fixture.documents.get(ref.document)!;
                fixture.documents.delete(ref.document);
                subject.revision = revised ? 44 : 43;
                row.id = '00000000-0000-4000-8000-00000000e0' + subject.revision;
                ref.document = '00000000-0000-4000-8000-00000000d0' + subject.revision;
                ref.digest = (revised ? 'e' : 'd').repeat(64);
                fixture.documents.set(ref.document, {
                  ...doc,
                  id: ref.document,
                  candidateId: row.id,
                  digest: ref.digest,
                });
              }
              if (cooking) {
                // The same synthetic reading can reopen its version file after a page reload.
                const property = cooking === 'wording' ? 'schema:recipeIngredient' : 'wdt:P186';
                fixture.publicRead.subject.statements[property]?.forEach((statement, index) => {
                  statement.id =
                    '00000000-0000-4000-8000-00000000' +
                    { measured: 'a', salad: 'c', wording: 'b', tart: 'd' }[cooking] +
                    String(index).padStart(3, '0');
                });
              }
              fixture.setScenario(scenario);
              return fixture.corrections.load();
            },
          }
        : {
            ...fixture.transport,
            create: async (command: Parameters<typeof fixture.transport.create>[0]) => {
              const result = await fixture.transport.create(command);
              onCreate?.(structuredClone(fixture.calls));
              return result;
            },
          },
    [fixture, scenario, correction, onCreate, evidenceReview, cooking, method],
  );
  return (
    <PatternStory
      path={
        correction
          ? `/subjects/${subject}/${cooking === 'tart' ? 'carrot-tart' : cooking === 'salad' ? 'carrot-salad' : 'lentil-soup'}/recipe`
          : '/catalogue/recipe'
      }
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        <RecipeEditor
          locale={locale}
          {...(correction ? { id: subject } : {})}
          session={signedOut ? 'signed-out' : 'signed-in'}
          transport={transport}
          review={(property) => fixture.review(property)}
          search={async () => [
            { id: ingredientId, title: 'Lentils', types: ['wd:Q2095'], typeLabel: 'Food', cover: null },
            { id: dietId, title: 'Vegetarian diet', types: ['skos:Concept'], typeLabel: 'Concept', cover: null },
          ]}
        />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Recipes/Recipe Editor',
  id: 'pages-catalogue-recipe-editor',
  component: RecipeStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Released native Recipe fields, original authored documents and exact selected subjects. Declared examples use the generated request seam. Native acceptance and Web/Root visual review are pending. Use locale, viewport and theme globals.',
      },
    },
  },
} satisfies Meta<typeof RecipeStory>;
export default meta;
type Story = StoryObj<typeof meta>;
const observeRecipe = () => fn<(fixture: ReturnType<typeof recipeFixture>) => void>();
function fieldName(property: string) {
  const definition = definitions.release.properties[property as keyof typeof definitions.release.properties];
  return pickText(definition.labels, getLocale()).text;
}
async function addField(canvasElement: HTMLElement, property: string) {
  const canvas = within(canvasElement);
  const picker = await canvas.findByRole('combobox', { name: m.character_add_fact() });
  await chooseSelectValue(picker, property);
  const chooser = within(picker.closest('[data-slot="field"]')!.parentElement!);
  await userEvent.click(chooser.getByRole('button', { name: m.correction_add() }));
  const heading = canvas.getAllByRole('heading', { name: fieldName(property) }).at(-1)!;
  return within(heading.closest('section')!);
}
async function cite(scope: ReturnType<typeof within>, url: string) {
  await userEvent.click(scope.getByRole('button', { name: m.correction_cite_url() }));
  const citation = scope.getByRole('group', { name: `${m.correction_references()} 1` });
  await userEvent.type(within(citation).getByRole('textbox', { name: m.correction_url() }), url);
}
async function fill(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_label() }), 'Lentil soup');
  const ingredient = await addField(canvasElement, 'schema:recipeIngredient');
  await userEvent.type(ingredient.getByRole('textbox', { name: m.correction_value() }), '200 g lentils');
  await userEvent.type(ingredient.getByRole('textbox', { name: m.correction_language() }), 'en');
  await cite(ingredient, 'https://cook.example/my-lentil-soup');
  const body = within(canvasElement.ownerDocument.body);
  for (const [property, title] of [
    ['wdt:P186', 'Lentils'],
    ['schema:suitableForDiet', 'Vegetarian diet'],
  ] as const) {
    const target = await addField(canvasElement, property);
    await userEvent.type(target.getByRole('combobox', { name: fieldName(property) }), title);
    await userEvent.click(await body.findByRole('option', { name: new RegExp(title) }));
    await cite(target, 'https://cook.example/my-lentil-soup');
  }
  const yieldField = await addField(canvasElement, 'schema:recipeYield');
  await userEvent.type(yieldField.getByRole('textbox', { name: m.correction_amount() }), '+2');
  await chooseSelectValue(yieldField.getByRole('combobox', { name: m.correction_unit() }), '1');
  await cite(yieldField, 'https://cook.example/my-lentil-soup');
  const duration = await addField(canvasElement, 'schema:cookTime');
  await userEvent.type(duration.getByRole('textbox', { name: m.correction_amount() }), '+25');
  await chooseSelectValue(
    duration.getByRole('combobox', { name: m.correction_unit() }),
    'http://www.wikidata.org/entity/Q7727',
  );
  await cite(duration, 'https://cook.example/my-lentil-soup');
  const method = await addField(canvasElement, 'schema:recipeInstructions');
  await userEvent.click(method.getByRole('button', { name: m.recipe_replace_method() }));
  await userEvent.type(method.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
  await userEvent.type(method.getByRole('textbox', { name: m.subject_source_licence() }), 'CC-BY-4.0');
  await userEvent.type(
    await method.findByRole('textbox', { name: fieldName('schema:recipeInstructions') }),
    'Simmer my lentils gently, then serve the soup.',
  );
  await cite(method, 'https://cook.example/my-lentil-soup');
  await userEvent.click(method.getByRole('checkbox', { name: m.recipe_original() }));
  return canvas;
}
async function create(canvasElement: HTMLElement) {
  const canvas = await fill(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.recipe_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.recipe_title() }));
  return canvas;
}
export const Ready: Story = {};
export const LanguageRowRecovery: Story = {
  args: { scenario: 'uncertain', onCreate: createObserver() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_label() }), 'Lentil soup');
    for (const text of ['200 g lentils', '400 ml water']) {
      const ingredient = await addField(canvasElement, 'schema:recipeIngredient');
      await userEvent.type(ingredient.getByRole('textbox', { name: m.correction_value() }), text);
      await userEvent.type(ingredient.getByRole('textbox', { name: m.correction_language() }), 'en');
      await cite(ingredient, 'https://cook.example/my-lentil-soup');
    }
    const material = await addField(canvasElement, 'wdt:P186');
    await userEvent.type(material.getByRole('combobox', { name: fieldName('wdt:P186') }), 'Lentils');
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Lentils/ }));
    await cite(material, 'https://cook.example/my-lentil-soup');
    const observed = args.onCreate as ReturnType<typeof createObserver>;
    const terms = await recoverLanguageRow(
      canvasElement,
      m.recipe_review(),
      observed,
      'Lentil soup',
      'レンズ豆のスープ',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.recipe_review() }));
    const example = recipeExample();
    await retryLanguageRecovery(canvasElement, m.recipe_title(), m.catalogue_create_retry(), observed, {
      type: 'schema:Recipe',
      ...terms,
      statements: {
        'schema:recipeIngredient': [
          example.statements['schema:recipeIngredient']![0],
          {
            ...example.statements['schema:recipeIngredient']![0],
            value: { type: 'value', content: { language: 'en', text: '400 ml water' } },
          },
        ],
        'wdt:P186': example.statements['wdt:P186'],
      },
    });
    await expect(await canvas.findByText(m.recipe_created())).toBeVisible();
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { args: { signedOut: true } };
export const Created: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.recipe_created())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.candidate_view_public() })).toHaveAttribute(
      'href',
      expect.stringContaining(recipeId),
    );
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_denied())).toBeVisible();
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_invalid())).toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_conflict())).toBeVisible();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.correction_reload() }));
    await expect(await canvas.findByRole('alert')).toBeVisible();
  },
};
export const Retry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByText(m.recipe_created())).toBeVisible();
  },
};
export const ReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
  },
};
export const Correction: Story = { args: { correction: true } };
export const CookingForGuests: Story = { args: { correction: true, cooking: 'measured' } };
export const CookAlong: Story = { args: { correction: true, cooking: 'measured', method: 'original' } };
export const RevisedMethod: Story = { args: { correction: true, cooking: 'measured', method: 'revised' } };
export const MissingMethod: Story = { args: { correction: true, cooking: 'measured', method: 'missing' } };
export const TartForShopping: Story = { args: { correction: true, cooking: 'tart', signedOut: true } };
export const SaladForShopping: Story = { args: { correction: true, cooking: 'salad', signedOut: true } };
export const IngredientWording: Story = { args: { correction: true, cooking: 'wording', signedOut: true } };
export const CheckARecipe: Story = {
  args: { correction: true, signedOut: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { name: fieldName('schema:recipeIngredient') });
    const row = within(heading.closest('section')!);
    const link = row.getByRole('link', { name: m.recipe_correct() });
    const signIn = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
    const target = new URL(signIn.searchParams.get('return_to')!, signIn);
    expect(target.searchParams.get('property')).toBe('schema:recipeIngredient');
    expect(target.searchParams.get('holder')).toBe(recipeId);
    expect(target.searchParams.get('statement')).toBe(
      link.closest('[data-recipe-current-statement]')!.getAttribute('data-recipe-current-statement'),
    );
    expect(canvas.queryByRole('textbox')).toBeNull();
  },
};
export const ExactCurrentValue: Story = {
  args: { correction: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { name: fieldName('schema:recipeIngredient') });
    const current = within(heading.closest('section')!);
    await expect(current.getByText('200 g lentils')).toBeVisible();
    const references = current.getByText(m.correction_references(), { selector: 'summary' });
    await userEvent.click(references);
    await expect(references.closest('details')).toHaveAttribute('open', '');
    await waitFor(() => expect(current.getByText('https://cook.example/my-lentil-soup')).toBeVisible());
    await userEvent.click(current.getByRole('button', { name: m.recipe_correct() }));
    const replacement = canvas.getAllByRole('heading', { name: fieldName('schema:recipeIngredient') }).at(-1)!;
    const field = within(replacement.closest('section')!);
    await expect(field.getByRole('textbox', { name: m.correction_value() })).toHaveValue('200 g lentils');
    await expect(current.getByRole('button', { name: m.recipe_correct() })).toBeDisabled();
    for (const title of [m.recipe_review_current(), m.recipe_review_statement()]) {
      await userEvent.click(canvas.getByText(m.thread_inspect_sections(), { selector: 'summary' }));
      canvas.getByRole('button', { name: title }).focus();
      await userEvent.keyboard('{Enter}');
      await expect(canvas.getByRole('heading', { level: 2, name: title })).toHaveFocus();
      await expect(field.getByRole('textbox', { name: m.correction_value() })).toHaveValue('200 g lentils');
    }
  },
};
export const Concealed: Story = { args: { correction: true, scenario: 'concealed' } };
export const Proposed: Story = {
  args: { correction: true, onFixture: observeRecipe() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const observed = args.onFixture as ReturnType<typeof observeRecipe>;
    await waitFor(() => expect(observed).toHaveBeenCalled());
    const fixture = observed.mock.calls.at(-1)![0];
    // Assert rendered targets and containment, independently of their implementation classes.
    const phoneControl = async (control: HTMLElement, region: HTMLElement) => {
      const rect = control.getBoundingClientRect();
      const bounds = region.getBoundingClientRect();
      await expect(control).toBeVisible();
      await expect(rect.height).toBeGreaterThanOrEqual(44);
      await expect(rect.width).toBeGreaterThanOrEqual(44);
      await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
      await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
      await expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
    };
    const heading = await canvas.findByRole('heading', { name: fieldName('schema:cookTime') });
    const current = within(heading.closest('section')!);
    const correct = current.getByRole('button', { name: m.recipe_correct() });
    await phoneControl(correct, canvasElement);
    await userEvent.click(correct);
    const replacement = canvas.getAllByRole('heading', { name: fieldName('schema:cookTime') }).at(-1)!;
    const region = replacement.closest('section')!;
    const field = within(region);
    const amount = field.getByRole('textbox', { name: m.correction_amount() });
    await expect(amount).toHaveValue('+25');
    await expectSelectValue(
      field.getByRole('combobox', { name: m.correction_unit() }),
      'http://www.wikidata.org/entity/Q7727',
    );
    await userEvent.clear(amount);
    await userEvent.type(amount, '+30');
    const citation = field.getByRole('textbox', { name: m.correction_url() });
    await userEvent.clear(citation);
    await userEvent.type(citation, 'https://cook.example/revised-time');
    const remove = field.getByRole('button', { name: m.recipe_remove_field() });
    const reviewDraft = field.getByRole('button', { name: m.recipe_review() });
    const submit = field.getByRole('button', { name: m.correction_submit() });
    for (const control of [amount, citation, remove, reviewDraft, submit]) await phoneControl(control, region);
    await userEvent.click(reviewDraft);

    fixture.setScenario('conflict');
    await userEvent.click(submit);
    await expect(await field.findByText(m.correction_stale())).toBeVisible();
    const reviewNew = field.getByRole('button', { name: m.catalogue_create_review_new() });
    const staleRetry = field.getByRole('button', { name: m.correction_retry() });
    for (const control of [reviewNew, staleRetry]) await phoneControl(control, region);
    const a = reviewNew.getBoundingClientRect();
    const b = staleRetry.getBoundingClientRect();
    await expect(Math.max(b.top - a.bottom, b.left - a.right)).toBeGreaterThanOrEqual(8);
    await expect(staleRetry).toBeDisabled();
    await expect(amount).toBeDisabled();
    await expect(remove).toBeDisabled();
    reviewNew.focus();
    await userEvent.keyboard('{Enter}');
    await expect(amount).toBeEnabled();
    await expect(amount).toHaveValue('+30');
    await expect(citation).toHaveValue('https://cook.example/revised-time');

    fixture.setScenario('uncertain');
    await userEvent.click(field.getByRole('button', { name: m.correction_submit() }));
    await expect(await field.findByText(m.correction_unavailable())).toBeVisible();
    const retry = field.getByRole('button', { name: m.correction_retry() });
    await phoneControl(retry, region);
    await expect(amount).toBeDisabled();
    await expect(citation).toBeDisabled();
    await expect(remove).toBeDisabled();
    await userEvent.click(retry);
    await expect(await field.findByText(m.correction_proposed())).toBeVisible();
    const writes = fixture.calls.filter(
      (call) => call.method === 'POST' && call.path === `/v1/subjects/${recipeId}/candidates`,
    );
    await expect(writes).toHaveLength(3);
    const original = recipeExample().statements['schema:cookTime']![0]!;
    await expect(writes[1]!.body).toEqual({
      statement: {
        ...original,
        value: { type: 'value', content: { amount: '+30', unit: 'http://www.wikidata.org/entity/Q7727' } },
        references: [
          {
            parts: [
              {
                property: { id: 'schema:url' },
                value: { type: 'value', content: 'https://cook.example/revised-time' },
              },
            ],
          },
        ],
      },
    });
    await expect(writes[1]!.key).toBeTruthy();
    await expect(writes[1]!.key).not.toBe(writes[0]!.key);
    await expect(writes[2]!.key).toBe(writes[1]!.key);
    await expect(writes[2]!.body).toEqual(writes[1]!.body);
    await expect(amount).toBeDisabled();
    await expect(correct).toBeDisabled();
    const review = field.getByRole('button', { name: m.correction_review() });
    await phoneControl(review, region);
    await userEvent.click(review);
    const candidates = within(await field.findByRole('region', { name: m.candidate_title() }));
    await expect(await candidates.findByRole('button', { name: m.candidate_accept() })).toBeEnabled();
    await expect(candidates.getByRole('combobox', { name: m.candidate_field() })).toHaveTextContent(
      pickText(definitions.release.properties['schema:cookTime']!.labels, getLocale()).text,
    );
    await expectSelectValue(candidates.getByRole('combobox', { name: m.candidate_field() }), 'schema:cookTime');
    await expect(candidates.getByRole('combobox', { name: m.candidate_field() })).toBeDisabled();
    const exact = [...fixture.candidates.keys()][0]!;
    await userEvent.click(candidates.getByRole('button', { name: m.candidate_accept() }));
    const confirmation = within(
      candidates.getByRole('region', {
        name: m.candidate_confirm_title({ action: m.candidate_accept() }),
      }),
    );
    await userEvent.click(confirmation.getByRole('button', { name: m.candidate_accept() }));
    await expect(await candidates.findByText(m.candidate_accepted())).toBeVisible();
    await expect(fixture.calls.filter((call) => call.method === 'POST' && call.path.endsWith(':accept'))).toEqual([
      expect.objectContaining({ path: `/v1/subjects/${recipeId}/candidates/${exact}:accept` }),
    ]);
    await expect(fixture.publicRead.subject.statements['schema:cookTime']![0]!.value).toEqual(original.value);

    // The authored replacement remains explicit, and removing its draft preserves the completed correction.
    const method = await addField(canvasElement, 'schema:recipeInstructions');
    const methodRegion = method
      .getByRole('heading', { name: fieldName('schema:recipeInstructions') })
      .closest('section')!;
    const replace = method.getByRole('button', { name: m.recipe_replace_method() });
    await phoneControl(replace, methodRegion);
    await userEvent.click(replace);
    const language = method.getByRole('textbox', { name: m.catalogue_create_language() });
    const licence = method.getByRole('textbox', { name: m.subject_source_licence() });
    for (const control of [language, licence]) await phoneControl(control, methodRegion);
    await userEvent.type(language, 'en');
    await userEvent.type(licence, 'CC-BY-4.0');
    await userEvent.type(
      await method.findByRole('textbox', { name: fieldName('schema:recipeInstructions') }),
      'Simmer my lentils gently, then serve the soup.',
    );
    await cite(method, 'https://cook.example/my-lentil-soup');
    await expect(method.getByRole('button', { name: m.correction_submit() })).toBeDisabled();
    await userEvent.click(method.getByRole('checkbox', { name: m.recipe_original() }));
    await userEvent.click(method.getByRole('button', { name: m.recipe_review() }));
    await expect(method.getByRole('button', { name: m.correction_submit() })).toBeEnabled();
    await userEvent.click(method.getByRole('button', { name: m.recipe_remove_field() }));
    await expect(methodRegion).not.toBeInTheDocument();
    await expect(field.getByText(m.correction_proposed())).toBeVisible();
  },
};

// Authored UNRUN: connected supplied-data examples, not native or geometry proof.
const familyValue = `200 g lentils — ${'carefully sorted whole lentils, 水と野菜 '.repeat(12)}`;
const familyCitation = `https://cook.example/original/${'long-supplied-citation-'.repeat(10)}?language=ja#method`;
function recipeFamilyFixture(locale: string) {
  const fixture = recipeFixture('ready', locale);
  // Explicit illustrative supplied labels, preserving each original localized name.
  for (const property of Object.values(fixture.release.properties)) {
    const original = pickText(property.labels, locale).text;
    property.labels[locale] = `${original} — ${'Complete supplied field name 材料と作り方 '.repeat(4)}`;
  }
  return fixture;
}
function RecipeFamilyStory({ onFixture, rtl = false }: { onFixture?: ObserveRecipeFamily | undefined; rtl?: boolean }) {
  const locale = getLocale();
  const creation = useMemo(() => recipeFamilyFixture(locale), [locale]);
  const correction = useMemo(() => recipeFamilyFixture(locale), [locale]);
  const transport = useMemo(
    () => ({
      ...correction.corrections,
      load: async () => {
        const item = recipeExample();
        item.statements['schema:recipeIngredient']![0]!.value = {
          type: 'value',
          content: { language: 'en', text: familyValue },
        };
        item.statements['schema:recipeIngredient']![0]!.references[0]!.parts[0]!.value = {
          type: 'value',
          content: familyCitation,
        };
        await correction.transport.create({ item, key: crypto.randomUUID() });
        return correction.corrections.load();
      },
    }),
    [correction],
  );
  useEffect(() => onFixture?.(correction), [correction, onFixture]);
  return (
    <PatternStory path="/catalogue/recipe" visitor="Signed In">
      <AppShell>
        <div dir={rtl ? 'rtl' : 'ltr'}>
          <div data-recipe-family="create">
            <RecipeEditor locale={locale} session="signed-in" transport={creation.transport} search={async () => []} />
          </div>
          <div data-recipe-family="correct">
            <RecipeEditor
              id={recipeId}
              locale={locale}
              session="signed-in"
              transport={transport}
              review={(property) => correction.review(property)}
              search={async () => []}
            />
          </div>
        </div>
      </AppShell>
    </PatternStory>
  );
}
type ObserveRecipeFamily = (fixture: ReturnType<typeof recipeFixture>) => void;
const familyDescription = {
  docs: {
    description: {
      story:
        'Authored UNRUN. Two independent actual editors with long supplied localized fields, exact values and citations. Browser, native and visual acceptance remains deferred.',
    },
  },
};
const exerciseRecipeFamily: NonNullable<Story['play']> = async ({ canvasElement, args }) => {
  const createRegion = canvasElement.querySelector<HTMLElement>('[data-recipe-family="create"]')!;
  const correctRegion = canvasElement.querySelector<HTMLElement>('[data-recipe-family="correct"]')!;
  const creation = within(createRegion);
  const correction = within(correctRegion);
  const observer = args.onFixture as ReturnType<typeof observeRecipe>;
  await waitFor(() => expect(observer).toHaveBeenCalled());
  const fixture = observer.mock.calls.at(-1)![0];
  const property = 'schema:recipeIngredient';
  await expect(await correction.findByText(familyValue)).toBeVisible();
  const calls = fixture.calls.length;
  const ownAdd = creation.getByRole('combobox', { name: m.character_add_fact() });
  const otherAdd = correction.getByRole('combobox', { name: m.character_add_fact() });
  await expect(ownAdd).toHaveAttribute('data-slot', 'select-trigger');
  await expect(otherAdd).toHaveAttribute('data-slot', 'select-trigger');
  const ids = () => [...canvasElement.querySelectorAll('[id]')].map((node) => node.id);
  const assertAssociations = async () => {
    await expect(new Set(ids()).size).toBe(ids().length);
    for (const scope of [createRegion, correctRegion]) {
      for (const label of scope.querySelectorAll<HTMLLabelElement>('label[for]')) {
        const target = canvasElement.ownerDocument.getElementById(label.htmlFor);
        await expect(target).not.toBeNull();
        await expect(scope.contains(target)).toBe(true);
      }
    }
  };
  const target = async (node: HTMLElement, scope: HTMLElement) => {
    const rect = node.getBoundingClientRect();
    const bounds = scope.getBoundingClientRect();
    await expect(node).toBeVisible();
    await expect(rect.width).toBeGreaterThanOrEqual(44);
    await expect(rect.height).toBeGreaterThanOrEqual(44);
    await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
    await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
    // Native text inputs keep their own horizontal editing; their exact values are asserted below.
    if (!node.matches('input, select, textarea'))
      await expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
  };
  for (const [region, select] of [
    [createRegion, ownAdd],
    [correctRegion, otherAdd],
  ] as const) {
    const label = region.querySelector<HTMLLabelElement>(`label[for="${select.id}"]`)!;
    await userEvent.click(label);
    await expect(select).toHaveFocus();
    await target(select, region);
  }
  await chooseSelectValue(ownAdd, property);
  await expectSelectValue(otherAdd, '');
  await userEvent.tab();
  const add = creation.getByRole('button', { name: m.correction_add() });
  await expect(add).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const ownField = createRegion.querySelector('section')!;
  const suppliedLabel = pickText(fixture.release.properties[property]!.labels, getLocale())
    .text.trim()
    .replace(/\s+/gu, ' ');
  const heading = correction.getAllByRole('heading', { name: suppliedLabel, level: 3 })[0]!;
  const current = heading.closest('section')!;
  const frame = heading.parentElement!;
  await expect(frame.classList.contains('isolate')).toBe(true);
  await expect(frame.querySelector('[data-content-item-slot="preview"]')?.textContent).toContain(familyValue);
  await expect(frame.querySelector('[data-slot="list-row-link"]')).toBeNull();
  const correct = within(current).getByRole('button', { name: m.recipe_correct() });
  await target(correct, current);
  await userEvent.click(correct);
  const replacement = correction.getAllByRole('heading', { name: suppliedLabel, level: 3 }).at(-1)!.closest('section')!;
  const field = within(replacement);
  const value = field.getByRole('textbox', { name: m.correction_value() });
  await expect(value).toHaveValue(familyValue);
  await expect(within(ownField).getByRole('textbox', { name: m.correction_value() })).toHaveValue('');
  const citation = field.getByRole('textbox', { name: m.correction_url() });
  await userEvent.clear(citation);
  await userEvent.type(citation, familyCitation);
  const remove = field.getByRole('button', { name: m.recipe_remove_field() });
  const submit = field.getByRole('button', { name: m.correction_submit() });
  for (const node of [value, citation, remove, submit]) await target(node, replacement);
  const style = getComputedStyle(submit);
  await expect(style.outlineStyle !== 'none' || style.boxShadow !== 'none').toBe(true);
  await expect(fixture.calls).toHaveLength(calls); // Drafts, focus and association add zero reads.
  const publicLink = correction.getByRole('link', { name: 'Lentil soup' });
  await expect(publicLink).toHaveAttribute('href', `/${getLocale()}/subjects/${recipeId}/lentil-soup`);
  await target(publicLink, correctRegion);
  await expect(publicLink.querySelector('button, input, select, a')).toBeNull();
  for (const region of [createRegion, correctRegion]) {
    const canvasBounds = region.getBoundingClientRect();
    await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1);
    const titles = within(region).getAllByRole('heading', { name: suppliedLabel, level: 3 });
    for (const title of titles) {
      await expect(title.textContent).toContain('Complete supplied field name');
      await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth + 1);
      await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(canvasBounds.right + 1);
    }
  }
  // Both method panels retain their own explicit native label associations and rich-text role.
  for (const [region, select] of [
    [createRegion, ownAdd],
    [correctRegion, otherAdd],
  ] as const) {
    await chooseSelectValue(select, 'schema:recipeInstructions');
    await userEvent.click(within(region).getByRole('button', { name: m.correction_add() }));
    const method = [...region.querySelectorAll('section')].at(-1)!;
    const methodCanvas = within(method);
    await userEvent.click(methodCanvas.getByRole('button', { name: m.recipe_replace_method() }));
    for (const name of [m.catalogue_create_language(), m.subject_source_licence()]) {
      const input = methodCanvas.getByRole('textbox', { name });
      const label = method.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`)!;
      await expect(label.textContent).toBe(name);
      await userEvent.click(label);
      await expect(input).toHaveFocus();
      await target(input, method);
    }
    await target(methodCanvas.getByRole('checkbox', { name: m.recipe_original() }), method);
    await expect(method.querySelector('[contenteditable="true"][role="textbox"]')).not.toBeNull();
  }
  await assertAssociations();
};
export const IndependentFamily: Story = {
  args: { onFixture: observeRecipe() },
  render: (args) => <RecipeFamilyStory onFixture={args.onFixture} />,
  parameters: familyDescription,
  play: exerciseRecipeFamily,
};

export const IndependentFamilyRtl: Story = {
  ...IndependentFamily,
  args: { onFixture: observeRecipe() },
  render: (args) => <RecipeFamilyStory onFixture={args.onFixture} rtl />,
};

export const EvidenceCorrection: Story = {
  args: { correction: true, evidenceReview: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const property of ['schema:recipeIngredient', 'schema:recipeInstructions']) {
      const heading = await canvas.findByRole('heading', { name: fieldName(property) });
      await userEvent.click(within(heading.closest('section')!).getByRole('button', { name: m.recipe_correct() }));
      const field = within(
        canvas
          .getAllByRole('heading', { name: fieldName(property) })
          .at(-1)!
          .closest('section')!,
      );
      if (property === 'schema:recipeInstructions') {
        await userEvent.click(field.getByRole('button', { name: m.recipe_replace_method() }));
        await userEvent.type(field.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
        await userEvent.type(field.getByRole('textbox', { name: m.subject_source_licence() }), 'CC-BY-4.0');
        await userEvent.type(
          await field.findByRole('textbox', { name: fieldName(property) }),
          'My revised original method.',
        );
        await userEvent.click(field.getByRole('checkbox', { name: m.recipe_original() }));
      } else {
        const citation = field.getAllByRole('textbox', { name: m.correction_url() })[0]!;
        await userEvent.clear(citation);
        await userEvent.type(citation, 'https://cook.example/revised');
      }
      await userEvent.click(field.getByRole('button', { name: m.recipe_review() }));
      await expect(field.getByRole('region', { name: m.recipe_review_statement() })).toBeVisible();
    }
  },
};
