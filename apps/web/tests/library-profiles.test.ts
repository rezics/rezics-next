import { bundledRelease } from '@rezics/definitions/bundled';
import { bundledCompletedUnit, bundledLibraryStateLabels } from '@rezics/definitions/bundled-display';
import { expect, mock, test } from 'bun:test';
import type { LibraryProfile } from '@rezics/definitions';
import type { Release } from '../src/subject/definitions.ts';
import {
  collectionStatusChoices,
  libraryAnyStateLabel,
  libraryChoices,
  libraryCopyKindLabel,
  libraryCopyStatusLabel,
  libraryStateLabel,
  localizedLibraryLabel,
  libraryStateRole,
  libraryUnitLabel,
  libraryUnitPresentation,
  localizedUnitPresentation,
} from '../src/library/profiles.ts';
import { libraryProfile } from '../src/library/released-profile.ts';

const currentProfile: LibraryProfile = {
  id: 'reading-v2',
  entryStateSet: {
    id: 'reading-states',
    states: [
      { id: 'queued-now', labels: { en: 'Queued now', fr: 'À lire' }, role: 'planned' },
      { id: 'completed', labels: { en: 'Finished in this profile', fr: 'Terminé ici' } },
    ],
  },
  progress: {
    allowed: [
      {
        mode: 'completed_units',
        units: [
          {
            id: 'folio',
            labels: { en: 'Folio', fr: 'Feuillet' },
            minimum: '0.00',
            maximum: '12.5000',
            precision: 2,
            totalPolicy: 'forbidden',
            identity: { kind: 'session_local' },
            structure: { kind: 'none' },
          },
          {
            id: 'leaf',
            labels: { en: 'Leaf', fr: 'Feuille' },
            minimum: '1',
            maximum: '999.125',
            precision: 3,
            totalPolicy: 'forbidden',
            identity: { kind: 'session_local' },
            structure: { kind: 'none' },
          },
          {
            id: 'unbounded-fragment',
            labels: { en: 'Unbounded fragment' },
            identity: { kind: 'session_local' },
            structure: { kind: 'none' },
          },
        ],
      },
      {
        mode: 'scalar_amount',
        units: [
          {
            id: 'leaf',
            labels: { en: 'Leaf amount', fr: 'Feuilles lues' },
            minimum: '0',
            maximum: '1.20',
            precision: 1,
            totalPolicy: 'required',
            identity: { kind: 'none' },
            structure: { kind: 'none' },
          },
        ],
      },
    ],
  },
  copies: {
    kinds: [
      {
        id: 'ebook-copy',
        labels: { en: 'E-book', fr: 'Livre numérique' },
        statuses: [
          { id: 'available-here', labels: { en: 'Available here', fr: 'Disponible ici' } },
          { id: 'ordered', labels: { en: 'Ordered in this profile', fr: 'Commandé ici' } },
        ],
      },
      {
        id: 'audio-copy',
        labels: { en: 'Audio copy' },
        statuses: [{ id: 'owned', labels: { en: 'Owned audio' } }],
      },
    ],
  },
  importSources: [{ id: 'catalog-one', mappingVersion: 'v1', recordKinds: ['volume'] }],
};

const editionProfile: LibraryProfile = {
  id: 'edition-v1',
  entryStateSet: {
    id: 'edition-states',
    states: [{ id: 'catalogued', labels: { en: 'Catalogued' }, role: 'completed' }],
  },
  progress: {
    allowed: [
      {
        mode: 'cursor_position',
        units: [
          {
            id: 'reel',
            labels: { en: 'Reel' },
            minimum: '0',
            maximum: '24',
            identity: { kind: 'none' },
            structure: { kind: 'none' },
          },
        ],
      },
    ],
  },
  copies: {
    kinds: [
      {
        id: 'paper-volume',
        labels: { en: 'Paper volume' },
        statuses: [{ id: 'on-shelf', labels: { en: 'On shelf' } }],
      },
    ],
  },
};

const release = {
  types: {
    'schema:Novel': { bases: ['schema:Thing'], library: { profileId: 'reading-v2' } },
    'schema:Edition': { bases: [], library: { profileId: 'edition-v1' } },
    'schema:Unconfigured': { bases: ['schema:Novel'] },
    'schema:MissingProfile': { library: { profileId: 'not-in-registry' } },
  },
  properties: {},
  libraryProfiles: {
    'reading-v2': currentProfile,
    'edition-v1': editionProfile,
  },
} as unknown as Release;

