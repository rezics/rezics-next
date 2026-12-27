import { expect, test } from 'bun:test';
import platform from '../profiles/platform.json' with { type: 'json' };
import {
  isCatalogueDetailViewDocument,
  planReads,
  platformRegistry,
  resolveCatalogueSubjectView,
} from '../src/index.ts';
import type { PresentationProfile } from '../src/index.ts';

const profile = platform as unknown as PresentationProfile;
const release = {
  types: {
    'schema:Book': { bases: ['schema:CreativeWork'], properties: ['schema:image'] },
    'schema:Movie': { bases: ['schema:CreativeWork'], properties: ['rezics:galleryVideo'] },
    'schema:VideoGame': { bases: ['schema:CreativeWork'], properties: ['rezics:galleryImage'] },
    'wd:Q20631656': {
      bases: [],
      properties: ['rezics:gameMinimumSystemRequirements', 'rezics:gameRecommendedSystemRequirements'],
    },
    'schema:SoftwareApplication': { bases: [], properties: ['rezics:currentSoftwareRelease'] },
    'rezics:SoftwareRelease': { bases: [], properties: ['rezics:releaseOfSoftware'] },
  },
};
const game = '7d4360c6-45a1-4811-959a-7b634386a0e5';

test('detail navigation follows admitted catalogue properties and keeps the existing Overview', () => {
  const reading = resolveCatalogueSubjectView(profile, release, 'schema:VideoGame', 'overview')!;
  expect(reading.resolved.scope).toBe('base');
  expect(reading.views.slice(0, 3)).toEqual(['overview', 'gallery', 'requirements']);
  expect(resolveCatalogueSubjectView(profile, undefined, 'schema:VideoGame', 'gallery')).toBeNull();
  expect(resolveCatalogueSubjectView(profile, release, 'schema:Book', 'gallery')).toBeNull();
  expect(resolveCatalogueSubjectView(profile, release, 'schema:Movie', 'requirements')).toBeNull();
  expect(resolveCatalogueSubjectView(profile, release, 'schema:SoftwareApplication', 'releases')).not.toBeNull();
  expect(resolveCatalogueSubjectView(profile, release, 'rezics:SoftwareRelease', 'releases')).toBeNull();
});

test('only a declared target mismatch removes an inherited membership preview', () => {
  const type = 'schema:Movie';
  const property = 'example:memberOf';
  const preview = { type: 'SubjectList', props: { id: 'members', property, title: { en: 'Members' }, limit: 6 } };
  const document = { root: { props: {} }, content: [preview] };
  const shared = { ...profile, bases: [{ base: 'schema:CreativeWork', document }] };
  const custom = { ...shared, types: [{ type, document }] };
  const selected = {
    ...release,
    properties: { [property]: { relation: { group: 'membership' }, targets: ['schema:VideoGame'] } },
  };
  const missing = { ...release, properties: {} };
  expect(resolveCatalogueSubjectView(shared, selected, type, 'overview')!.resolved.document.content).toEqual([]);
  expect(resolveCatalogueSubjectView(custom, selected, type, 'overview')!.resolved.document.content).toEqual([preview]);
  expect(resolveCatalogueSubjectView(shared, missing, type, 'overview')!.resolved.document.content).toEqual([preview]);
});

test('game work requirements plan one bounded edition window and exact releases plan their own facts', () => {
  const work = resolveCatalogueSubjectView(profile, release, 'schema:VideoGame', 'requirements')!.resolved.document;
  const edition = resolveCatalogueSubjectView(profile, release, 'wd:Q20631656', 'requirements')!.resolved.document;
  expect(isCatalogueDetailViewDocument(work, 'requirements')).toBe(true);
  expect(isCatalogueDetailViewDocument(work, 'gallery')).toBe(false);
  expect(Object.values(planReads(platformRegistry, work, { subject: game }).reads)).toEqual([
    { kind: 'subject', id: game },
    { kind: 'links', id: game, property: 'schema:exampleOfWork', type: 'wd:Q20631656', limit: 12 },
  ]);
  expect(Object.values(planReads(platformRegistry, edition, { subject: game }).reads)).toEqual([
    { kind: 'subject', id: game },
  ]);
});
