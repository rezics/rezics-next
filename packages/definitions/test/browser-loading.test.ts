import { expect, test } from 'bun:test';
import { createReleasedRelationDirectionResolver } from '@rezics/definitions';
import { releaseDigest, valueSchema, DATA_TYPES, type Release } from '../src/index.ts';
import { bundledDigest, bundledRelease } from '../src/bundled.ts';
import {
  bundledCompletedUnit,
  bundledLegacyCopyStatusLabels,
  bundledTypeDescriptions,
  bundledLibraryStateLabels,
} from '@rezics/definitions/bundled-display';
import {
  completedUnitDisplay,
  completedUnitForType,
  libraryStateDisplay,
  libraryDisplayLabels,
} from '../src/library-state-display.ts';
import display from '../release/display.json';
import { releaseDigest as portableDigest } from '../src/browser.ts';

test('the bundled display entry preserves released descriptions and fixed legacy copy labels', () => {
  const descriptions = Object.entries(bundledRelease.types).filter(([, type]) => type.descriptions);
  expect(Object.keys(display.typeDescriptions).sort()).toEqual(descriptions.map(([id]) => id).sort());
  for (const [id, type] of descriptions) expect(bundledTypeDescriptions(id)).toEqual(type.descriptions);
  const statuses = bundledRelease.libraryProfiles!['legacy-fixed-v1']!.copies!.kinds.find(
    (kind) => kind.id === 'legacy-unspecified',
  )!.statuses;
  expect(Object.keys(display.legacyCopyStatusLabels).sort()).toEqual(statuses.map(({ id }) => id).sort());
  for (const { id, labels } of statuses) expect(bundledLegacyCopyStatusLabels(id)).toEqual(labels);
  expect(bundledTypeDescriptions('constructor')).toBeUndefined();
  expect(bundledLegacyCopyStatusLabels('__proto__')).toBeUndefined();
});

test('the display vocabulary preserves current states, legacy fallback and untrusted identifiers', () => {
  expect(libraryStateDisplay(bundledRelease)).toEqual(display.libraryStateLabels);
  expect(bundledLibraryStateLabels('__proto__', 'constructor')).toBeUndefined();
  const release = structuredClone(bundledRelease);
  const bookProfile = release.types['schema:Book']!.library!.profileId;
  const states = release.libraryProfiles![bookProfile]!.entryStateSet!.states;
  const original = states[0]!;
  const extra = { id: 'added', labels: { en: 'Extra' } };
  const changed = { ...original, labels: { en: 'Custom' } };
  states.splice(0, states.length, changed, extra);
  const projected = libraryStateDisplay(release);
  expect(libraryDisplayLabels(projected, 'schema:Book', original.id)).toEqual(changed.labels);
  expect(libraryDisplayLabels(projected, 'schema:Book', extra.id)).toEqual(extra.labels);
  expect(libraryDisplayLabels(projected, 'constructor', extra.id)).toBeUndefined();
  expect(libraryDisplayLabels(projected, 'schema:Movie', original.id)?.en).toBe('Want to watch');
  expect(bundledLibraryStateLabels('schema:Book', 'planned')?.['zh-Hant']).toBe('想讀');
  expect(bundledLibraryStateLabels('schema:VideoGame', 'completed')?.['zh-Hant']).toBe('玩過');
  const legacy = release.libraryProfiles!['legacy-fixed-v1']!.entryStateSet!.states[1]!;
  expect(libraryDisplayLabels(projected, 'schema:Book', legacy.id)).toEqual(legacy.labels);
});

test('a stored count takes one current descriptor before considering a legacy unit', () => {
  expect(completedUnitDisplay(bundledRelease)).toEqual(display.completedUnits);
  expect(bundledCompletedUnit('__proto__', 'constructor')).toBeUndefined();
  const release = structuredClone(bundledRelease);
  const id = release.types['schema:Book']!.library!.profileId;
  const current = release.libraryProfiles![id]!;
  const legacy = release.libraryProfiles!['legacy-fixed-v1']!.progress!.allowed;
  const page = legacy.find(({ mode }) => mode === 'completed_units')!.units.find(({ id }) => id === 'page')!;
  current.progress = {
    allowed: [
      { mode: 'scalar_amount', units: [{ ...page, id: 'chapter', labels: { en: 'Wrong mode' } }] },
      {
        mode: 'completed_units',
        units: [
          {
            ...page,
            labels: { en: 'Leaf' },
            countForms: { en: { one: 'leaf', other: 'leaves' } },
            dimension: 'leaves',
            minimum: '1',
          },
        ],
      },
    ],
  };
  const projected = completedUnitDisplay(release);
  expect(completedUnitForType(projected, 'schema:Book', 'page')).toEqual({
    labels: { en: 'Leaf' },
    countForms: { en: { one: 'leaf', other: 'leaves' } },
    dimension: 'leaves',
  });
  expect(completedUnitForType(projected, 'schema:Book', 'chapter')).toEqual(projected.legacy.chapter);
  expect(completedUnitForType(projected, 'constructor', 'page')).toEqual(projected.legacy.page);
  expect(completedUnitForType(projected, 'schema:Book', '__proto__')).toBeUndefined();
});

