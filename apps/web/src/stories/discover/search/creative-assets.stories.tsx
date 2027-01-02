import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { gameId } from '../../../kernel/fixtures/game-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { filterApplicationCopy } from '../../../search/filter-application-copy';
import { PageStory, type PageStoryContext } from '../../page';
import { openStoryFilters } from './search-results-story';
import { assetSearchRequest, inspectionReads, prepareAssetSearch } from './asset-fixture';

let visit: PageStoryContext | undefined;
function enter(context: PageStoryContext) {
  visit = context;
  return () => {
    if (context === visit) visit = undefined;
  };
}

const prepareBeaconSearch = () => prepareAssetSearch({ includeBeacon: true });
const preparePendingSearch = () => prepareAssetSearch({ indexNotReady: true });
function browse(prepareFixture: typeof prepareAssetSearch, path = '/discover') {
  return <PageStory prepareSessionOnEntry path={path} prepareFixture={prepareFixture} onReady={enter} />;
}

const meta = {
  title: 'Discover/Search/Creative assets',
  parameters: { layout: 'fullscreen', admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'] },
  render: () => browse(prepareAssetSearch),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Browse: Story = {};

const types = { type: { in: ['rezics:CreativeAsset', 'rezics:AssetVersion'] } };
const code = (property: string, value: string) => ({ statement: { property, in: [value] } });
const exact = (property: string, value: string, unit = '1') => ({
  statement: { property, range: { type: 'quantity', unit, gte: value, lte: value } },
});

export const ModelIndexUnavailable: Story = {
  name: '3D model search before results are ready',
  render: () => browse(preparePendingSearch),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('link', { name: m.rw_catalogue_code_model() }));
    await expect(await canvas.findByText(m.search_reader_results_not_ready())).toBeVisible();
    const filters = within(canvas.getByRole('list', { name: filterApplicationCopy(getLocale()).current }));
    const without = (label: string) =>
      new URL(
        filters.getByRole('link', { name: (name) => name.includes(label) }).getAttribute('href')!,
        location.origin,
      ).searchParams;
    await userEvent.click(canvas.getByRole('button', { name: m.search_collection_check_stop() }));
    const scope = canvas.getByRole('button', { name: m.asset_search_scope() });
    await userEvent.click(scope);
    const removeTypes = await within(scope.ownerDocument.body).findByRole('link', {
      name: m.search_empty_remove_type({ type: m.asset_search_scope() }),
    });
    await expect([...new URL(removeTypes.getAttribute('href')!, location.origin).searchParams]).toEqual([
      ['f.rezics:assetKind', 'model'],
    ]);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(scope).toHaveFocus());
    await expect(without(m.rw_catalogue_code_model()).getAll('f.type')).toEqual(types.type.in);
    await expect(without(m.rw_catalogue_code_model()).has('f.rezics:assetKind')).toBe(false);
    await expect(canvas.queryByRole('button', { name: m.asset_search_models() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: 'North Quay lantern' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.search_collection_check_start() }));
    await expect(await canvas.findByRole('link', { name: 'North Quay lantern' }, { timeout: 6000 })).toBeVisible();
  },
};

export const PastedPackageKind: Story = {
  name: 'Remove a package code pasted as an asset type',
  tags: ['!dev', 'interaction'],
  render: () =>
    browse(
      preparePendingSearch,
      '/search?f.type=rezics%3ACreativeAsset&f.type=rezics%3AAssetVersion&f.rezics%3AassetKind=model&f.rezics%3AassetKind=mod',
    ),
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText(m.search_reader_results_not_ready());
    const filters = within(canvas.getByRole('list', { name: filterApplicationCopy(getLocale()).current }));
    const unknown = filters.getByRole('link', {
      name: (name) => name.includes(m.search_constraint_identity_value_unavailable()),
    });
    await expect(
      new URL(unknown.getAttribute('href')!, location.origin).searchParams.getAll('f.rezics:assetKind'),
    ).toEqual(['model']);
    await userEvent.click(unknown);
    await canvas.findByRole('link', { name: 'North Quay lantern' });
    await expect(assetSearchRequest()?.filter).toEqual({ and: [types, code('rezics:assetKind', 'model')] });
  },
};

