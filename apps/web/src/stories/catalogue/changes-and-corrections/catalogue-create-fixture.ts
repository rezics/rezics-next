import type { Release } from '@rezics/definitions';
import { pickText } from '@rezics/composition';
import type { CreateTransport, CreateType } from '../../../features/catalogue/create-subject';
import {
  allowedCreateAuthority,
  identityBinding,
  type CreateAuthority,
  type readIdentityIntake,
} from '../../../features/catalogue/identity-intake';
import { catalogueCreateFixture, type CreateScenario } from '../../../kernel/fake/catalogue-create';
import definitions from '../../../kernel/recorded/definitions-release.json';

const release = definitions.release as Release;

/** A result summary cannot admit a draft. Supply the recorded descriptor and only its fields and qualifiers. */
export function recordedCreateType(summary: CreateType, locale: string): CreateType | undefined {
  const definition = release.types[summary.id];
  if (!definition) return;
  const ids = new Set(definition.properties);
  for (const field of definition.properties) {
    for (const qualifier of release.properties[field]?.qualifiers ?? []) ids.add(qualifier);
  }
  const label = pickText(definition.labels ?? {}, locale);
  const description = pickText(definition.descriptions ?? {}, locale);
  return {
    ...summary,
    labelLanguage: label.lang ?? locale,
    descriptionLanguage: description.lang ?? locale,
    definition,
    releaseDigest: definitions.digest,
    propertyDefinitions: Object.fromEntries([...ids].map((id) => [id, release.properties[id]!])),
  };
}

export function catalogueIntakeFixture(
  scenario: CreateScenario,
  locale: string,
  refreshUnavailable = false,
  guard?: 'gate' | 'outage' | 'long' | 'matches' | 'series',
) {
  const fixture = catalogueCreateFixture(scenario, locale);
  const directory = fixture.transport.typeDirectory!;
  const series = [
    { id: 'schema:BookSeries', label: 'Series', description: 'Books published under a shared title.' },
    { id: 'schema:TVSeries', label: 'Series', description: 'Episodes of a television programme.' },
  ];
  const viewerState = scenario === 'signed-out' ? 'signed-out' : 'signed-in';
  const authority: CreateAuthority =
    viewerState === 'signed-out'
      ? { state: 'guest' }
      : guard === 'gate'
        ? { state: 'refused', reason: 'gate' }
        : allowedCreateAuthority;
  let failRefresh = refreshUnavailable;
  let refreshPending = false;
  const transport: CreateTransport = {
    ...fixture.transport,
    eligibility: async () => authority,
    typeDirectory: {
      page: async (input) => {
        if (guard === 'series') {
          const types = series.filter((type) =>
            input.typeId ? type.id === input.typeId : type.label.startsWith(input.query ?? ''),
          );
          return { ok: true, types, next: null };
        }
        const page = await directory.page(input);
        if (!page.ok || guard !== 'long') return page;
        return {
          ...page,
          types: page.types.map((type) => ({
            ...type,
            label:
              'Bibliografische Werke der internationalen Forschungsbibliothek für Erzählkunst und Mediengeschichte',
            labelLanguage: 'de',
            description: '国立図書館の所蔵作品を分類するための名称。作品とその翻訳版や各版は別の項目として扱います。',
            descriptionLanguage: 'ja',
          })),
        };
      },
      descriptor: async (id) => {
        if (refreshPending && failRefresh) {
          failRefresh = false;
          return { ok: false, reason: 'unavailable' };
        }
        if (refreshPending && scenario === 'invalid') {
          fixture.setScenario('ready');
          refreshPending = false;
        }
        const summary = await directory.descriptor(id);
        if (!summary.ok) return summary;
        const selected = guard === 'series' ? series.find((entry) => entry.id === id) : undefined;
        const type = recordedCreateType(selected ?? summary.type, locale);
        return type ? { ok: true, type } : { ok: false, reason: 'missing' };
      },
    },
    submit: async (command) => {
      const result = await fixture.transport.submit(command);
      if (!result.ok && result.refreshDefinitions) refreshPending = true;
      return result;
    },
  };
  const read: typeof readIdentityIntake = async (input, generation) => {
    const matches = guard === 'matches';
    const outage = guard === 'outage';
    return {
      binding: identityBinding(input, generation),
      status: outage ? 'unavailable' : matches ? 'partial' : 'empty',
      viewer: { state: viewerState },
      actions: {
        openExisting: matches,
        continueWithResults: !outage,
        continueUnverified: outage,
        retry: outage,
        createAuthority: authority,
      },
      results: matches
        ? [
            {
              id: '76ee75d2-5cd6-4203-9a46-4187230ca72a',
              type: input.typeId,
              typeLabel: pickText(release.types[input.typeId]?.labels ?? {}, locale).text,
              labels: [
                { language: 'en', value: 'Red bean paste' },
                { language: 'ja', value: 'あんこ' },
              ],
              summary: {
                label: { language: 'en', value: 'Sweetened adzuki bean filling' },
                creativeWork: false,
                types: [input.typeId],
              },
            },
            {
              id: '76ee75d2-5cd6-4203-9a46-4187230ca72d',
              type: input.typeId,
              typeLabel: pickText(release.types[input.typeId]?.labels ?? {}, locale).text,
              labels: [
                { language: 'en', value: 'Red bean paste' },
                { language: 'ja', value: 'こしあん' },
              ],
              summary: null,
            },
            {
              id: '76ee75d2-5cd6-4203-9a46-4187230ca72e',
              type: input.typeId,
              typeLabel: pickText(release.types[input.typeId]?.labels ?? {}, locale).text,
              labels: [{ language: 'en', value: 'Red bean paste' }],
              summary: {
                description: { language: 'en', value: 'A coarse paste made with whole beans.' },
                creativeWork: false,
                types: [input.typeId],
              },
            },
            {
              id: '76ee75d2-5cd6-4203-9a46-4187230ca72b',
              type: input.typeId,
              typeLabel: pickText(release.types[input.typeId]?.labels ?? {}, locale).text,
              labels: [{ language: 'en', value: 'Red bean paste' }],
              summary: null,
            },
            {
              id: '76ee75d2-5cd6-4203-9a46-4187230ca72c',
              type: input.typeId,
              typeLabel: pickText(release.types[input.typeId]?.labels ?? {}, locale).text,
              labels: [{ language: 'en', value: 'Red bean paste' }],
              summary: null,
            },
          ]
        : [],
    };
  };
  return {
    transport,
    identityIntake: { viewerState, viewerKey: 'catalogue-story', read },
    calls: fixture.calls,
  } as const;
}
