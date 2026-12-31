import { useState } from 'react';
import { ConditionEditor } from '../../../search/condition-editor';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import type { FilterDocument } from '@rezics/filter';
import releaseRecording from '../../../kernel/recorded/definitions-release.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { SearchPage } from '../../../search/search';
import { CONDITION_POINTER, conditionMetadata } from '../../../search/condition-editor-model';
import { discoverySearchHref, searchLoaderDeps } from '../../../search/search-params';
import { HeaderSearchFilterProvider } from '../../../search/header-search/filter-region';
import { PageStory, PatternStory, pageReady } from '../../page';
import { openStoryFilters } from './search-results-story';
import { filterApplicationCopy } from '../../../search/filter-application-copy';

const tree: FilterDocument = {
  and: [
    { type: { in: ['schema:Book'] } },
    {
      or: [
        { statement: { property: 'schema:wordCount', range: { gte: 1000001, unit: '1' } } },
        { not: { type: { in: ['schema:Movie'] } } },
      ],
    },
  ],
};
const state = searchLoaderDeps({ q: 'Prince', condition: JSON.stringify(tree), language: ['ja'], cursor: 'old+/=' });
const meta = {
  title: 'Discover/Search/Search Condition Editor',
  id: 'patterns-discovery-search-condition-editor',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Change the word count in a nested book search. The search keeps the other alternatives and the selected language when you apply the filters.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function NestedPage() {
  return <PageStory visitor="Signed Out" path={discoverySearchHref(getLocale(), { ...state, cursor: undefined })} />;
}

function VisualNovelPage({ saved }: { saved: string }) {
  return (
    <PageStory
      visitor="Signed Out"
      path={discoverySearchHref(getLocale(), searchLoaderDeps({ condition: JSON.stringify({ saved }) }))}
    />
  );
}

/** A shared work can have several genres. The release view follows each selected work link. */
export const VisualNovelGames: Story = {
  render: () => <VisualNovelPage saved="visual-novel/all" />,
};

export const VisualNovelReleases: Story = {
  render: () => <VisualNovelPage saved="visual-novel/releases" />,
};

async function editAndSubmit(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const form = await openStoryFilters(context.canvasElement);
  const controls = within(form);
  const summary = await controls.findByText(m.condition_heading(), { selector: 'summary' });
  if (!summary.closest('details')!.open) await userEvent.click(summary);
  const condition = form.querySelector<HTMLElement>(`[data-condition-pointer="${CONDITION_POINTER}/and/1/or/0"]`)!;
  const lower = within(condition).getByRole('textbox', { name: m.refinement_lower() });
  await userEvent.clear(lower);
  await userEvent.type(lower, '2000001');
  const expected = JSON.parse(JSON.stringify(tree));
  expected.and[1].or[0].statement.range.gte = 2000001;
  let submitted: FormData | undefined;
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      submitted = new FormData(form);
    },
    { once: true },
  );
  await userEvent.click(controls.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
  await expect(submitted?.get('q')).toBe('Prince');
  await expect(submitted?.get('cursor')).toBeNull();
  await expect(JSON.parse(String(submitted?.get('condition')))).toEqual(expected);
  await expect(submitted?.getAll('language')).toEqual(['ja']);
}

const album = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const albumCopy = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const civic = { realmId: '0192f3a0-6c1e-7b2a-9d4e-000000000001', title: 'Civic Books', address: 'civic' };
const collectionChoices = [
  { id: album, title: 'Summer reading', detail: null },
  { id: albumCopy, title: 'Summer reading', detail: null },
  { id: '0192f3a0-6c1e-7b2a-9d4e-000000000005', title: 'Poetry', detail: '@north' },
];

function ResourceConditions({ seeded = false }: { seeded?: boolean }) {
  const [value, change] = useState<FilterDocument | undefined>({
    and: [{ realm: { id: seeded ? civic.realmId : '' } }, { not: { collection: { id: seeded ? album : '' } } }],
  } as FilterDocument);
  return (
    <PatternStory path={discoverySearchHref(getLocale(), state)}>
      <form className="mx-auto max-w-2xl p-4" onSubmit={(event) => event.preventDefault()}>
        <ConditionEditor
          value={value}
          onChange={change}
          metadata={conditionMetadata(releaseRecording.release)}
          requestResources={{
            labels: [
              { kind: 'realm', id: civic.realmId, labels: { en: civic.title } },
              { kind: 'collection', id: album, labels: { en: 'Summer reading' } },
            ],
            realms: {
              async page() {
                return { realms: [civic], next: null };
              },
              async find(_, query) {
                return query.realmId === civic.realmId || query.address === civic.address ? civic : null;
              },
            },
            collections: {
              async page() {
                return { collections: collectionChoices, next: null };
              },
              async find(_, id) {
                return collectionChoices.find((entry) => entry.id === id) ?? null;
              },
            },
          }}
          locale={getLocale()}
          showApply={seeded}
        />
      </form>
    </PatternStory>
  );
}

