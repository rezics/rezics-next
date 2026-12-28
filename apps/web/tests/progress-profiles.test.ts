import { expect, test } from 'bun:test';
import { pickText } from '@rezics/composition';
import type { LibraryLabels, LibraryProfile } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { m } from '../src/paraglide/messages.js';
import {
  progressFormChoices,
  progressPairLabel,
  progressDisplay,
  progressSessionProfile,
} from '../src/library/activity/progress/progress-profile.ts';
import { measureInput, measureText } from '../src/library/activity/progress/elapsed-time.ts';
import { progressDecimalIssue } from '../src/library/activity/progress/progress-decimal-input.ts';

const profile: LibraryProfile = {
  id: 'profile-test',
  entryStateSet: { id: 'states', states: [] },
  progress: {
    allowed: [
      {
        mode: 'scalar_amount',
        units: [
          {
            id: 'folio-x',
            labels: { en: 'Folio', fr: 'feuillet', 'zh-Hans': '册' },
            countForms: {
              en: { zero: 'Empty folios', one: 'Folio', other: 'Folios' },
              fr: { other: 'feuillets' },
            },
            minimum: '0.25',
            maximum: '98.5',
            precision: 2,
            totalPolicy: 'required',
            identity: { kind: 'none' },
            structure: { kind: 'none' },
          },
          {
            id: 'ratio-x',
            labels: { en: 'Coverage' },
            minimum: '0',
            maximum: '120',
            precision: 1,
            totalPolicy: 'forbidden',
            dimension: 'percent',
            identity: { kind: 'none' },
            structure: { kind: 'none' },
          },
        ],
      },
      {
        mode: 'cursor_position',
        units: [
          {
            id: 'coordinate-x',
            labels: { en: 'Position' },
            minimum: '0',
            maximum: '999',
            identity: { kind: 'none' },
            structure: { kind: 'none' },
          },
        ],
      },
    ],
  },
  importSources: [],
};
const currentPageWithoutForms: LibraryProfile = {
  id: 'current-page-without-forms',
  progress: {
    allowed: [
      {
        mode: 'scalar_amount',
        units: [
          {
            id: 'page',
            labels: { en: 'Leaf' },
            identity: { kind: 'none' },
            structure: { kind: 'none' },
          },
        ],
      },
    ],
  },
  importSources: [],
};
const release = {
  types: {
    Novel: { library: { profileId: 'profile-test' } },
    CurrentPage: { library: { profileId: 'current-page-without-forms' } },
    Empty: { library: { profileId: 'empty' } },
    Missing: {},
  },
  libraryProfiles: {
    'profile-test': profile,
    'current-page-without-forms': currentPageWithoutForms,
    empty: { id: 'empty', importSources: [] },
  },
} as never;

test('the form presents declared pairs in order with their labels, bounds, precision and total policy', () => {
  expect(progressFormChoices(release, 'Novel', 'en')).toEqual([
    {
      mode: 'scalar_amount',
      units: [
        { id: 'folio-x', label: 'Folio', min: '0.25', max: '98.5', step: '0.01', total: 'required' },
        {
          id: 'ratio-x',
          label: 'Coverage',
          dimension: 'percent',
          min: '0',
          max: '120',
          step: '0.1',
          total: 'forbidden',
        },
      ],
    },
    {
      mode: 'cursor_position',
      units: [{ id: 'coordinate-x', label: 'Position', min: '0', max: '999', step: 'any', total: 'optional' }],
    },
  ]);
});

test('long audiobook times round trip without treating a page or percent as elapsed seconds', () => {
  for (const type of ['schema:Book', 'bf:Instance']) {
    const units = progressFormChoices(bundledRelease, type, 'en')![0]!.units;
    const time = units.find((unit) => unit.id === 'second')!;
    expect(measureText('93602', time.dimension)).toBe('26:00:02');
    expect(measureInput('26:00:02', time.dimension)).toBe('93602');
    expect(progressDecimalIssue(measureInput('0:60:00', time.dimension), time)).toBe('syntax');
    expect(progressDecimalIssue(measureInput('0.5', time.dimension), time)).toBe('precision');
    for (const unit of units.filter((item) => item.id === 'page' || item.id === 'percent'))
      expect(progressDecimalIssue(measureInput('1:00:00', unit.dimension), unit)).toBe('syntax');
  }
});

test('missing profiles and profiles without progress have no choices', () => {
  expect(progressFormChoices(release, 'Missing', 'en')).toBeUndefined();
  expect(progressFormChoices(release, 'Empty', 'en')).toBeUndefined();
});

test('session labels resolve the exact mode and unit only from the selected profile', () => {
  expect(progressPairLabel(release, 'Novel', 'scalar_amount', 'folio-x', 'en')).toBe('Folio');
  expect(progressPairLabel(release, 'Novel', 'scalar_amount', 'page', 'en')).toBeUndefined();
  expect(progressPairLabel(release, 'Novel', 'cursor_position', 'page', 'en')).toBeUndefined();
  expect(progressSessionProfile(release, 'Novel', 'scalar_amount', 'page', 'en')).not.toHaveProperty('inputRules');
});