const prepareWithoutOptions = () => prepareAssetSearch({ firstFacetStatus: 503, inspect: true });
const preparePendingOptions = () => prepareAssetSearch({ firstFacetStatus: 202 });
const assetSearch = '/search?f.type=rezics%3ACreativeAsset&f.type=rezics%3AAssetVersion&f.rezics%3AassetKind=';

export const ModelCatalogue: Story = {
  name: 'Filter the 3D model catalogue',
  render: () => browse(prepareAssetSearch, assetSearch + 'model'),
};

export const ModelWithoutOptions: Story = {
  name: 'Choose a GLB and a declared licence while options are unavailable',
  render: () => browse(prepareWithoutOptions, assetSearch + 'model'),
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await openStoryFilters(canvasElement);
    const limits = await page.findByRole('group', { name: m.asset_search_triangles() });
    await userEvent.type(within(limits).getByRole('textbox', { name: m.refinement_upper() }), '35000');
    await expect(page.getByRole('button', { name: m.search_facet_retry() })).toBeVisible();
    await expect(page.getByRole('button', { name: m.search_book_switch() })).toBeVisible();
    await expect(page.getByText(m.search_choices_from_results())).toBeVisible();
    const format = 'GLB (glTF) · model/gltf-binary';
    const licence = 'CC-BY-4.0';
    await userEvent.click(page.getByRole('checkbox', { name: format }));
    await userEvent.click(page.getByRole('checkbox', { name: licence }));
    await expect(page.getByRole('checkbox', { name: licence })).toBeChecked();
    await expect(inspectionReads).toEqual([]);
    await expect(assetSearchRequest()?.filter).toEqual({ and: [types, code('rezics:assetKind', 'model')] });
  },
};

export const SheetWhilePreparing: Story = {
  name: 'Choose a grid while format choices are being prepared',
  render: () => browse(preparePendingOptions, assetSearch + 'sprite'),
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await openStoryFilters(canvasElement);
    const advanced = await waitFor(() =>
      page.queryByRole('checkbox', { name: m.asset_search_packed() })
        ? undefined
        : page.getByRole('button', { name: m.search_advanced_filters(), pressed: false }),
    );
    if (advanced) await userEvent.click(advanced);
    await userEvent.click(await page.findByRole('checkbox', { name: m.asset_search_packed() }));
    await expect(page.getByLabelText(m.asset_search_edge())).toBeVisible();
    await userEvent.click(page.getByRole('checkbox', { name: 'PNG' }));
    await expect(page.getByRole('checkbox', { name: 'PNG' })).toBeChecked();
    // These sheets disclose no licence. The lantern's licence belongs to another search.
    await expect(page.queryByRole('checkbox', { name: 'CC-BY-4.0' })).toBeNull();
    await waitFor(() => expect(page.queryByText(m.search_choices_from_results())).toBeNull(), { timeout: 6000 });
    await expect(page.getByRole('checkbox', { name: 'PNG' })).toBeChecked();
    await expect(page.getByLabelText(m.asset_search_edge())).toBeVisible();
  },
};

