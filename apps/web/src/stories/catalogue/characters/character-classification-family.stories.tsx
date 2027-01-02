import { visitedPageName } from '../../support/visited-page-name';
import { readCorrectionActions } from '../../../features/catalogue/statement-editor';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, type ComponentProps } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  CharacterClassification,
  CharacterClassifications,
} from '../../../features/catalogue/character-profile-classification';
import { CharacterProfile } from '../../../features/catalogue/character-profile-view';
import type { FactsCurrent } from '../../../features/catalogue/subject-facts';
import type { ClassificationWindowReader } from '../../../features/pages/subject-classification-window';
import {
  characterProfileFixture,
  characterProfileId,
  type CharacterScenario,
} from '../../../kernel/fake/catalogue-character-profile';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const concept = '00000000-0000-4000-8000-00000000d101';
const otherConcept = '00000000-0000-4000-8000-00000000d102';
const citation =
  'https://archive.example/the-traveler/companion/first-edition/keywords?chapter=12&section=on-the-road&language=ja#character-notes';
const guide = 'https://archive.example/the-traveler/chapter-12';
const longTitle = 'Cartographers of the floating islands and coastal settlements of the Jade Sea';
const suggested = 'Cartographer';
const replacement = '00000000-0000-4000-8000-00000000d104';

function Example({
  count = 1,
  property = 'schema:keywords',
  scenario = 'ready',
  long = false,
  rtl = false,
  independent = false,
  parent = false,
  compare = false,
  later = false,
}: {
  count?: number;
  property?: string;
  scenario?: CharacterScenario;
  long?: boolean;
  rtl?: boolean;
  independent?: boolean;
  parent?: boolean;
  compare?: boolean;
  later?: boolean;
}) {
  const locale = getLocale();
  const { fixture, read, search, review, transport } = useMemo(() => {
    const fixture = characterProfileFixture(scenario, locale);
    const release = structuredClone(fixture.release);
    fixture.character.related[concept] = {
      type: 'skos:Concept',
      labels: long
        ? { ja: '東の群島と翡翠海沿岸の小さな港町を旅しながら古い航海図を復元する測量士' }
        : { en: 'Navigator', ja: '航海士' },
    };
    fixture.character.related[otherConcept] = {
      type: 'skos:Concept',
      labels: { en: long ? longTitle : 'Wind magic' },
    };
    fixture.character.related[replacement] = { type: 'skos:Concept', labels: { en: suggested, ja: '地図製作者' } };
    const seed = fixture.character.subject.statements['schema:height']![0]!;
    fixture.character.subject.statements[property] = Array.from({ length: count }, (_, index) => ({
      ...structuredClone(seed),
      id: `00000000-0000-4000-8000-${String(index + 800).padStart(12, '0')}`,
      property: { id: property, data_type: 'wikibase-item' },
      value: { type: 'value' as const, content: index % 2 ? otherConcept : concept },
      references: [
        {
          hash: 'supplied-evidence',
          parts: [
            {
              property: { id: 'schema:url', data_type: 'url' },
              value: { type: 'value' as const, content: long ? citation : guide },
            },
          ],
        },
      ],
    }));
    if (compare) {
      release.properties[property]!.labels = { en: 'Classification' };
      release.properties['schema:gender']!.labels = { en: 'Classification' };
      fixture.character.subject.statements['schema:gender'] = [
        {
          ...structuredClone(fixture.character.subject.statements[property]![0]!),
          id: '00000000-0000-4000-8000-000000000901',
          property: { id: 'schema:gender', data_type: 'wikibase-item' },
        },
      ];
    }
    const read: FactsCurrent = { ok: true, release, public: fixture.character, source: null };
    return {
      fixture,
      read,
      transport: {
        ...fixture.transport,
        load: async (address: Parameters<typeof fixture.transport.load>[0]) => {
          const current = await fixture.transport.load(address);
          if (
            !current.ok ||
            !current.character ||
            current.context !== candidateContext ||
            current.realm ||
            scenario === 'signed-out'
          )
            return current;
          return {
            ...current,
            actions: await readCorrectionActions(fixture.client, 'Bearer fixture', current.character.subject.id),
          };
        },
      },
      search: async () => [
        {
          id: replacement,
          title: suggested,
          types: ['skos:Concept'],
          typeLabel: '',
          cover: null,
        },
        {
          id: fixture.work.id,
          title: 'An ineligible work',
          types: [fixture.work.publicRead.subject.type],
          typeLabel: '',
          cover: null,
        },
      ],
      review: (field: string, session?: string) => fixture.props.review(characterProfileId, field, session),
    };
  }, [scenario, locale, property, count, long, compare]);
  const readWindow = useMemo<ClassificationWindowReader>(
    () =>
      async ({ property, cursor }) => {
        const statements = read.public.subject.statements[property] ?? [];
        const related = read.public.related;
        if (!cursor || !statements[0]) return { statements, related, next: later ? 'next' : null };
        return {
          statements: [
            {
              ...statements[0],
              id: '00000000-0000-4000-8000-000000000932',
              value: { type: 'value', content: otherConcept },
            },
          ],
          related,
          next: null,
        };
      },
    [read, later],
  );
  return (
    <PatternStory
      path={`/subjects/${characterProfileId}/the-traveler/character`}
      visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        {parent ? (
          <CharacterProfile
            locale={locale}
            id={characterProfileId}
            {...fixture.props}
            transport={transport}
            search={async (text, ...rest) => [
              ...(await fixture.props.search(text, ...rest)),
              ...(suggested.toLocaleLowerCase().includes(text.toLocaleLowerCase()) ? (await search()).slice(0, 1) : []),
            ]}
          />
        ) : compare ? (
          <div className="mx-auto w-full max-w-4xl px-4 py-8">
            <CharacterClassifications
              changedSetReview
              requireProfileAdvice
              properties={[property, 'schema:gender']}
              readWindow={readWindow}
              read={read}
              locale={locale}
              search={search}
              review={review}
              transport={{
                ...fixture.props.facts(characterProfileId),
                read: async () => {
                  const next = structuredClone(read);
                  const selected = next.public.subject.statements[property]![0]!;
                  selected.id = '00000000-0000-4000-8000-000000000902';
                  selected.value = { type: 'value', content: otherConcept };
                  return next;
                },
              }}
            />
          </div>
        ) : (
          <div className="mx-auto grid w-full max-w-4xl gap-6 px-4 py-8" dir={rtl ? 'rtl' : undefined}>
            {Array.from({ length: independent ? 2 : 1 }, (_, index) => (
              <CharacterClassification
                key={index}
                property={property}
                readWindow={readWindow}
                read={read}
                locale={locale}
                search={search}
                transport={fixture.props.facts(characterProfileId)}
                review={review}
              />
            ))}
          </div>
        )}
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Characters/Character Classification Family',
  id: 'pages-catalogue-character-classification-family',
  component: CharacterClassification,
  subcomponents: { CharacterClassifications },
  render: (args) => <Example {...args} />,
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
        component:
          'In The Traveler, use the Navigator citation to propose Cartographer and check that both published keywords stay selected. Other examples focus on a single editor and use simulated responses.',
      },
    },
  },
} satisfies Meta<ComponentProps<typeof CharacterClassification> & ComponentProps<typeof Example>>;
export default meta;
type Story = StoryObj<typeof Example>;

