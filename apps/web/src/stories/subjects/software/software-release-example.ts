import type { SubjectLinksResponse, SubjectRead } from '@rezics/client';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { GREGORIAN_CALENDAR } from '../../../subject/time-presentation';
import {
  currentSoftwareRelease,
  projectSoftwareFacts,
  releaseOfSoftware,
  softwareApplicationType,
  softwareLicense,
  softwareReleaseDate,
  softwareReleaseType,
  softwareVersion,
} from '../../../features/catalogue/software-releases/model';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const url = 'https://drift-ledger.example';
const context = '00000000-0000-8000-8000-000000000000';
type Statement = SubjectRead['subject']['statements'][string][number];

function fact(
  n: number,
  property: string,
  data_type: Statement['property']['data_type'],
  content: unknown,
  source: string,
): Statement {
  return {
    id: id(n),
    property: { id: property, data_type },
    value: { type: 'value', content },
    rank: 'normal',
    qualifiers: [],
    references: [
      {
        hash: `drift-ledger-citation-${n}`,
        parts: [
          { property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: `${url}${source}` } },
          {
            property: { id: 'schema:version', data_type: 'string' },
            value: { type: 'value', content: `declaration-${n}` },
          },
        ],
      },
    ],
    rezics: { revision: 1, release: bundledDigest },
  };
}

function subject(
  n: number,
  type: string,
  label: string,
  facts: Statement[],
  related: SubjectRead['related'] = {},
): SubjectRead {
  return {
    account: null,
    summary: null,
    related,
    subject: {
      id: id(n),
      type,
      context,
      release: bundledDigest,
      revision: 1,
      labels: { en: label },
      descriptions: {},
      aliases: {},
      statements: Object.groupBy(facts, (fact) => fact.property.id) as SubjectRead['subject']['statements'],
      resolution: {},
      relationCounts: {},
      sourceRecords: [],
    },
  };
}

export function softwareReleaseExample(locale = 'en') {
  const applicationId = id(610);
  const firstId = id(611);
  const currentId = id(612);
  const appLabel = 'Drift Ledger';
  const oldLabel = 'Drift Ledger Tidepool';
  const currentLabel = 'Drift Ledger Estuary';
  const membership = fact(640, releaseOfSoftware, 'wikibase-item', applicationId, '/releases/tidepool');
  const newMembership = fact(641, releaseOfSoftware, 'wikibase-item', applicationId, '/releases/estuary');
  const applicationRelated = { [applicationId]: { type: softwareApplicationType, labels: { en: appLabel } } };
  const application = subject(
    610,
    softwareApplicationType,
    appLabel,
    [
      fact(620, currentSoftwareRelease, 'wikibase-item', currentId, '/stable'),
      fact(621, softwareLicense, 'string', 'Apache-2.0', '/license'),
    ],
    { [currentId]: { type: softwareReleaseType, labels: { en: currentLabel } } },
  );
  const older = subject(
    611,
    softwareReleaseType,
    oldLabel,
    [
      membership,
      fact(630, softwareVersion, 'string', '2025.11-stable', '/releases/tidepool'),
      fact(631, softwareLicense, 'string', 'MIT', '/releases/tidepool/license'),
      fact(
        632,
        softwareReleaseDate,
        'time',
        {
          time: '+2025-11-02T00:00:00Z',
          precision: 11,
          calendarmodel: GREGORIAN_CALENDAR,
        },
        '/releases/tidepool',
      ),
    ],
    applicationRelated,
  );
  const newer = subject(
    612,
    softwareReleaseType,
    currentLabel,
    [
      newMembership,
      fact(633, softwareVersion, 'string', '2026.02+ledger.4', '/releases/estuary'),
      fact(634, softwareLicense, 'string', 'MPL-2.0', '/releases/estuary/license'),
    ],
    applicationRelated,
  );
  const sparse = subject(613, softwareReleaseType, 'Drift Ledger archived release', []);
  const history: SubjectLinksResponse = {
    links: [
      {
        subject: currentId,
        property: releaseOfSoftware,
        statement: newMembership.id,
        assertion: newMembership,
        type: softwareReleaseType,
        label: currentLabel,
        summary: {
          id: currentId,
          type: softwareReleaseType,
          types: [softwareReleaseType],
          label: { value: currentLabel, language: 'en' },
          creativeWork: false,
          cover: null,
        },
      },
      {
        subject: firstId,
        property: releaseOfSoftware,
        statement: membership.id,
        assertion: membership,
        type: softwareReleaseType,
        label: oldLabel,
        summary: {
          id: firstId,
          type: softwareReleaseType,
          types: [softwareReleaseType],
          label: { value: oldLabel, language: 'en' },
          creativeWork: false,
          cover: null,
        },
      },
    ],
    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
    next: null,
  };
  return {
    application,
    older,
    newer,
    sparse,
    history,
    fields: (read: SubjectRead) => projectSoftwareFacts(read, bundledRelease, locale),
    definitions: bundledRelease,
  };
}