test('browser package exports load portable helpers and compiled data without native initialization', async () => {
  const result = await Bun.build({
    entrypoints: [import.meta.path],
    target: 'browser',
    format: 'esm',
    plugins: [
      {
        name: 'definitions-browser-boundary',
        setup(build) {
          // Replace only this test entry, so all package exports and transitive
          // dependencies use the real browser resolver without aliases or shims.
          build.onLoad({ filter: /browser-loading\.test\.ts$/ }, () => ({
            loader: 'ts',
            contents: `
              import * as definitions from '@rezics/definitions';
              import * as bundled from '@rezics/definitions/bundled';
              import * as validation from '@rezics/definitions/validate';
              import * as bulk from '@rezics/definitions/bulk';
              import * as media from '@rezics/definitions/media-import';
              export { definitions, bundled, validation, bulk, media };
            `,
          }));
          build.onResolve({ filter: /^(?:node:|recheck(?:\/|$))/ }, ({ path }) => {
            throw new Error(`Native dependency in browser exports: ${path}`);
          });
          build.onLoad({ filter: /\/(?:pattern-safety|publication-construction)\.ts$/ }, ({ path }) => {
            throw new Error(`Native initialization in browser exports: ${path}`);
          });
        },
      },
    ],
  });
  expect(result.logs).toEqual([]);
  expect(result.success).toBe(true);
  expect(result.outputs).toHaveLength(1);
  const source = await result.outputs[0]!.text();
  const loaded = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)) as {
    definitions: typeof import('../src/browser.ts');
    bundled: typeof import('../src/bundled-browser.ts');
    validation: typeof import('../src/validate.ts');
    bulk: typeof import('../src/bulk.ts');
    media: typeof import('../src/media-import.ts');
  };
  expect(loaded.definitions.DATA_TYPES).toEqual(DATA_TYPES);
  for (const datatype of DATA_TYPES) expect(loaded.definitions.valueSchema(datatype)).toEqual(valueSchema(datatype));
  expect(loaded.bundled.bundledRelease).toEqual(bundledRelease);
  expect(loaded.bundled.bundledDigest).toBe(bundledDigest);
  expect(loaded.definitions.releaseDigest(loaded.bundled.bundledRelease)).toBe(bundledDigest);
  const defaultDirections = createReleasedRelationDirectionResolver(bundledRelease, bundledDigest);
  const browserDirections = loaded.definitions.createReleasedRelationDirectionResolver(
    loaded.bundled.bundledRelease,
    loaded.bundled.bundledDigest,
  );
  const requests: Parameters<typeof defaultDirections.resolve>[] = [
    ['schema:Person', 'wdt:P725', 'inverse'],
    ['wd:Q95074', 'schema:character', 'inverse'],
    ['wd:Q95074', 'wdt:P725', 'inverse', { viaQualifier: 'wdt:P453' }],
    ['wd:Q95074', 'wdt:P453', 'inverse'],
    ['schema:Movie', 'wdt:P725', 'inverse'],
    ['schema:Person', 'rezics:notReleased', 'forward'],
  ];
  for (const request of requests)
    expect(browserDirections.resolve(...request)).toEqual(defaultDirections.resolve(...request));
  expect(
    loaded.definitions
      .createReleasedRelationDirectionResolver(undefined, undefined)
      .resolve('schema:Person', 'wdt:P725', 'inverse'),
  ).toEqual(
    createReleasedRelationDirectionResolver(undefined, undefined).resolve('schema:Person', 'wdt:P725', 'inverse'),
  );
  const input = { type: 'schema:Person', labels: { en: 'Browser helper' } };
  expect(loaded.validation.checkSubjectInput(input, loaded.bundled.bundledRelease).violations).toEqual([]);
  expect(loaded.validation.checkSubjectStructure({ ...input, labels: {} }).violations).toContainEqual({
    pointer: '/labels',
    code: 'required',
  });
  expect(loaded.bulk.BATCH_LIMIT).toBe(100);
  expect(typeof loaded.media.checkMediaImportRequest).toBe('function');
  // Server operations are absent, rather than returning invented verdicts.
  expect(loaded.definitions).not.toHaveProperty('validateRelease');
  expect(loaded.bundled).not.toHaveProperty('bundledSources');
});

test('portable release digests retain native canonical JSON and UTF-8 identities', () => {
  const releases: Release[] = [bundledRelease];
  const unicode = structuredClone(bundledRelease);
  unicode.generator.name = '人物 — café 👩🏽‍💻';
  releases.push(unicode, Object.fromEntries(Object.entries(unicode).reverse()) as Release);
  for (const release of releases) expect(portableDigest(release)).toBe(releaseDigest(release));
  expect(portableDigest(releases[1]!)).toBe(portableDigest(releases[2]!));
  expect(portableDigest(unicode)).not.toBe(bundledDigest);
});