function picker(canvasElement: HTMLElement) {
  return canvasElement.querySelector<HTMLInputElement>('[data-slot="entity-picker"] input[role="combobox"]')!;
}

async function edit(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.facts_edit_field() }));
  await expect(canvas.getByText(m.facts_private())).toBeVisible();
  return canvas;
}
async function chooseCartographer(canvasElement: HTMLElement) {
  const input = picker(canvasElement);
  await userEvent.clear(input);
  await userEvent.type(input, 'Carto');
  const option = await within(canvasElement.ownerDocument.body).findByRole('option', {
    name: /Cartographer/,
  });
  await userEvent.click(option);
}
async function change(canvasElement: HTMLElement) {
  const canvas = await edit(canvasElement);
  await chooseCartographer(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.correction_submit() }));
  return canvas;
}

async function readable(canvasElement: HTMLElement) {
  const document = canvasElement.ownerDocument;
  const section = canvasElement.querySelector('h3[data-content-item-slot="title"]')!.closest('section')!;
  const width = document.documentElement.clientWidth;
  const bounds = section.getBoundingClientRect();
  await expect(bounds.left).toBeGreaterThanOrEqual(0);
  await expect(bounds.right).toBeLessThanOrEqual(width);
  await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth + 1);
  const actions: string[] = [
    m.facts_edit_field(),
    m.facts_add_value(),
    m.correction_submit(),
    m.correction_retry(),
    m.correction_review(),
  ];
  for (const control of section.querySelectorAll<HTMLElement>('button, select')) {
    if (!control.matches('select,[data-slot="select-trigger"]') && !actions.includes(control.textContent ?? ''))
      continue;
    const rect = control.getBoundingClientRect();
    const coarse = document.defaultView!.matchMedia('(pointer: coarse)').matches;
    await expect(rect.height).toBeGreaterThanOrEqual(width < 768 || coarse ? 44 : 32);
    await expect(rect.width).toBeGreaterThanOrEqual(44);
    await expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
    await expect(rect.right).toBeLessThanOrEqual(bounds.right);
  }
  for (const text of section.querySelectorAll<HTMLElement>('h3, label, button, p')) {
    if (!text.clientWidth || text.closest('.sr-only, [hidden]') || text.clientWidth === 1) continue;
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth + 1);
    const rect = text.getBoundingClientRect();
    const walker = document.createTreeWalker(text, 4 /* SHOW_TEXT */);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent?.trim() || walker.currentNode.parentElement?.closest('.sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) {
        await expect(line.left).toBeGreaterThanOrEqual(rect.left - 1);
        await expect(line.right).toBeLessThanOrEqual(rect.right + 1);
        await expect(line.top).toBeGreaterThanOrEqual(rect.top - 1);
        await expect(line.bottom).toBeLessThanOrEqual(rect.bottom + 1);
      }
    }
  }
}

