import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import releaseRecording from '../../../kernel/recorded/definitions-release.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { parseSearch } from '../../../router-search';
import { conditionMetadata } from '../../../search/condition-editor-model';
import { SearchPage } from '../../../search/search';
import { discoverySearchParams, searchLoaderDeps } from '../../../search/search-params';
import { searchUnavailablePage } from '../../../search/search-recovery';
import { Refinement, type RefinementData } from '../../../search/refinement/refinement';
import { refinementProperties, type RefinementConditions } from '../../../search/refinement/model';
import type { FacetState } from '../../../search/refinement/request';
import { PageStory, PatternStory, pageReady } from '../../page';
import { openStoryFilters } from './search-results-story';

const properties = refinementProperties(releaseRecording.release, 'schema:Book');
const types = Object.entries(releaseRecording.release.types)
  .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
  .map(([value, definition]) => ({ value, labels: definition.labels }));
// Typed presentation fixtures for the adopted wire; neither native recordings nor visual approval.
const initial: FacetState = {
  status: 'ready',
  page: {
    facets: [{ property: 'type', values: types.slice(0, 10), next: 'opaque-story-type-next' }],
    as_of: '2026-10-31T00:00:00Z',
  },
};
const meta = {
  title: 'Discover/Search/Search Refinement',
  id: 'patterns-discovery-search-refinement',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The live Search refinement region. Review at 390 and 1280 with locale and theme globals. Continuation fixtures describe the adopted wire; native and visual review remain pending.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({
  state = initial,
  conditions = { facetValues: {} },
}: {
  state?: FacetState;
  conditions?: RefinementConditions;
}) {
  const data: RefinementData = { key: 'story-release-public-anonymous', properties, initial: state };
  return (
    <PatternStory>
      <div className="mx-auto max-w-sm">
        <Refinement
          data={data}
          conditions={conditions}
          query="The"
          locale={getLocale()}
          load={async (facets) => ({
            status: 'ready',
            page: {
              facets: facets.map(({ property, cursor }) => ({
                property,
                values: property === 'type' ? (cursor ? types.slice(10, 20) : types.slice(0, 10)) : [],
                next: property === 'type' && !cursor ? 'opaque-story-type-next' : null,
              })),
              as_of: '2026-10-31T00:00:00Z',
            },
          })}
        />
      </div>
    </PatternStory>
  );
}

export const Values: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const more = await canvas.findByRole('button', { name: m.refinement_more_values() });
    const values = () => canvas.getAllByRole('checkbox').map((field) => field.getAttribute('value'));
    await expect(values()).toEqual(types.slice(0, 10).map(({ value }) => value));
    await userEvent.click(more);
    // The next facet window replaces the previous one, even when both contain ten values.
    await waitFor(() => expect(values()).toEqual(types.slice(10, 20).map(({ value }) => value)));
    await expect(canvas.queryByRole('button', { name: m.refinement_more_values() })).toBeNull();
  },
};
export const Selected: Story = {
  render: () => (
    <Example
      conditions={{
        facetValues: { type: [types[0]!.value] },
        ranges: { 'schema:datePublished': { gte: 1900, lte: 2026 } },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect((await canvas.findAllByRole('checkbox'))[0]).toBeChecked();
    await expect(canvas.getByRole('link', { name: m.refinement_clear() })).toHaveAttribute(
      'href',
      `/${getLocale()}/search?q=The`,
    );
  },
};
export const Range: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectValue(await canvas.findByRole('combobox', { name: m.refinement_property() }), 'schema:wordCount');
    await expectSelectValue(canvas.getByRole('combobox', { name: m.refinement_unit() }), '1');
    const minimum = canvas.getAllByRole('spinbutton', { name: m.refinement_lower() })[0]!;
    await userEvent.type(minimum, '1000001');
    await expect(minimum).toHaveValue(1000001);
  },
};
export const Unavailable: Story = {
  render: () => <Example state={{ status: 'unavailable', code: 'invalid_facet_response' }} />,
};
export const Refused: Story = {
  render: () => <Example state={{ status: 'refused', httpStatus: 403, code: 'platform_closed' }} />,
};
export const PreparingThenReady: Story = {
  render: () => <Example state={{ status: 'preparing', httpStatus: 202, retryAt: Date.now() + 1000 }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.search_collection_check_stop() })).toBeEnabled();
    await expect(
      await canvas.findByRole('button', { name: m.refinement_more_values() }, { timeout: 5000 }),
    ).toBeEnabled();
  },
};
export const Preparing: Story = {
  render: () => <Example state={{ status: 'preparing', httpStatus: 503, code: 'index_not_ready' }} />,
};
export const Restart: Story = {
  render: () => (
    <Example
      state={{ status: 'restart', httpStatus: 409, code: 'search_restart_required' }}
      conditions={{ facetValues: { type: ['schema:Book'] } }}
    />
  ),
};
export const PageFilters: Story = {
  render: () => <PageStory path="/search?q=The&type=schema%3ABook" />,
  play: async (context) => {
    await pageReady(context);
    const editor = within(await openStoryFilters(context.canvasElement));
    await expectSelectValue(await editor.findByRole('combobox', { name: m.search_subject_type() }), 'schema:Book');
  },
};