test('an arbitrary unit uses the grammatical count, and missing same-language forms keep its released label', () => {
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '1', total: null }, 'en').text,
  ).toBe('1 Folio');
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '2', total: null }, 'en').text,
  ).toBe('2 Folios');
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '0', total: null }, 'en').text,
  ).toBe('0 Folios');
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '0.5', total: null }, 'fr')
      .text,
  ).toBe('0,5 feuillet');

  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '1', total: '12' }, 'en').text,
  ).toBe('1 / 12 Folios');
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '1', total: '1' }, 'en').text,
  ).toBe('1 / 1 Folio');
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '2', total: null }, 'zh-Hans')
      .text,
  ).toBe('2册');

  expect(progressSessionProfile(release, 'Novel', 'scalar_amount', 'folio-x', 'en')).toMatchObject({
    unitLabel: 'Folio',
    unitLabelLanguage: 'en',
    unitCountForms: profile.progress!.allowed[0]!.units[0]!.countForms!.en,
  });
  expect(progressSessionProfile(release, 'Novel', 'scalar_amount', 'folio-x', 'zh-Hans')).not.toHaveProperty(
    'unitCountForms',
  );
  expect(
    progressDisplay(release, 'CurrentPage', { mode: 'scalar_amount', unit: 'page', amount: '2', total: null }, 'en')
      .text,
  ).toBe('2 Leaf');
  expect(progressSessionProfile(release, 'CurrentPage', 'scalar_amount', 'page', 'en')).not.toHaveProperty(
    'unitCountForms',
  );
});

test('bundled count forms are used with their selected labels in all launch locales', () => {
  const locales = ['en', 'de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] as const;
  const type = 'schema:Book';
  const profileId = bundledRelease.types[type]?.library?.profileId;
  const profile = profileId ? bundledRelease.libraryProfiles?.[profileId] : undefined;
  expect(profile, 'the bundled Book type selects its released progress profile').toBeDefined();

  for (const locale of locales) {
    const choice = profile!.progress?.allowed.find((item) => item.mode === 'scalar_amount');
    const unit = choice?.units.find((item) => {
      const label = pickText(item.labels, locale);
      return label.lang !== null && item.countForms?.[label.lang as keyof LibraryLabels] !== undefined;
    });
    expect(unit, `${locale} has a bundled native unit count map`).toBeDefined();
    const selected = pickText(unit!.labels, locale);
    expect(selected.lang, `${locale} has a released unit label`).not.toBeNull();
    const forms = unit!.countForms![selected.lang as keyof LibraryLabels]!;
    const category = new Intl.PluralRules(selected.lang!).select(2);
    const form = forms[category] ?? selected.text;
    const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(2);
    const expected = m.home_continue_amount({ amount, unit: form }, { locale });
    const view = progressDisplay(
      bundledRelease,
      type,
      { mode: 'scalar_amount', unit: unit!.id, amount: '2', total: null },
      locale,
    );
    expect(view.text, `${locale} uses the released ${unit!.id} form`).toBe(expected);
  }
});

test('percent metadata formats the stored amount and clamps only the bar', () => {
  const view = progressDisplay(
    release,
    'Novel',
    { mode: 'scalar_amount', unit: 'ratio-x', amount: '123.4', total: '200' },
    'en',
  );
  expect(view.text).toBe('123.4%');
  expect(view.percent).toBe(100);
  expect(
    progressDisplay(release, 'Novel', { mode: 'scalar_amount', unit: 'folio-x', amount: '2', total: '10' }, 'en'),
  ).toEqual({ text: '2 / 10 Folios', percent: 20 });
});

test('unknown mode and unit pairs have no unit label', () => {
  expect(progressPairLabel(release, 'Novel', 'completed_units', 'mystery', 'en')).toBeUndefined();
});

test('a percent pair keeps an over-100 cursor position while clamping its bar', () => {
  const cursorRelease = {
    types: { Novel: { library: { profileId: 'cursor-percent' } } },
    libraryProfiles: {
      'cursor-percent': {
        ...profile,
        id: 'cursor-percent',
        progress: {
          allowed: [
            {
              mode: 'cursor_position',
              units: [
                {
                  id: 'ratio-x',
                  labels: { en: 'Coverage' },
                  dimension: 'percent',
                  identity: { kind: 'none' },
                  structure: { kind: 'none' },
                },
              ],
            },
          ],
        },
      },
    },
  } as never;
  expect(
    progressDisplay(
      cursorRelease,
      'Novel',
      { mode: 'cursor_position', unit: 'ratio-x', amount: '123.4', total: null },
      'en',
    ),
  ).toEqual({ text: '123.4%', percent: 100 });
});
