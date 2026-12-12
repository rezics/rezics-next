import schema from '@rezics/launcher-contract/extension.schema.json' with { type: 'json' };
import { expect, test } from 'bun:test';
import {
  dependencyGitHubPattern,
  dependencyVersionPattern,
  maxExtensionDependencies,
} from './extension-dependencies.ts';
import { validateExtensionManifest } from './workbench.ts';

const manifest = {
  schemaVersion: 1,
  id: 'studio.ui',
  version: '1.0.0',
  name: 'Studio',
  contributes: { views: [{ id: 'guide', location: 'library', title: 'Guide', text: 'Welcome' }] },
};
const provider = { id: 'studio.tools', version: '^1.2.3', github: 'Studio-Tools/guide.v2', optional: true };
const validate = (dependencies: unknown) => validateExtensionManifest({ ...manifest, dependencies });

test('the editor schema and runtime accept the same bounded dependency syntax', () => {
  const rule = schema.properties.dependencies;
  expect(rule.maxItems).toBe(maxExtensionDependencies);
  expect(rule.items.additionalProperties).toBe(false);
  expect(rule.items.properties.version.pattern).toBe(dependencyVersionPattern.source);
  expect(new RegExp(rule.items.properties.github.pattern, 'u').source).toBe(dependencyGitHubPattern.source);
  for (const version of [
    '0.0.0',
    '^1.0.0',
    '~0.1.2',
    '>=1.2.0 <2.0.0',
    '>1.0.0',
    '<=3.2.1',
    '>=999999999.999999999.999999999 <=999999999.999999999.999999999',
  ]) {
    expect(validate([{ ...provider, version }]).dependencies?.[0]?.version).toBe(version);
  }
  expect(
    validate(Array.from({ length: 16 }, (_, i) => ({ ...provider, id: 'studio.p' + i }))).dependencies,
  ).toHaveLength(16);
});

test('reject self edges, duplicate IDs, malformed ranges, traversal, unknown fields and host results', () => {
  for (const invalid of [
    [],
    {},
    null,
    [null],
    [{ ...provider, id: manifest.id }],
    [provider, { ...provider, version: '2.0.0' }],
    Array.from({ length: 17 }, (_, i) => ({ ...provider, id: 'studio.p' + i })),
    [{ ...provider, id: 'studio.tools/slot' }],
    [{ ...provider, optional: 1 }],
    [{ ...provider, status: 'ready' }],
    [{ ...provider, blocked: false }],
    [{ id: provider.id }],
    ...[
      '*',
      'v1.0.0',
      'latest',
      '1.2',
      '~ 1.2.3',
      '1.2.3-a',
      '1.0.0+foo',
      '1.0.0 || 2.0.0',
      '01.0.0',
      '^1000000000.0.0',
      '>=1.0.0   <2.0.0',
      '>1.2.3\n',
    ].map((version) => [{ ...provider, version }]),
    ...[
      'https://github.com/A/B',
      '../path',
      'a/..',
      'user/.',
      'a/b/c',
      'a/%2e',
      'user/repo#tag',
      'a/\\repo',
      'a-/.git',
      'user/' + 'a'.repeat(101),
    ].map((github) => [{ ...provider, github }]),
  ])
    expect(() => validate(invalid)).toThrow('dependencies');
  expect(() => validateExtensionManifest({ ...manifest, dependencyPlan: { blocked: false } })).toThrow(
    'dependencyPlan',
  );
});