export const TheTraveler: Story = { args: { parent: true, count: 2 } };

async function editNavigator(canvasElement: HTMLElement) {
  const field = await waitFor(() => {
    const section = canvasElement.querySelector<HTMLElement>('[data-classification-property="schema:keywords"]');
    if (!section) throw new Error('Waiting for the traveler’s keywords');
    return section;
  });
  const controls = within(field);
  const select = controls.getByRole('combobox', { name: m.facts_choose_value() });
  await chooseSelectValue(select, '00000000-0000-4000-8000-000000000800');
  await userEvent.click(controls.getByRole('button', { name: m.facts_edit_field() }));
  await controls.findByDisplayValue(guide);
  field.scrollIntoView({ block: 'start', behavior: 'instant' });
  return controls;
}

export const NavigatorDraft: Story = {
  ...TheTraveler,
  name: 'Edit Navigator with its citation',
  play: async ({ canvasElement }) => {
    await editNavigator(canvasElement);
  },
};

export const CompareKeywords: Story = {
  ...TheTraveler,
  name: 'Compare Navigator and Cartographer before proposing',
  play: async ({ canvasElement }) => {
    const field = await editNavigator(canvasElement);
    await chooseCartographer(canvasElement);
    await userEvent.click(field.getByRole('button', { name: m.facts_review_title() }));
    const review = await within(canvasElement).findByRole('region', { name: m.facts_review_title() });
    await expect(review).toHaveFocus();
  },
};