export const NamedResources: Story = {
  render: () => <ResourceConditions />,
};

export const ChangingResources: Story = {
  render: () => <ResourceConditions seeded />,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    const apply = await canvas.findByRole('button', { name: m.search_apply() });
    const condition = () => new FormData(apply.closest('form')!).get('condition');
    const saved = condition();
    const collections = within(canvas.getByText('Summer reading').closest<HTMLElement>('[role=group]')!);
    const realms = within(canvas.getByText(civic.title).closest<HTMLElement>('[role=group]')!);
    await expect(saved).toContain(album);
    await userEvent.click(collections.getByRole('button', { name: m.catalogue_terms_action() }));
    const body = within(canvasElement.ownerDocument.body);
    const collection = await body.findByRole('textbox', { name: m.board_preview_collection() });
    await userEvent.type(collection, '/en/collections/' + collectionChoices[2]!.id + '{Enter}');
    await expect(await body.findByRole('button', { name: m.collection_picker_use() })).toBeEnabled();
    await expect(apply).toBeDisabled();
    await expect(condition()).toBeNull();
    await userEvent.keyboard('{Escape}');
    await expect(apply).toBeEnabled();
    await expect(condition()).toBe(saved);
    await userEvent.click(await realms.findByRole('button', { name: m.realm_publication_change() }));
    await userEvent.click(await body.findByRole('textbox', { name: m.realm_picker_input() }));
    await expect(apply).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await expect(apply).toBeEnabled();
    await expect(condition()).toBe(saved);
    await userEvent.click(collections.getByRole('button', { name: m.catalogue_terms_action() }));
    const list = await body.findByRole('combobox', { name: m.collection_discovery_heading() });
    await chooseSelectValue(list, collectionChoices[2]!.id);
    await userEvent.click(body.getByRole('button', { name: m.collection_picker_use() }));
    await expect(apply).toBeEnabled();
    await expect(condition()).toContain(collectionChoices[2]!.id);
    await expect(condition()).not.toContain(album);
  },
};

export const Nested: Story = {
  render: () => <NestedPage />,
  play: editAndSubmit,
};

function Failure({ restart = false, metadata = true }: { restart?: boolean; metadata?: boolean }) {
  return (
    <PatternStory path={discoverySearchHref(getLocale(), state)}>
      <HeaderSearchFilterProvider>
        <div className="p-4">
          <SearchPage
            query={state.query}
            initiallyOpen
            data={{
              queryState: state,
              condition: tree,
              refinementApplicability: { type: 'all', statement: 'all' },
              ...(metadata ? { conditionMetadata: conditionMetadata(releaseRecording.release) } : {}),
              discovery: { status: restart ? 'restart' : 'unsupported' },
              ...(restart
                ? {}
                : {
                    problem: {
                      code: 'unsupported_query',
                      errors: [
                        {
                          pointer: `${CONDITION_POINTER}/and/1/or/0/statement/range/unit`,
                          code: 'unsupported',
                        },
                      ],
                    },
                  }),
              hitTypes: {},
              yearProperties: [],
              typeChoices: [],
              groups: [],
              selectedFacets: {},
              selectedFacetLabels: {},
              facetsAvailable: metadata,
              facetRetry: false,
              facetIndexNotReady: false,
              staleCursorRestarted: false,
              sort: 'relevance',
            }}
          />
        </div>
      </HeaderSearchFilterProvider>
    </PatternStory>
  );
}

export const NativePointerRetention: Story = {
  render: () => <Failure />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const input = await page.findByRole('combobox', { name: m.refinement_unit() });
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expectSelectValue(input, '1');
    await expect(page.getByRole('button', { name: m.condition_languages_remove({ language: 'ja' }) })).toBeEnabled();
  },
};
export const LanguageAndRestart: Story = {
  render: () => <Failure restart />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const language = await page.findByRole('combobox', { name: m.condition_languages_label() });
    await userEvent.click(page.getByRole('button', { name: m.condition_languages_remove({ language: 'ja' }) }));
    await chooseSelectValue(language, 'fr');
    await userEvent.click(page.getByRole('button', { name: m.condition_languages_add() }));
    const draft = new FormData(language.closest('form')!);
    await expect(draft.getAll('language')).toEqual(['fr']);
    await expect(JSON.parse(String(draft.get('condition')))).toEqual(tree);
    // Restart returns to the first page of the committed query. Only Apply commits the draft.
    await userEvent.click(page.getByRole('button', { name: m.search_close_filters() }));
    const restart = await page.findByRole('link', { name: m.discovery_restart_action() });
    const url = new URL(restart.getAttribute('href')!, 'https://example.test');
    await expect(url.searchParams.get('cursor')).toBeNull();
    await expect(url.searchParams.getAll('language')).toEqual(['ja']);
    await expect(JSON.parse(url.searchParams.get('condition')!)).toEqual(tree);
    await expect(url.searchParams.get('q')).toBe('Prince');
  },
};
export const MetadataUnavailable: Story = { render: () => <Failure metadata={false} /> };