test("a subject's library profile is the active release's libraryProfiles entry named by its type's library reference, and a type without a reference, or a reference to a missing profile, has none", () => {
  expect(libraryProfile(release, 'schema:Novel')).toBe(currentProfile);
  expect(libraryProfile(release, 'schema:Edition')).toBe(editionProfile);
  expect(libraryProfile(release, 'schema:Unconfigured')).toBeUndefined();
  expect(libraryProfile(release, 'schema:MissingProfile')).toBeUndefined();
  expect(libraryProfile(release, 'schema:Unknown')).toBeUndefined();
});

test('stored IDs use the exact type, mode and kind and report the selected language', () => {
  expect(libraryStateLabel(release, 'schema:Novel', 'queued-now', 'fr-CA')).toEqual({ text: 'À lire', lang: 'fr' });
  expect(libraryStateLabel(release, 'schema:Novel', 'completed', 'fr')).toEqual({
    text: 'Terminé ici',
    lang: 'fr',
  });
  expect(libraryStateLabel(release, 'schema:Novel', 'planned', 'ja-JP')).toBeUndefined();
  expect(libraryStateLabel(release, 'schema:Novel', 'not-a-state', 'en')).toBeUndefined();
  expect(libraryStateRole(release, 'schema:Novel', 'queued-now')).toBe('planned');
  expect(libraryStateRole(release, 'schema:Novel', 'completed')).toBeUndefined();
  expect(libraryStateRole(release, 'schema:Novel', 'in_progress')).toBeUndefined();
  expect(libraryStateRole(release, 'schema:Novel', 'not-a-state')).toBeUndefined();

  expect(libraryCopyKindLabel(release, 'schema:Novel', 'ebook-copy', 'fr')).toEqual({
    text: 'Livre numérique',
    lang: 'fr',
  });
  expect(libraryCopyKindLabel(release, 'schema:Novel', 'unknown-kind', 'en')).toBeUndefined();
  expect(libraryCopyStatusLabel(release, 'schema:Novel', 'ebook-copy', 'available-here', 'fr')).toEqual({
    text: 'Disponible ici',
    lang: 'fr',
  });
  expect(libraryCopyStatusLabel(release, 'schema:Novel', 'ebook-copy', 'ordered', 'fr')).toEqual({
    text: 'Commandé ici',
    lang: 'fr',
  });
  expect(libraryCopyStatusLabel(release, 'schema:Novel', 'ebook-copy', 'owned', 'en')).toBeUndefined();

  expect(libraryUnitLabel(release, 'schema:Novel', 'scalar_amount', 'leaf', 'fr')).toEqual({
    text: 'Feuilles lues',
    lang: 'fr',
  });
  expect(libraryUnitLabel(release, 'schema:Novel', 'completed_units', 'leaf', 'fr')).toEqual({
    text: 'Feuille',
    lang: 'fr',
  });
  expect(libraryUnitLabel(release, 'schema:Novel', 'cursor_position', 'page', 'ja-JP')).toBeUndefined();
  expect(libraryUnitLabel(release, 'schema:Novel', 'completed_units', 'not-a-unit', 'en')).toBeUndefined();
  expect(libraryUnitLabel(release, 'schema:Unconfigured', 'scalar_amount', 'page', 'ja-JP')).toBeUndefined();
  expect(libraryStateLabel(release, 'schema:Edition', 'catalogued', 'en')).toEqual({
    text: 'Catalogued',
    lang: 'en',
  });
  expect(libraryUnitLabel(release, 'schema:Edition', 'cursor_position', 'reel', 'en')).toEqual({
    text: 'Reel',
    lang: 'en',
  });
  expect(libraryCopyKindLabel(release, 'schema:Edition', 'paper-volume', 'en')).toEqual({
    text: 'Paper volume',
    lang: 'en',
  });
  expect(libraryCopyStatusLabel(release, 'schema:Edition', 'paper-volume', 'on-shelf', 'en')).toEqual({
    text: 'On shelf',
    lang: 'en',
  });
});