export const RecoverLicence: Story = {
  name: 'Keep the exact format and licence when choices recover',
  render: () => browse(prepareWithoutOptions, assetSearch + 'model'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const format = 'GLB (glTF) · model/gltf-binary';
    const licence = 'CC-BY-4.0';
    await openStoryFilters(canvasElement);
    await userEvent.click(await page.findByRole('checkbox', { name: format }));
    await userEvent.click(page.getByRole('button', { name: m.search_facet_retry() }));
    await waitFor(() => expect(page.queryByText(m.search_choices_from_results())).toBeNull());
    await expect(page.getByRole('checkbox', { name: format })).toBeChecked();
    const choice = page.getByRole('checkbox', { name: licence });
    await expect(choice).not.toBeChecked();
    await userEvent.click(choice);
    await expect(page.getByRole('checkbox', { name: licence })).toBeChecked();
    await expect(assetSearchRequest()?.filter).toEqual({ and: [types, code('rezics:assetKind', 'model')] });
    await userEvent.click(page.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
    const selected = [types, code('rezics:assetKind', 'model'), code('schema:encodingFormat', 'model/gltf-binary')];
    await waitFor(() =>
      expect(assetSearchRequest()?.filter).toEqual({ and: [...selected, code('rezics:licenseName', licence)] }),
    );
    const remove = await canvas.findByRole('link', { name: (name) => name.includes(licence) });
    await userEvent.click(remove);
    await waitFor(() => expect(assetSearchRequest()?.filter).toEqual({ and: selected }));
    await expect(inspectionReads).toEqual([]);
  },
};

const prepareInspection = () => prepareAssetSearch({ inspect: true });
const preparePartialSheet = () => prepareAssetSearch({ inspect: true, partialSheet: true });
const prepareInterrupted = () => prepareAssetSearch({ inspect: true, interrupted: true });
const specs = (title: string) => ({ name: m.asset_inspect_action() + ' · ' + title });
const record = (title: string) => ({ name: m.asset_inspect_open() + ' · ' + title });

export const InspectModel: Story = {
  name: 'Choose between two GLBs for a 35,000 triangle budget',
  render: () => browse(prepareInspection),
  play: async ({ canvas, userEvent }) => {
    const first = 'Quayside lantern · 1.1';
    const second = 'Quayside lantern · 1.2';
    const count = new Intl.NumberFormat(getLocale());
    await userEvent.click(await canvas.findByRole('link', { name: m.rw_catalogue_code_model() }));
    const parent = await canvas.findByRole('button', specs('Quayside lantern'));
    await expect(inspectionReads).toEqual([]);
    await userEvent.click(parent);
    await canvas.findByText(m.asset_inspect_missing());
    await userEvent.click(canvas.getByRole('button', specs(first)));
    await canvas.findByText(count.format(46080));
    await userEvent.click(canvas.getByRole('button', specs(second)));
    await canvas.findByText(count.format(30048));
    await expect(canvas.queryByText(count.format(46080))).toBeNull();
    await expect(canvas.getByRole('link', record(second)).getAttribute('href')).toContain(gameId(462));
    await expect(inspectionReads).toEqual([460, 461, 462].map(gameId));
  },
};

const modelLimits = (lte: string, gte?: string) =>
  assetSearch +
  'model&f.schema%3AencodingFormat=model%2Fgltf-binary&f.rezics%3AlicenseName=CC-BY-4.0&r.rezics%3AtriangleCount=' +
  encodeURIComponent(JSON.stringify({ type: 'quantity', unit: '1', gte, lte }));

export const AppliedModelLimit: Story = {
  name: 'Check a GLB against the applied triangle limit',
  render: () => browse(prepareInspection, modelLimits('35000')),
};

const earlier = 'Quayside lantern · 1.1';
const later = 'Quayside lantern · 1.2';

export const CompareModels: Story = {
  name: 'Compare two records and remove the limit without changing the rows',
  tags: ['!dev', 'interaction'],
  render: () => browse(prepareInspection, modelLimits('46080')),
  play: async ({ canvas, userEvent }) => {
    const format = new Intl.NumberFormat(getLocale()).format;
    const first = await canvas.findByRole('button', specs(earlier));
    await expect(inspectionReads).toEqual([]);
    await userEvent.click(first);
    await canvas.findByText(m.asset_inspect_at_limit({ limit: format(46080) }));
    await userEvent.click(canvas.getByRole('button', { name: m.asset_inspect_keep() }));
    await expect(inspectionReads).toEqual([gameId(461)]);
    await userEvent.click(canvas.getByRole('button', specs(later)));
    await canvas.findByText(m.asset_inspect_below_max({ limit: format(46080), gap: format(16032) }));
    await expect(canvas.getByText(format(46080))).toBeVisible();
    await expect(canvas.getByText(format(30048))).toBeVisible();
    await expect(canvas.getByRole('link', record(earlier)).getAttribute('href')).toContain(gameId(461));
    await expect(canvas.getByRole('link', record(later)).getAttribute('href')).toContain(gameId(462));
    await userEvent.click(canvas.getByRole('link', { name: (name) => name.includes(m.asset_search_triangles()) }));
    await waitFor(() => expect(canvas.queryByText(format(30048))).toBeNull());
    await expect(await canvas.findByRole('button', specs(earlier))).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('button', specs(later))).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByText(format(46080))).toBeNull();
    await expect(inspectionReads).toEqual([461, 462, 461].map(gameId));
  },
};