const keyword = 'schema:keywords';
const membership = JSON.stringify({ collection: { id: '01a10000-0000-7000-8000-000000000002' } });
const tags = ['01a10000-0000-7000-8000-000000000071', '01a10000-0000-7000-8001-000000000071'];
const bounds = {
  'r.schema:wordCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '80000', lte: '120000' }),
  'r.rezics:chapterCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '101' }),
};

/** Reopen the submitted URL fields with the excluded ID absent from the next scoped facet. */
function CollectionBookFilters() {
  const [request, open] = useState(() =>
    searchLoaderDeps({ q: 'Glass Almanac', type: 'schema:Book', filter: membership, ...bounds }),
  );
  const values = tags
    .filter((id) => !request.condition || id !== tags[1])
    .map((value) => ({ value, labels: { en: 'Warfare' } }));
  return (
    <PatternStory visitor="Signed Out">
      <div className="mx-auto max-w-sm">
        <SearchPage
          filtersOnly
          query={request.query}
          editor={{
            query: request.query,
            validate: () => true,
            revert: () => {},
            dismiss: () => {},
            submit: (next) => open(searchLoaderDeps(parseSearch(discoverySearchParams(next).toString()))),
          }}
          data={{
            ...searchUnavailablePage(request, conditionMetadata(releaseRecording.release)),
            recovery: { status: 'ready' },
            refinementApplicability: { type: 'all', statement: 'all' },
            facetsAvailable: true,
            refinement: {
              key: JSON.stringify(request),
              properties: properties.filter(
                ({ property }) => property === keyword || Object.hasOwn(bounds, 'r.' + property),
              ),
              initial: {
                status: 'ready',
                page: { as_of: '2026-10-31T00:00:00Z', facets: [{ property: keyword, values, next: null }] },
              },
            },
          }}
        />
      </div>
    </PatternStory>
  );
}

export const ExactCollectionTag: Story = {
  name: 'Require or exclude one exact tag in a Collection',
  render: () => <CollectionBookFilters />,
  play: async ({ canvas, userEvent }) => {
    const choices = () => canvas.getAllByRole('checkbox', { name: /Warfare/ });
    const submit = () => canvas.getByRole('button', { name: m.search_submit() });
    const fields = () => new FormData(submit().closest('form')!);
    const exclude = () =>
      canvas.getAllByRole('button', { name: (name) => name.startsWith(m.search_book_exclude() + ' · ') })[1]!;
    const [first, second] = choices();
    expect(first!.closest('label')!.textContent).not.toBe(second!.closest('label')!.textContent);
    await userEvent.click(second!);
    expect(fields().getAll('f.' + keyword)).toEqual([tags[1]]);
    await userEvent.click(exclude());
    expect(fields().has('f.' + keyword)).toBe(false);
    await userEvent.click(canvas.getByRole('button', { name: m.search_filter_revert_action() }));
    expect(fields().has('condition')).toBe(false);
    await userEvent.click(exclude());
    await userEvent.click(submit());
    const remove = await canvas.findByRole('button', {
      name: (name) => name.includes('000071') && !name.includes('Warfare'),
    });
    expect(choices()).toHaveLength(1);
    const exclusion = { not: { statement: { property: keyword, in: [tags[1]] } } };
    expect(JSON.parse(String(fields().get('condition')))).toEqual(exclusion);
    remove.focus();
    await userEvent.keyboard('{Enter}');
    expect(fields().has('condition')).toBe(false);
    expect(fields().has('f.' + keyword)).toBe(false);
    expect(fields().get('q')).toBe('Glass Almanac');
    expect(fields().get('filter')).toBe(membership);
    for (const [key, range] of Object.entries(bounds))
      expect(JSON.parse(String(fields().get(key)))).toEqual(JSON.parse(range));
  },
};