test("a profile's choices preserve its declaration order and exact progress metadata", () => {
  const choices = libraryChoices(release, 'schema:Novel');
  expect(choices).toEqual({
    states: [{ id: 'queued-now', role: 'planned' }, { id: 'completed' }],
    copyKinds: [
      { id: 'ebook-copy', statuses: ['available-here', 'ordered'] },
      { id: 'audio-copy', statuses: ['owned'] },
    ],
    progress: [
      {
        mode: 'completed_units',
        units: [
          { id: 'folio', minimum: '0.00', maximum: '12.5000', precision: 2, totalPolicy: 'forbidden' },
          { id: 'leaf', minimum: '1', maximum: '999.125', precision: 3, totalPolicy: 'forbidden' },
          { id: 'unbounded-fragment' },
        ],
      },
      {
        mode: 'scalar_amount',
        units: [{ id: 'leaf', minimum: '0', maximum: '1.20', precision: 1, totalPolicy: 'required' }],
      },
    ],
  });
  expect(libraryChoices(release, 'schema:Unconfigured')).toBeUndefined();
});

test('resolving profiles for one hundred subjects of five types reads the active release once and the release once', async () => {
  const digest = 'library-profiles-growth-release';
  const reads = { active: 0, release: 0 };
  const responseRelease = release;
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/v1/definitions/active') {
        reads.active++;
        return Response.json({ digest });
      }
      if (url.pathname === `/v1/definitions/releases/${digest}`) {
        reads.release++;
        return Response.json({ digest, release: responseRelease });
      }
      return new Response(null, { status: 404 });
    },
  });

  mock.module('../src/kernel/client.ts', () => ({ requestLocale: () => 'en' }));
  mock.module('cloudflare:workers', () => ({ env: { KERNEL_ORIGIN: server.url.origin } }));
  try {
    const { readRelease } = await import('../src/subject/definitions.ts');
    const activeRelease = await readRelease();
    const types = ['schema:Novel', 'schema:Edition', 'schema:Unconfigured', 'schema:MissingProfile', 'schema:Other'];
    const subjects = Array.from({ length: 100 }, (_, index) => ({ type: types[index % types.length]! }));
    expect(subjects.map(({ type }) => libraryProfile(activeRelease, type)?.id)).toEqual(
      Array.from({ length: 100 }, (_, index) =>
        index % types.length === 0 ? 'reading-v2' : index % types.length === 1 ? 'edition-v1' : undefined,
      ),
    );
    expect(reads).toEqual({ active: 1, release: 1 });
  } finally {
    server.stop(true);
  }
});

test('Home completed counts retain the label language, plural forms and dimension of the released pair', () => {
  const ids = new Set(
    Object.values(bundledRelease.libraryProfiles ?? {}).flatMap((profile) =>
      (profile.progress?.allowed ?? []).flatMap((mode) => mode.units.map((unit) => unit.id)),
    ),
  );
  for (const type of [...Object.keys(bundledRelease.types), 'constructor', 'unknown']) {
    for (const id of [...ids, '__proto__', 'unknown']) {
      for (const locale of ['en', 'fr', 'de', 'es', 'ja', 'ko', 'zh-Hant', 'zh-Hans', 'ja-JP', 'it']) {
        expect(localizedUnitPresentation(bundledCompletedUnit(type, id), locale)).toEqual(
          libraryUnitPresentation(bundledRelease, type, 'completed_units', id, locale),
        );
      }
    }
  }
});

test('a mixed Library filter stays neutral while a profile link names the activity', () => {
  expect(libraryAnyStateLabel(bundledRelease, 'planned', 'en')?.text).toBe('Planned');
  expect(libraryAnyStateLabel(bundledRelease, 'planned', 'en', 'game.playing')?.text).toBe('Want to play');
  expect(collectionStatusChoices(bundledRelease, 'en').find(({ id }) => id === 'in_progress')?.label.text).toBe(
    'In progress',
  );
});

test('Home state labels preserve the full catalogue across types, language fallbacks and unknown states', () => {
  const ids = new Set(
    Object.values(bundledRelease.libraryProfiles ?? {}).flatMap((profile) =>
      (profile.entryStateSet?.states ?? []).map((state) => state.id),
    ),
  );
  for (const type of [...Object.keys(bundledRelease.types), 'toString', 'unknown']) {
    for (const state of [...ids, '__proto__', 'unknown']) {
      const labels = bundledLibraryStateLabels(type, state);
      for (const locale of ['en', 'fr', 'de', 'es', 'ja', 'ko', 'zh-Hant', 'zh-Hans', 'ja-JP', 'it']) {
        expect(localizedLibraryLabel(labels, locale)).toEqual(libraryStateLabel(bundledRelease, type, state, locale));
      }
    }
  }
});
