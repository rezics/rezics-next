import { expect, test } from 'bun:test';
import { bundledRelease as release } from '@rezics/definitions/bundled';
import { workLists } from '../src/features/catalogue/work-lists';
import { workOccurrences } from '../src/features/catalogue/work-connection-model';
import { partStreams } from '../src/features/catalogue/work-parts';
import { quotationSearchTargets } from '../src/features/catalogue/quotation/create';
import { quotationSource } from '../src/features/pages/type-inheritance';
import { isRelatedWorkGroup } from '../src/features/catalogue/related-work-handoff';
import type { ConnectionSection } from '../src/features/pages/subject-connections';

test('a part has an authoring direction, an independent return path and a directly quotable identity', () => {
  for (const [holder, property, target] of [
    ['schema:Movie', 'rezics:scene', 'rezics:Scene'],
    ['rezics:GameRoute', 'rezics:gameChoice', 'rezics:GameEnding'],
    ['wd:Q2620972', 'rezics:arcPart', 'schema:Episode'],
    ['schema:MusicEvent', 'rezics:programme', 'rezics:Performance'],
    ['rezics:Performance', 'rezics:performedWork', 'schema:MusicComposition'],
    ['rezics:Performance', 'rezics:performanceRecording', 'schema:MusicRecording'],
    ['rezics:AIModelRelease', 'rezics:releaseNotes', 'rezics:DocumentWork'],
    ['rezics:DocumentWork', 'rezics:chapter', 'schema:Chapter'],
    ['schema:SoftwareApplication', 'rezics:softwarePart', 'rezics:SoftwareComponent'],
    ['schema:Recipe', 'rezics:recipeStep', 'rezics:RecipeStep'],
    ['rezics:PackageRelease', 'rezics:hasFile', 'schema:MediaObject'],
    ['schema:Episode', 'rezics:usesMusic', 'schema:MusicComposition'],
    ['schema:Book', 'rezics:featuresWork', 'schema:Movie'],
  ] as const) {
    const field = release.properties[property]!;
    expect(workLists(release, holder, 'en').some((s) => s.key === 'out:' + property)).toBe(true);
    expect(workLists(release, target, 'en').some((s) => s.key === 'in:' + property)).toBe(true);
    expect(isRelatedWorkGroup(field.relation!.group, property)).toBe(true);
    expect(quotationSource(release, target)).toBe(true);
    if (field.relation?.order === 'position')
      expect(partStreams(release, holder, 'en').find((s) => s.property === property)).toMatchObject({
        slotKey: 'wdt:P642',
        positionEditable: true,
      });
  }
  expect([...quotationSearchTargets].sort()).toEqual([...release.properties['schema:about']!.targets!].sort());
  expect(quotationSource(release, 'schema:Person')).toBe(false);
});

test('an inverse row must disclose the assertion for the exact work and occurrence', () => {
  const property = 'rezics:usesMusic';
  const original = {
    id: 'a',
    property: { id: property, data_type: 'wikibase-item' },
    value: { type: 'value', content: 'recording' },
    rank: 'normal',
    qualifiers: [],
    references: [],
  };
  const link = {
    property,
    subject: 'episode',
    statement: 'a',
    summary: { id: 'episode', label: { value: 'Episode 1' } },
    assertion: original,
  };
  const section = (links: unknown[]): ConnectionSection => ({
    stream: {
      key: 'in:' + property,
      property,
      direction: 'in',
      group: 'relations',
      label: 'Used in',
      language: 'en',
      forwardLabel: 'Music',
    },
    section: { ok: true, read: { id: 'recording', kind: 'links', property, limit: 12 }, body: { links } },
  });
  expect(
    workOccurrences(
      'recording',
      section([link, { ...link, statement: 'b', assertion: { ...original, id: 'b' } }]),
    )?.map((row) => row.statement.id),
  ).toEqual(['a', 'b']);
  expect(workOccurrences('recording', section([{ ...link, assertion: undefined }]))).toEqual([]);
  expect(workOccurrences('recording', section([{ ...link, property: 'rezics:scene' }]))).toEqual([]);
  for (const malformed of [{ qualifiers: [null] }, { references: [{ parts: [{}] }] }]) {
    expect(workOccurrences('recording', section([{ ...link, assertion: { ...original, ...malformed } }]))).toEqual([]);
  }
  expect(workOccurrences('other', section([link]))).toEqual([]);
  expect(workOccurrences('recording', section([{ ...link, statement: 'another' }]))).toBeUndefined();
  expect(workOccurrences('recording', section([{ ...link, summary: { id: 'unrelated' } }]))).toBeUndefined();
});