const splitPages = () => prepareAssetSearch({ inspect: true, splitModels: true });
export const SplitModels: Story = {
  name: 'Model comparison across two pages',
  render: () => browse(splitPages, modelLimits('46080')),
};
export const CompareAcrossPages: Story = {
  name: 'Keep a model across pages and review a changed revision',
  tags: ['!dev', 'interaction'],
  render: () => browse(splitPages, modelLimits('46080')),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', specs(earlier)));
    await userEvent.click(await canvas.findByRole('button', { name: m.asset_inspect_keep() }));
    const next = canvasElement.querySelector<HTMLAnchorElement>('[data-window-action="next"]');
    if (next && next.getAttribute('aria-disabled') !== 'true') await userEvent.click(next);
    await userEvent.click(await canvas.findByRole('button', specs(later)));
    await canvas.findByText(m.asset_inspect_changed());
    await expect(inspectionReads).toEqual([461, 462, 461].map(gameId));
    await expect(canvas.getByRole('link', record(earlier)).getAttribute('href')).toContain(gameId(461));
    await expect(canvas.getByRole('link', record(later)).getAttribute('href')).toContain(gameId(462));
    await userEvent.click(canvas.getByRole('button', { name: m.asset_inspect_end() }));
    await expect(canvas.queryByRole('link', record(earlier))).toBeNull();
  },
};

const prepareRevisions = () => prepareAssetSearch({ inspect: true, revisedModels: true });
export const RevisedModelCounts: Story = {
  name: 'Compare a bounded count with a corrected zero after retry',
  tags: ['!dev', 'interaction'],
  render: () => browse(prepareRevisions, modelLimits('46080', '30048')),
  play: async ({ canvas, userEvent }) => {
    const format = new Intl.NumberFormat(getLocale()).format;
    const first = await canvas.findByRole('button', specs(earlier));
    await userEvent.click(first);
    await canvas.findByText(m.asset_inspect_missing());
    await expect(canvas.queryByRole('button', { name: m.asset_inspect_keep() })).toBeNull();
    await userEvent.click(first);
    await userEvent.click(first);
    await canvas.findByText('46080 (≥ +46080; ≤ +46080)');
    await userEvent.click(canvas.getByRole('button', { name: m.asset_inspect_keep() }));
    await expect(canvas.queryByText(m.asset_inspect_at_limit({ limit: format(46080) }), { exact: false })).toBeNull();
    await userEvent.click(canvas.getByRole('button', specs(later)));
    await canvas.findByText(m.asset_inspect_unavailable());
    await expect(inspectionReads).toEqual([461, 461, 462, 461].map(gameId));
    await userEvent.click(canvas.getByRole('button', { name: m.search_facet_retry() }));
    await canvas.findByText(m.asset_inspect_below_min({ gap: format(30048), limit: format(30048) }));
    await expect(canvas.getByText(format(0), { selector: 'strong' })).toBeVisible();
    for (const revision of [3, 4]) await expect(canvas.getByText(m.asset_inspect_revision({ revision }))).toBeVisible();
    await expect(inspectionReads).toEqual([461, 461, 462, 461, 462, 461].map(gameId));
  },
};

export const InspectSheet: Story = {
  name: 'Choose the 32 px grid from two moth sheets',
  render: () => browse(prepareInspection),
  play: async ({ canvas, userEvent }) => {
    const version = 'Harbour moth · 1.0';
    await userEvent.click(await canvas.findByRole('link', { name: m.asset_search_sheets() }));
    await userEvent.click(await canvas.findByRole('button', specs('Harbour moth')));
    const larger = await canvas.findByText(m.asset_search_cell({ width: 48, height: 48 }));
    await userEvent.click(canvas.getByRole('button', specs(version)));
    await canvas.findByText(m.asset_search_cell({ width: 32, height: 32 }));
    await expect(larger).not.toBeInTheDocument();
    await expect(canvas.getByText(m.asset_inspect_cells({ columns: 4, rows: 2, count: 8 }))).toBeVisible();
    await expect(canvas.getByRole('link', record(version)).getAttribute('href')).toContain(gameId(464));
    await expect(inspectionReads).toEqual([463, 464].map(gameId));
  },
};

