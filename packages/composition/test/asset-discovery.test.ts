// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  assetResults,
  ListSelectionError,
  parseListSelection,
  platformRegistry,
  selectListPage,
  validateComposition,
  type AssetDiscovery,
  type AssetEvidence,
  type CompositionDocument,
} from '@rezics/composition';

const config: AssetDiscovery = {
  kind: 'asset',
  categories: [
    { id: 'world', title: 'World building' },
    { id: 'prop', title: { en: 'Props', fr: 'Accessoires' }, parent: 'world', kinds: ['model'], subtypes: ['prop'] },
  ],
};
const node = 'market';
const tool = { id: '018f0000-0000-7000-8000-00a000000001', label: 'Editor' };
const author = { id: '018f0000-0000-7000-8000-00a000000002', label: 'Harbor Works' };
const asset: AssetEvidence = {
  id: 'lamp',
  title: 'Lamp',
  kind: 'model',
  subtypes: ['prop'],
  authors: [author],
  versions: [
    {
      version: { id: 'first', label: 'v1' },
      formats: [{ format: 'GLB', file: { id: 'lamp-v1', label: 'lamp.glb' } }],
      licenses: ['CC0'],
      targets: [{ ...tool, versionConstraint: '3.x' }],
    },
    {
      version: { id: 'second', label: 'v2' },
      formats: [{ format: 'FBX' }],
      licenses: ['CC BY'],
      targets: [{ ...tool, versionConstraint: '4.x' }],
    },
  ],
};

test('one visible version supplies all selected values and the exact file', () => {
  const base = { node, channel: tool.id, query: 'ＨＡＲＢＯＲ', author: author.id, category: 'prop', formats: ['GLB'] };
  for (const selected of [
    { licenses: ['CC BY'] },
    { compatibleWith: { id: tool.id, versionConstraint: '4.x' } },
    { channel: author.id },
  ]) {
    const result = assetResults(config, [asset], { ...base, ...selected }, 'fr', true);
    expect(result.facets.total).toBe(0);
    expect(result.matches.size).toBe(0);
  }
  const found = assetResults(config, [asset], { ...base, licenses: ['CC0'] }, 'fr', true);
  expect(found.matches.get('lamp')).toMatchObject({
    version: { id: 'first' },
    file: { id: 'lamp-v1' },
    format: 'GLB',
    license: 'CC0',
  });
  expect(found.facets.categories).toContainEqual({ id: 'prop', label: 'Accessoires', count: 1 });
  expect(found.facets.categories).toContainEqual({ id: 'world', label: 'World building', count: 1 });
  expect(found.facets.formats).toEqual([{ id: 'GLB', label: 'GLB', count: 1 }]);
});

test('facet alternatives count the asset once, and incomplete windows can show choices without counts', () => {
  const selection = { node, formats: ['GLB'] };
  const full = assetResults(config, [asset], selection, 'en', true);
  expect(full.facets.total).toBe(1);
  expect(full.facets.formats).toContainEqual({ id: 'FBX', label: 'FBX', count: 1 });
  expect(assetResults(config, [asset], undefined, 'en', true).facets.channels).toEqual([{ ...tool, count: 1 }]);
  const open = assetResults(config, [asset], selection, 'en', false);
  expect(open.facets).not.toHaveProperty('total');
  expect(open.facets.channels).toEqual([tool]);
  expect(open.facets.categories).toContainEqual({ id: 'world', label: 'World building' });
  expect(assetResults(config, [{ ...asset, versions: [] }], selection, 'en', true).matches.size).toBe(0);
});

test('the active list owns categories, predicates and data sources', () => {
  const page = (discovery: AssetDiscovery): CompositionDocument => ({
    root: { props: {} },
    content: [
      {
        type: 'TypeList',
        props: {
          id: node,
          title: 'Models',
          types: ['rezics:CreativeAsset'],
          limit: 12,
          paged: true,
          sort: 'name',
          discovery,
        },
      },
    ],
  });
  const original = page(config);
  expect(validateComposition(platformRegistry, original)).toEqual([]);
  const sibling = {
    type: 'TypeList',
    props: { id: 'other', title: 'Other', types: ['schema:SoftwareApplication'], limit: 4, sort: 'name' },
  };
  const children = [...original.content, sibling];
  expect(validateComposition(platformRegistry, { ...original, content: children })).toEqual([
    { pointer: '/content', code: 'limit' },
  ]);
  const group = { type: 'ListTabs', props: { id: 'group', title: 'Explore', active: sibling.props.id, children } };
  const tabbed = { ...original, content: [group] };
  expect(validateComposition(platformRegistry, tabbed)).toEqual([]);
  expect(() => selectListPage(tabbed, { asset: { node } })).toThrow(ListSelectionError);
  expect(parseListSelection({ asset: { node } })).toEqual({ asset: { node } });
  const selection = { asset: { node, sort: 'collections', formats: ['GLB', 'FBX'] } };
  expect(parseListSelection(selection).asset?.formats).toEqual(['FBX', 'GLB']);
  expect(selectListPage(original, selection).content[0]!.props.sort).toBe('collections');
  expect(original.content[0]!.props.sort).toBe('name');
  for (const input of [
    { node, category: 'outside' },
    { node: 'hidden' },
    { node, author: tool.label },
    { node, sort: 'rank' },
    { node, formats: ['GLB', 'GLB'] },
    { node, query: 'x'.repeat(81) },
    { node, filter: { type: { in: ['schema:Book'] } } },
  ])
    expect(() => selectListPage(original, { asset: input })).toThrow(ListSelectionError);
  const cyclic = { ...config, categories: config.categories.map((entry) => ({ ...entry, parent: entry.id })) };
  expect(validateComposition(platformRegistry, page(cyclic))).toContainEqual({
    pointer: '/content/0/props/discovery',
    code: 'invalid',
  });
});