export const ChangedSelection: Story = {
  tags: ['!dev'],
  args: { compare: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-classification-property="${id}"]`)!;
    const changeRow = (id: string) =>
      within(canvasElement.querySelector<HTMLElement>(`[data-classification-change="${id}"]`)!);
    const activate = async (button: HTMLElement) => {
      button.focus();
      await userEvent.keyboard('{Enter}');
    };
    for (const id of ['schema:keywords', 'schema:gender']) {
      const section = field(id);
      await userEvent.click(within(section).getByRole('button', { name: m.facts_edit_field() }));
      const input = section.querySelector<HTMLInputElement>('input[type="url"]')!;
      await userEvent.clear(input);
      await userEvent.type(input, `https://archive.example/${id}`);
    }
    await userEvent.click(canvas.getByRole('button', { name: m.classification_read_current() }));
    await expect(await canvas.findByText(m.changes_current_missing())).toBeVisible();
    await activate(canvas.getByRole('button', { name: m.facts_review() }));
    await expect(canvasElement.querySelector('[data-classification-review]')).toHaveFocus();
    const keywords = changeRow('schema:keywords');
    await expect(keywords.getByRole('region', { name: m.facts_review_current() })).toHaveTextContent(otherConcept);
    await expect(keywords.getByRole('region', { name: m.facts_review_proposed() })).toHaveTextContent(concept);
    const open = keywords.getByRole('button', { name: m.facts_review_open_field() });
    await expect(open).toHaveAccessibleDescription(/schema:keywords/);
    await activate(open);
    const source = field('schema:keywords');
    await expect(source.querySelector('[data-fact-holder]')).toHaveFocus();
    await activate(within(source).getByRole('button', { name: m.facts_reuse_reference() }));
    await expect(canvasElement.querySelector('[data-classification-reuse]')).toHaveFocus();
    const choice = changeRow('schema:gender').getByRole('button', { name: m.rwclassfocus_choice() });
    await expect(choice).toHaveAccessibleDescription(/schema:gender/);
    await activate(choice);
    const target = canvas.getByRole('checkbox', { name: /schema:gender/ });
    await expect(target).toHaveFocus();
    await expect(target).not.toBeChecked();
    await expect(field('schema:gender').querySelector('input[type="url"]')).toHaveValue(
      'https://archive.example/schema:gender',
    );
  },
};
export const NoSelectedValue: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    await edit(canvasElement);
  },
};
export const OneSelectedValue: Story = {
  args: { property: 'schema:keywords' },
  play: async ({ canvasElement }) => {
    const canvas = await edit(canvasElement);
    await expect(canvas.getByRole('button', { name: m.correction_submit() })).toBeDisabled();
  },
};
export const MultipleSelectedValues: Story = {
  args: { count: 2 },
};
export const LaterSource: Story = {
  args: { later: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.classification_browse_selected() }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await expect(await canvas.findByText('Wind magic')).toBeVisible();
    await expect(canvas.queryByText('Navigator')).toBeNull();
  },
};
export const EditLaterSource: Story = {
  ...LaterSource,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await LaterSource.play!(context);
    const canvas = within(context.canvasElement);
    const select = canvas.getByRole('combobox', { name: m.facts_choose_value() });
    await chooseSelectValue(select, '00000000-0000-4000-8000-000000000932');
    await userEvent.click(canvas.getByRole('button', { name: m.facts_edit_field() }));
    await expect(picker(context.canvasElement)).toHaveValue('Wind magic');
    await expect(await canvas.findByDisplayValue(guide)).toBeVisible();
  },
};
export const ChooseCorrection: Story = {
  ...MultipleSelectedValues,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const select = canvas.getByRole('combobox', { name: m.facts_choose_value() });
    await expect(canvas.getByRole('button', { name: m.facts_edit_field() })).toBeDisabled();
    await userEvent.click(canvas.getByText(m.facts_choose_value(), { selector: 'label' }));
    const choices = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(choices.getByRole('option', { selected: true })).toHaveFocus());
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(select).toHaveFocus());
    await expectSelectValue(select, '00000000-0000-4000-8000-000000000800');
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.facts_edit_field() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(picker(canvasElement)).toHaveFocus());
  },
};
export const AddValue: Story = {
  args: { count: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.facts_add_value() }));
    await expect(picker(canvasElement)).toHaveValue('');
    await expect(canvas.getByRole('button', { name: m.correction_submit() })).toBeDisabled();
  },
};
export const ExactReview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await change(canvasElement);
    await expect(await canvas.findByText(m.correction_proposed())).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: m.candidate_title() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.correction_review() }));
    await expect(await canvas.findByRole('heading', { name: m.candidate_proposed() })).toBeVisible();
  },
};
export const UncertainRetry: Story = {
  args: { scenario: 'uncertain' },
  globals: {},
  play: async ({ canvasElement }) => {
    const canvas = await change(canvasElement);
    const retry = await canvas.findByRole('button', { name: m.correction_retry() });
    await expect(picker(canvasElement)).toBeDisabled();
    await readable(canvasElement);
    await userEvent.click(retry);
    await expect(await canvas.findByText(m.correction_proposed())).toBeVisible();
    await readable(canvasElement);
  },
};
export const IndependentInstances: Story = {
  tags: ['!dev'],
  args: { independent: true, count: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const choices = canvas.getAllByRole('combobox', { name: m.facts_choose_value() });
    await expect(choices[0]!.id).not.toBe(choices[1]!.id);
    await chooseSelectValue(choices[1]!, '00000000-0000-4000-8000-000000000801');
    await userEvent.click(canvas.getAllByRole('button', { name: m.facts_edit_field() })[1]!);
    await expect(picker(canvasElement)).toHaveValue('Wind magic');
    await expectSelectValue(canvas.getByRole('combobox', { name: m.facts_choose_value() }), '');
  },
};
export const ValidTargetFiltering: Story = {
  tags: ['!dev'],
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    await edit(canvasElement);
    const input = picker(canvasElement);
    await userEvent.type(input, 'Carto');
    const document = within(canvasElement.ownerDocument.body);
    await document.findByRole('option');
    await expect(document.queryByRole('option', { name: /An ineligible work/ })).toBeNull();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(input).toHaveValue(suggested);
  },
};
export const LongNamesAndEvidence: Story = {
  args: { long: true },
  globals: {},
  play: async ({ canvasElement }) => {
    await readable(canvasElement);
    const canvas = await edit(canvasElement);
    await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(citation);
    await readable(canvasElement);
  },
};
export const RightToLeft: Story = {
  args: { long: true, rtl: true },
  globals: {},
  play: async ({ canvasElement }) => {
    await readable(canvasElement);
    await edit(canvasElement);
    await readable(canvasElement);
  },
};
export const EightSelectedValues: Story = {
  tags: ['!dev'],
  args: { count: 8 },
};
export const ThirtyTwoSelectedValues: Story = {
  tags: ['!dev'],
  args: { count: 32 },
};
export const DeniedProposal: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await change(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.correction_denied());
  },
};
// Parent/session states remain examples of the unchanged connected parent, never invented field states.
export const SignedOutParent: Story = { args: { parent: true, scenario: 'signed-out' } };
export const UnavailableParent: Story = { args: { parent: true, scenario: 'unavailable' } };
export const StaleMetadataParent: Story = { args: { parent: true, scenario: 'stale' } };