export const PartialGrid: Story = {
  name: 'Keep the reported bounds and withhold an unreliable cell size',
  tags: ['!dev', 'interaction'],
  render: () => browse(preparePartialSheet),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('link', { name: m.asset_search_sheets() }));
    await userEvent.click(await canvas.findByRole('button', specs('Harbour moth · 1.0')));
    await canvas.findByText(m.asset_search_sheet({ width: '128 (≥ +127; ≤ +129)', height: '64' }));
    await expect(canvas.queryByText(m.asset_inspect_cells({ columns: 4, rows: 2, count: 8 }))).toBeNull();
    await expect(canvas.queryByText(m.asset_search_cell({ width: 32, height: 32 }))).toBeNull();
  },
};

export const ChangedVersion: Story = {
  name: 'Retry a read after a version change',
  tags: ['!dev', 'interaction'],
  render: () => browse(prepareInterrupted),
  play: async ({ canvas, userEvent }) => {
    const version = 'Quayside lantern · 1.2';
    await userEvent.click(await canvas.findByRole('link', { name: m.rw_catalogue_code_model() }));
    await userEvent.click(await canvas.findByRole('button', specs(version)));
    await canvas.findByText(m.asset_inspect_unavailable());
    await userEvent.click(canvas.getByRole('button', { name: m.search_facet_retry() }));
    await canvas.findByText(m.asset_inspect_changed());
    await expect(canvas.queryByText(new Intl.NumberFormat(getLocale()).format(30048))).toBeNull();
    await expect(canvas.getByRole('link', record(version)).getAttribute('href')).toContain(gameId(462));
    await expect(inspectionReads).toEqual([gameId(462), gameId(462)]);
  },
};

export const LanternVersion: Story = {
  name: 'Find a glTF lantern with up to 35,000 recorded triangles',
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const version = 'North Quay lantern · 1.2';
    const parent = 'North Quay lantern';
    const earlier = 'North Quay lantern · 1.1';
    await userEvent.click(await canvas.findByRole('link', { name: m.rw_catalogue_code_model() }));
    await canvas.findByRole('link', { name: parent });
    await canvas.findByRole('link', { name: earlier });
    await openStoryFilters(canvasElement);
    const limits = await page.findByRole('group', { name: m.asset_search_triangles() });
    await userEvent.type(within(limits).getByRole('textbox', { name: m.refinement_upper() }), '35000');
    await userEvent.click(page.getByRole('checkbox', { name: 'glTF' }));
    await userEvent.click(page.getByRole('checkbox', { name: 'CC-BY-4.0' }));
    await userEvent.click(page.getByRole('button', { name: m.search_book_switch() }));
    const query = await page.findByRole('combobox', { name: m.search_label() });
    await userEvent.type(query, 'lantern');
    await userEvent.click(page.getByRole('button', { name: m.search_submit() }));
    await waitFor(() => expect(assetSearchRequest()?.text).toBe('lantern'));
    await expect(assetSearchRequest()?.filter).toEqual({
      and: expect.arrayContaining([
        types,
        code('rezics:assetKind', 'model'),
        code('schema:encodingFormat', 'glTF'),
        code('rezics:licenseName', 'CC-BY-4.0'),
        { statement: { property: 'rezics:triangleCount', range: { type: 'quantity', unit: '1', lte: '35000' } } },
      ]),
    });
    await waitFor(() => expect(canvas.queryByRole('link', { name: earlier })).toBeNull());
    await expect(canvas.queryByRole('link', { name: parent })).toBeNull();
    const target = await canvas.findByRole('link', { name: version });
    await expect(target.getAttribute('href')).toContain(gameId(401));
    const { router } = visit!;
    const search = router.state.location.publicHref;
    await userEvent.click(target);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_asset_reuse() }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.subject_asset_reuse() })).toHaveFocus());
    await expect(canvas.getByRole('link', { name: 'Harbour lantern · GLB' }).getAttribute('href')).toContain(
      gameId(415),
    );
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(search));
    await waitFor(() => expect(canvas.getByRole('link', { name: version })).toHaveFocus());
  },
};

