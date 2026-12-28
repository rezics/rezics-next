import type { SubjectRead, WorkReleaseCard } from '@rezics/client';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { gameExample } from '../../../kernel/fixtures/game-reader';
import type { GameStatement } from '../../../features/catalogue/game-reader/model';
import type { ReleaseCardFields } from '../../../features/catalogue/work-release-cards';
import type { GameRequirementsCopy } from '../../../features/catalogue/game-requirements/section';

export const requirementExampleCopy: GameRequirementsCopy = {
  title: 'System requirements',
  allPlatforms: 'All platforms',
  emptyRelease: 'No system requirements are disclosed for this release.',
  chooseEdition: 'Choose a release to see its system requirements.',
};

const windows = '00000000-0000-4000-8000-00000000d801';
const linux = '00000000-0000-4000-8000-00000000d802';
const processor = '00000000-0000-4000-8000-00000000d803';
const linuxRelease = '00000000-0000-4000-8000-00000000d804';
const minimum = 'rezics:gameMinimumSystemRequirements';
const recommended = 'rezics:gameRecommendedSystemRequirements';
const byte = 'http://www.wikidata.org/entity/Q8799';

function statement(
  n: number,
  id: string,
  data_type: GameStatement['property']['data_type'],
  content: Extract<GameStatement['value'], { type: 'value' }>['content'],
): GameStatement {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    property: { id, data_type },
    rank: 'normal',
    value: { type: 'value', content },
    qualifiers: [],
    references: [],
    rezics: { release: bundledDigest, revision: n },
  };
}

function tier(n: number, property: string, platform: string, amount: string): GameStatement {
  return {
    ...statement(n, property, 'wikibase-item', platform),
    qualifiers: [
      {
        property: { id: 'rezics:gameRequirementMemory', data_type: 'quantity' },
        value: { type: 'value', content: { amount, unit: byte } },
      },
    ],
    references: [
      {
        hash: 'a'.repeat(64),
        parts: [
          {
            property: { id: 'schema:url', data_type: 'url' },
            value: { type: 'value', content: 'https://harbour.example/releases/system-requirements' },
          },
        ],
      },
    ],
  };
}

export function gameRequirementsExample(locale = 'en') {
  const { publicRead, first } = gameExample('work', locale);
  const windowsRow = first.links[0]!;
  if (!windowsRow.summary?.label || !windowsRow.assertion) throw new Error('Game fixture has no exact release');
  const linuxMembership = { ...windowsRow.assertion, id: '00000000-0000-4000-8000-00000000d805' };
  const linuxRow = {
    ...windowsRow,
    subject: linuxRelease,
    statement: linuxMembership.id,
    assertion: linuxMembership,
    summary: {
      ...windowsRow.summary,
      id: linuxRelease,
      label: { language: 'en', value: 'Harbour standalone release' },
    },
  };
  const cards = [
    { row: windowsRow, platform: windows, label: 'Windows' },
    { row: linuxRow, platform: linux, label: 'Linux' },
  ].map(({ row, platform, label }): WorkReleaseCard => {
    const missing = { state: 'missing' as const };
    const fields: ReleaseCardFields = {
      'schema:gamePlatform': {
        state: 'available',
        statements: [statement(7, 'schema:gamePlatform', 'wikibase-item', platform)],
        related: {
          [platform]: {
            id: platform,
            type: 'skos:Concept',
            label: { language: 'en', value: label },
            types: ['skos:Concept'],
            creativeWork: false,
            cover: null,
          },
        },
      },
      'wdt:P437': missing,
      'schema:inLanguage': missing,
      'schema:datePublished': missing,
      'schema:creativeWorkStatus': missing,
      'wdt:P5804': missing,
      'rezics:releaseStatus': missing,
      'schema:contentRating': missing,
      'schema:publisher': missing,
      'schema:producer': missing,
      'wdt:P178': missing,
      'wdt:P162': missing,
      'wdt:P2899': missing,
    };
    return {
      subject: row.subject,
      type: 'wd:Q20631656',
      summary: row.summary!,
      membership: row.assertion!,
      related: {},
      fields,
    };
  });
  const recommendedWindows = tier(3, recommended, windows, '+17179869184');
  recommendedWindows.qualifiers.push({
    property: { id: 'rezics:gameRequirementProcessor', data_type: 'wikibase-item' },
    value: { type: 'value', content: processor },
  });
  const minimumLinux = tier(2, minimum, linux, '+4294967296');
  minimumLinux.qualifiers.push({
    property: { id: 'rezics:gameRequirementStorage', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+20000000000', unit: byte } },
  });
  const exact: SubjectRead = {
    ...publicRead,
    subject: {
      ...publicRead.subject,
      id: windowsRow.subject,
      labels: { en: 'Harbour cross-platform release' },
      type: 'wd:Q20631656',
      statements: {
        [minimum]: [{ ...tier(1, minimum, windows, '+8589934592'), rank: 'preferred' }, minimumLinux],
        [recommended]: [recommendedWindows],
      },
    },
    related: {
      [windows]: { type: 'skos:Concept', labels: { en: 'Windows' } },
      [linux]: { type: 'skos:Concept', labels: { en: 'Linux' } },
      [processor]: { type: 'skos:Concept', labels: { en: 'Synthetic processor model' } },
    },
  };
  const sparse: SubjectRead = {
    ...exact,
    subject: { ...exact.subject, id: linuxRelease, labels: { en: 'Harbour standalone release' }, statements: {} },
    related: {},
  };
  return {
    definitions: bundledRelease,
    digest: bundledDigest,
    work: publicRead,
    exact,
    sparse,
    body: { ...first, links: [windowsRow, linuxRow], workReleaseCards: { state: 'available' as const, cards } },
  };
}