export const MimeFormat: Story = {
  name: 'Find a GLB model by its exact MIME type',
  tags: ['!dev', 'interaction'],
  render: () => browse(prepareBeaconSearch),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const format = 'GLB (glTF) · model/gltf-binary';
    const other = 'North Quay lantern · 1.2';
    await userEvent.click(await canvas.findByRole('link', { name: m.rw_catalogue_code_model() }));
    await canvas.findByRole('link', { name: other });
    await expect(
      await canvas.findByText('GLB (glTF)', { selector: '[data-property="schema:encodingFormat"]' }),
    ).toHaveAttribute('title', 'model/gltf-binary');
    await openStoryFilters(canvasElement);
    await userEvent.click(await page.findByRole('checkbox', { name: format }));
    await userEvent.click(page.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
    await waitFor(() =>
      expect(assetSearchRequest()?.filter).toEqual({
        and: [types, code('rezics:assetKind', 'model'), code('schema:encodingFormat', 'model/gltf-binary')],
      }),
    );
    await waitFor(() => expect(canvas.queryByRole('link', { name: other })).toBeNull());
    await expect(await canvas.findByRole('link', { name: (name) => name.includes(format) })).toBeVisible();
    const target = await canvas.findByRole('link', { name: 'Beacon housing · 1.0' });
    await expect(target.getAttribute('href')).toContain(gameId(435));
    const search = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    await expect(search.getAll('f.schema:encodingFormat')).toEqual(['model/gltf-binary']);
  },
};

export const PackedSheet: Story = {
  name: 'Find 32 px tiles in a known grid',
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const other = 'Breakwater tiles';
    const moth = 'Lantern moth';
    const selected = 'Quay paving tiles';
    const apply = { name: filterApplicationCopy(getLocale()).apply };
    await userEvent.click(await canvas.findByRole('link', { name: m.asset_search_sheets() }));
    await canvas.findByRole('link', { name: other });
    await openStoryFilters(canvasElement);
    await userEvent.click(await page.findByRole('checkbox', { name: 'PNG' }));
    await userEvent.click(page.getByRole('button', apply));
    const plain = [types, code('rezics:assetKind', 'sprite'), code('schema:encodingFormat', 'PNG')];
    await waitFor(() => expect(assetSearchRequest()?.filter).toEqual({ and: plain }));
    await canvas.findByRole('link', { name: other });
    await canvas.findByRole('link', { name: moth });
    await openStoryFilters(canvasElement);
    await userEvent.click(await page.findByRole('checkbox', { name: m.asset_search_packed() }));
    await userEvent.type(page.getByLabelText(m.asset_search_edge()), '32');
    await userEvent.click(page.getByRole('button', apply));
    await page.findByText(m.asset_search_invalid());
    await waitFor(() => expect(page.getByLabelText(m.asset_media_cols())).toHaveFocus());
    await expect(assetSearchRequest()?.filter).toEqual({ and: plain });
    await userEvent.type(page.getByLabelText(m.asset_media_cols()), '4');
    await userEvent.type(page.getByLabelText(m.asset_media_rows()), '2');
    const dimensions = m.asset_search_sheet({ width: 128, height: 64 });
    await expect(page.getByText(dimensions)).toBeVisible();
    await userEvent.click(page.getByRole('button', apply));
    const pixel = 'https://rezics.com/vocab/pixel';
    await waitFor(() =>
      expect(assetSearchRequest()?.filter).toEqual({
        and: expect.arrayContaining([
          ...plain,
          exact('rezics:spriteColumns', '4'),
          exact('rezics:spriteRows', '2'),
          exact('rezics:pixelWidth', '128', pixel),
          exact('rezics:pixelHeight', '64', pixel),
        ]),
      }),
    );
    await waitFor(() => expect(canvas.queryByRole('link', { name: other })).toBeNull());
    await expect(canvas.queryByRole('link', { name: moth })).toBeNull();
    const { router } = visit!;
    const search = router.state.location.publicHref;
    await userEvent.click(await canvas.findByRole('link', { name: selected }));
    await canvas.findByText(m.asset_search_cell({ width: 32, height: 32 }));
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(search));
    await userEvent.click(await canvas.findByRole('link', { name: (name) => name.includes(dimensions) }));
    await canvas.findByRole('link', { name: other });
    await expect(canvas.getByRole('link', { name: selected })).toBeVisible();
    await expect(
      new URL(router.state.location.publicHref, location.origin).searchParams.get('f.schema:encodingFormat'),
    ).toBe('PNG');
  },
};
