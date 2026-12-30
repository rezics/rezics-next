import type { SubjectLinksResponse, SubjectRead } from '@rezics/client';
import {
  PAGE_GLOBAL_CONTEXT,
  pickText,
  profileDigest,
  resolveCatalogueSubjectView,
  type PageContinuation,
  type PresentationProfile,
  type View,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import { bundledDigest as digest, bundledRelease as definitions } from '@rezics/definitions/bundled';
import {
  currentSoftwareRelease,
  releaseOfSoftware,
  softwareApplicationType,
  softwareLicense,
  softwareReleaseType,
  softwareVersion,
} from '../../features/catalogue/software-releases/model';
import type { SubjectPageData } from '../../features/pages/page-model';
import { patchedTerms, type TermsPatch } from '../../features/catalogue/subject-terms';
import { GREGORIAN_CALENDAR } from '../../subject/time-presentation';
import type { DocumentImagePresentation } from '../../threads/document-media';
import type { FakeRoute } from '../fake-modules';
import { notebooks } from './software-alternatives';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import preferences from '../recorded/settings-preferences.json';
import { storyAccountId } from './identities';
import { communityFeedRecording, communityThreadPage } from './subject-community';

const profile = profileJson as PresentationProfile;
const showcasePlan = createShowcaseSubjectPlan(definitions, digest);
const id = (number: number) => `0193e100-0000-7000-8000-${String(number).padStart(12, '0')}`;
const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' as const } };

export const fieldnotes = { id: id(1), label: 'Fieldnotes' };
export const paperClock = { id: id(2), label: 'Paper Clock' };
export const fieldnotesCurrent = { id: id(3), label: 'Fieldnotes Winter Notes', version: '2.4.0', date: '2026-11-19' };
const olderRelease = { id: id(4), label: 'Fieldnotes Ridge Walk', version: '2.3.1', date: '2026-08-07' };
export const fieldnotesNotes = { id: id(77), label: 'What changed in Fieldnotes 2.4', type: 'rezics:DocumentWork' };
export const fieldnotesFile = { id: id(78), label: 'Fieldnotes-2.4.0-desktop.zip', type: 'schema:MediaObject' };
export const fieldnotesPlatform = { id: id(79), label: 'Tidemark Catalogue', type: 'rezics:Platform' };
const mac = { ...fieldnotesFile, id: id(301) };
const archive = { ...fieldnotesFile, id: id(302), label: 'Fieldnotes-source.tar.gz' };
const assets = { ...fieldnotesFile, id: id(303), label: 'Winter map icons.zip' };
const winterFiles = [fieldnotesFile, mac, archive, assets];
const fileCursor = 'files+/winter=2';
const fileDescriptions: Record<string, Record<string, string>> = {
  [fieldnotesFile.id]: { und: 'Linux x64 · glibc 2.34+' },
  [mac.id]: { en: 'Apple silicon (arm64) · macOS 13 or later' },
  [archive.id]: { de: 'Quellcode der Version 2.4.0' },
};
const canada = { id: id(304), type: 'schema:AdministrativeArea', label: 'Canada' };
const france = { ...canada, id: id(305), label: 'France' };
const releaseTargets = [fieldnotesNotes, ...winterFiles, fieldnotesPlatform, canada, france];
const byte = 'http://www.wikidata.org/entity/Q8799';
export const fieldnotesCursor = 'fieldnotes+/winter=2';
export const fieldnotesPreview = {
  id: id(80),
  label: fieldnotesCurrent.label,
  version: '2.5.0-preview.1',
  date: '2026-11-20',
};
const winterNotes = new Map([
  [fieldnotesCurrent, 'Desktop release for offline field journals.'],
  [fieldnotesPreview, 'Preview of the map editor for notebook authors.'],
]);
export const fieldnotesPatch = { ...fieldnotesCurrent, id: id(401), version: '2.4.1', date: '2026-11-20' };
const patchLinux = { ...fieldnotesFile, id: id(402), label: 'setup.zip' };
const patchMac = { ...patchLinux, id: id(403) };
const previewMac = { ...patchLinux, id: id(404) };
export const previewLinux = { ...patchLinux, id: id(405) };
const patchSource = { ...archive, id: id(406), label: 'source.tar.gz' };
const previewSource = { ...patchSource, id: id(407) };
const archives = Array.from({ length: 12 }, (_, number) => ({
  ...patchSource,
  id: id(420 + number),
  label: 'Maps · ' + (number + 1) + '.zip',
}));
const buildsByRelease = new Map([
  [fieldnotesPatch, [patchLinux, patchMac, patchSource]],
  [fieldnotesPreview, [previewMac, previewLinux, previewSource]],
]);
const pairFiles = [...buildsByRelease.values()].flat().concat(archives);
const pairDescriptions: Record<string, Record<string, string>> = {
  [patchLinux.id]: { und: 'Linux x64 · glibc 2.34+' },
  [patchMac.id]: { en: 'Apple silicon · macOS 13+' },
  [previewLinux.id]: { und: 'Linux x64 · glibc 2.36+' },
  [previewMac.id]: { en: 'Apple silicon · macOS 14+' },
  [patchSource.id]: { en: 'Source for 2.4.1' },
};
const notebookFiles = [
  { ...patchLinux, id: id(740), label: 'Birch-3.8.0.zip' },
  { ...patchMac, id: id(741), label: 'Birch-3.8.0.zip' },
  { ...patchLinux, id: id(742), label: 'Sky-1.8.zip' },
];
Object.assign(pairDescriptions, {
  [notebookFiles[0]!.id]: { en: 'Linux x64 · glibc 2.34+' },
  [notebookFiles[1]!.id]: { en: 'Linux arm64 · glibc 2.36+' },
  [notebookFiles[2]!.id]: { en: 'Windows x64' },
});
const notebookBuilds = new Map([
  [notebooks[8]!.id, [...archives, ...notebookFiles.slice(0, 2)]],
  [notebooks[1]!.id, notebookFiles.slice(2)],
]);
const builds = Array.from({ length: 12 }, (_, index) => ({
  id: id(81 + index),
  label: 'Fieldnotes · ' + ['Horizon', 'Solstice', 'Snowfall', 'Footpath'][Math.floor(index / 3)],
  version: '2.5.0-preview.' + (13 - index),
  date: '2026-12-' + String(16 - index).padStart(2, '0'),
}));
export const fieldnotesWebsite = 'https://fieldnotes.example/notebooks';
export const fieldnotesIdentity = 'https://directory.example/software/fieldnotes';
export const fieldnotesExternalLinks = [
  fieldnotesWebsite,
  fieldnotesIdentity,
  'https://archive.example/apps/fieldnotes',
  'https://catalogue.example/desktop/fieldnotes',
  'https://projects.example/notebooks/fieldnotes',
];
export const fieldnotesIcon = id(10);
export const fieldnotesIllustration = id(11);
export const fieldnotesExcerpt = 'A desktop notebook for collecting observations from the field.';
export const fieldnotesLastParagraph =
  'Export a notebook as plain text when you want to share the record or keep a copy with your other working files.';

const credit = {
  rightsHolder: 'REZICS software story fixture',
  license: 'CC0-1.0',
  via: { name: 'Fieldnotes illustration', url: 'https://fieldnotes.example/credits' },
  obligations: [],
};
export const fieldnotesScreenshots: ReadonlyArray<DocumentImagePresentation & { caption: string }> = [
  ['Weekend field log', fieldnotesIllustration, '01922a6693f9f0592cfac0c76dc4761fbc49c47cd239a600fe4b737a160358d2'],
  ['Observation map', id(12), 'a15f98f7bb300ddc0deab4c4bf7e843a959f3c11803449706bac04fdac026fd8'],
  ['Notebook archive', id(13), '704674deefcac71593f2f3bd7685efeb5b21cf4f37b670c9471e1f5eb153c3c2'],
].map(([caption, media, hash]) => ({
  caption: caption!,
  id: media!,
  containerId: fieldnotes.id,
  digest: hash!,
  width: 960,
  height: 640,
  variants: [{ format: 'webp', width: 960, height: 640 }],
  placeholder: null,
  focalPoint: null,
  credit: { ...credit, via: { ...credit.via, name: caption! } },
}));

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Snak = Statement['qualifiers'][number];
export const fieldnotesDeveloper = { id: id(60), label: 'Tidemark Workshop', type: 'schema:Organization' };
const maintainers = [
  { id: id(61), label: 'Rin Park', type: 'schema:Person' },
  { id: id(62), label: 'Alex Liu', type: 'schema:Person' },
] as const;
const writer = { id: id(63), label: 'Mia Xu', type: 'schema:Person' };
const documentation = { id: id(64), label: 'Documentation', type: 'skos:Concept' };
const translator = { id: id(65), label: 'Lin Wu', type: 'schema:Person' };
const walkthrough = { id: id(66), label: 'Fieldnotes · A walk through the archive', type: 'rezics:VideoWork' };
const creditTargets = [walkthrough, fieldnotesDeveloper, ...maintainers, writer, documentation, translator];
type Item = typeof fieldnotes | typeof fieldnotesCurrent | (typeof creditTargets)[number];

const creditSummaries = new Map(
  [...creditTargets, ...releaseTargets, ...pairFiles, ...notebookFiles].map(({ id, type, label }) => [
    id,
    {
      id,
      type,
      types: [type, ...definitions.types[type]!.bases],
      label: { language: 'en', value: label },
      labels: { en: label },
      creativeWork: false,
      cover: null,
    },
  ]),
);

function snak(property: string, content: unknown): Snak {
  return {
    property: { id: property, data_type: definitions.properties[property]!.datatype },
    value: { type: 'value', content },
  };
}

function assertion(
  number: number,
  property: string,
  content: unknown,
  options?: { qualifiers?: Snak[]; source?: string },
): Statement {
  return {
    id: id(number),
    rank: 'normal',
    ...snak(property, content),
    qualifiers: options?.qualifiers ?? [],
    references: options?.source ? [{ hash: `fieldnotes-${number}`, parts: [snak('schema:url', options.source)] }] : [],
    rezics: { release: digest, revision: 1 },
  };
}

export function walkthroughVideo(subjectId: string) {
  if (subjectId === walkthrough.id) return subjectRead(walkthrough, 'en').subject;
}

function subjectRead(target: Item, locale: string): SubjectRead {
  const rich = target.id === fieldnotes.id;
  const release = 'version' in target ? target : undefined;
  const type = 'type' in target ? target.type : release ? softwareReleaseType : softwareApplicationType;
  const saved = savedTerms.get(target.id);
  const changed = revisitBirch === 'digest' && birchReads > 1 && target.id === notebookFiles[1]!.id;
  const labels = saved?.labels ?? (rich ? { en: target.label, ja: '野帳ノート' } : { en: target.label });
  const label = pickText(labels, locale);
  const base = 'https://fieldnotes.example';
  const notebook = notebooks.find((item) => item.id === target.id);
  const app = notebook?.application ?? fieldnotes;
  const releaseSource = notebook
    ? 'https://notebooks.example/' + notebook.id
    : release
      ? `${base}/releases/${release.version}`
      : undefined;
  const build = release ? [fieldnotesPreview, ...builds].indexOf(release) : -1;
  const winterDescription =
    release === fieldnotesPatch
      ? 'Fixes for the winter map.'
      : winterHistory && release
        ? winterNotes.get(release)
        : undefined;
  const serial =
    notebook?.serial ??
    (release === fieldnotesPatch ? 410 : build >= 0 ? 100 + build * 4 : release === fieldnotesCurrent ? 40 : 50);
  const statements = rich
    ? [
        assertion(20, 'schema:image', fieldnotesIcon),
        assertion(21, 'schema:url', fieldnotesWebsite),
        ...fieldnotesExternalLinks.slice(1).map((url, index) => assertion(22 + index, 'schema:sameAs', url)),
        ...fieldnotesScreenshots.map((image, index) =>
          assertion(30 + index, 'rezics:galleryImage', image.id, {
            qualifiers: [
              snak('rezics:galleryImagePurpose', 'screenshot'),
              snak('rezics:galleryCaption', { language: 'en', text: image.caption }),
              snak('schema:position', String(index + 1)),
            ],
          }),
        ),
        assertion(34, 'rezics:galleryVideo', walkthrough.id, {
          qualifiers: [
            snak('rezics:galleryVideoPurpose', 'trailer'),
            snak('rezics:galleryCaption', { language: 'en', text: 'Fieldnotes desktop walkthrough' }),
            snak('rezics:galleryCredit', 'Fieldnotes story fixture'),
            snak('schema:position', '4'),
          ],
        }),
        ...(winterHistory
          ? []
          : [assertion(36, currentSoftwareRelease, fieldnotesCurrent.id, { source: `${base}/stable` })]),
        assertion(37, softwareLicense, 'MPL-2.0', { source: `${base}/license` }),
        assertion(70, 'wdt:P178', fieldnotesDeveloper.id),
        assertion(71, 'schema:maintainer', maintainers[0].id, {
          qualifiers: [snak('schema:position', '1'), snak('schema:affiliation', fieldnotesDeveloper.id)],
        }),
        assertion(72, 'schema:maintainer', maintainers[1].id, {
          qualifiers: [
            snak('schema:position', '2'),
            snak('schema:startDate', {
              time: '+2023-01-01T00:00:00Z',
              precision: 11,
              calendarmodel: GREGORIAN_CALENDAR,
            }),
            snak('schema:endDate', { time: '+2025-11-30T00:00:00Z', precision: 11, calendarmodel: GREGORIAN_CALENDAR }),
          ],
        }),
        assertion(73, 'schema:contributor', writer.id, { qualifiers: [snak('wdt:P3831', documentation.id)] }),
      ]
    : release && releaseSource
      ? [
          assertion(serial, releaseOfSoftware, app.id, {
            source: releaseSource,
          }),
          assertion(serial + 1, softwareVersion, release.version, {
            source: releaseSource,
          }),
          assertion(serial + 2, softwareLicense, release === fieldnotesCurrent ? 'MPL-2.0' : 'MIT', {
            source: `${releaseSource}/license`,
          }),
          assertion(
            serial + 3,
            'schema:datePublished',
            {
              time: `+${release.date}T00:00:00Z`,
              precision: 11,
              calendarmodel: GREGORIAN_CALENDAR,
            },
            { source: releaseSource },
          ),
        ]
      : [];
  if (fileChoices && notebook) {
    notebookBuilds.get(notebook.id)?.forEach((file, i) =>
      statements.push(
        assertion((notebook === notebooks[8] ? 700 : 720) + i, 'rezics:hasFile', file.id, {
          source: releaseSource + '/files/' + file.id,
        }),
      ),
    );
  }
  const artifact = notebookFiles.findIndex((file) => file.id === target.id);
  if (artifact >= 0) {
    const source = 'https://notebooks.example/builds/' + target.id;
    const n = 750 + artifact * 3;
    statements.push(
      assertion(n, 'schema:encodingFormat', 'application/zip', { source }),
      assertion(n + 1, 'wdt:P3575', { amount: '+' + (8192000 + n), unit: byte }, { source }),
    );
    if (!changed)
      statements.push(
        assertion(n + 2, 'wdt:P4092', String(n).padStart(4, 'b').repeat(16), {
          source,
          qualifiers: [snak('rezics:hashAlgorithm', 'SHA-256')],
        }),
      );
  }
  if (notebook?.sparse) statements.splice(1, 2);
  if (notebook?.listed)
    statements.push(
      assertion(serial + 4, 'rezics:distributedOn', fieldnotesPlatform.id, { source: releaseSource + '/listing' }),
    );
  if (target === walkthrough)
    statements.push(
      assertion(76, 'rezics:watchUrl', 'https://www.youtube.com/watch?v=FNPreview24', { source: `${base}/preview` }),
    );
  if (pairMode && release && buildsByRelease.has(release)) {
    const files = buildsByRelease.get(release)!;
    const index = release === fieldnotesPatch ? 500 : 520;
    const list = pagedFiles && release === fieldnotesPreview ? [...archives, ...files] : files;
    list.forEach((file, i) => {
      if (file !== previewLinux || !fileActivity.withdrawn)
        statements.push(
          assertion(index + i, 'rezics:hasFile', file.id, { source: releaseSource + '/files/' + file.id }),
        );
    });
    statements.push(
      assertion(index + 16, 'rezics:distributedOn', fieldnotesPlatform.id, { source: releaseSource + '/store' }),
    );
  }
  if (target === patchLinux || target === previewLinux || target === patchMac || target === previewMac) {
    const index = 550 + 5 * pairFiles.indexOf(target);
    const source = base + '/assets/' + target.id;
    statements.push(
      assertion(index, 'schema:encodingFormat', 'application/zip', { source }),
      assertion(index + 1, 'wdt:P3575', { amount: '+' + (12582912 + index), unit: byte }, { source }),
      assertion(index + 2, 'wdt:P4092', String(index).padStart(4, 'a').repeat(16), {
        source: source + '/checksums',
        qualifiers: [snak('rezics:hashAlgorithm', 'SHA-256')],
      }),
    );
    if (target === previewLinux)
      statements.push(
        assertion(index + 3, 'schema:contentUrl', source + '/setup.zip', {
          source: source + '/mirror',
          qualifiers: [snak('wdt:P3575', { amount: '+12583812', unit: byte })],
        }),
      );
  }
  if (target === fieldnotesFile || target === mac) {
    const linux = target === fieldnotesFile;
    const source = base + (linux ? '/builds/linux' : '/builds/macos');
    statements.push(
      assertion(linux ? 201 : 311, 'schema:encodingFormat', 'application/zip', { source }),
      assertion(linux ? 202 : 312, 'wdt:P3575', { amount: linux ? '+12582912' : '+19890688', unit: byte }, { source }),
    );
    if (fileChoices)
      statements.push(
        assertion(linux ? 313 : 314, 'wdt:P4092', (linux ? 'ea12' : 'ea93').repeat(16), {
          source: source + '/checksums',
          qualifiers: [snak('rezics:hashAlgorithm', 'SHA-256')],
        }),
      );
  }
  if (target === assets) {
    statements.push(
      assertion(315, 'wdt:P3575', { amount: '+79004', unit: byte }),
      assertion(316, 'schema:contentUrl', base + '/icons.zip', {
        qualifiers: [snak('wdt:P3575', { amount: '+78004', unit: byte })],
        source: base + '/artwork',
      }),
    );
  }
  if (release === fieldnotesCurrent) {
    statements.push(
      assertion(203, 'rezics:releaseNotes', fieldnotesNotes.id, { source: base + '/releases/2.4.0' }),
      assertion(204, 'rezics:hasFile', fieldnotesFile.id, { source: base + '/releases/2.4.0/files' }),
      assertion(205, 'rezics:distributedOn', fieldnotesPlatform.id, {
        source: base + '/listings/winter',
        qualifiers: fileChoices
          ? [snak('rezics:market', canada.id), snak('schema:inLanguage', 'en'), snak('rezics:platformItemId', 'FN-240')]
          : [],
      }),
      assertion(74, 'schema:translator', translator.id, { qualifiers: [snak('schema:inLanguage', 'zh-Hant')] }),
    );
    if (fileChoices)
      statements.push(
        assertion(320, 'rezics:hasFile', mac.id, { source: base + '/releases/2.4.0/mac' }),
        assertion(321, 'rezics:hasFile', archive.id),
        assertion(322, 'rezics:hasFile', assets.id),
        assertion(323, 'rezics:distributedOn', fieldnotesPlatform.id, {
          source: base + '/listings/preview',
          qualifiers: [
            snak('rezics:market', france.id),
            snak('schema:inLanguage', 'fr'),
            snak('rezics:platformItemId', 'FN-240-preview'),
          ],
        }),
      );
  }
  const grouped = Object.groupBy(statements, (statement) => statement.property.id) as Subject['statements'];
  const related = Object.fromEntries(
    statements
      .flatMap((statement) => [statement, ...statement.qualifiers])
      .flatMap(({ value }) => {
        if (value.type !== 'value' || typeof value.content !== 'string') return [];
        const summary = creditSummaries.get(value.content);
        return summary ? [[summary.id, summary]] : [];
      }),
  );
  return {
    subject: {
      id: target.id,
      type,
      context: context.id,
      release: digest,
      revision: saved?.revision ?? (changed ? 2 : 1),
      labels,
      aliases: saved?.aliases ?? {},
      descriptions: rich
        ? {
            en: [
              fieldnotesExcerpt,
              'Keep photos, notes, and place names together in a notebook. Open the map to see where an observation was made, or browse the archive to return to a season of fieldwork.',
              ...(longAbout
                ? [
                    'The writing view provides a quiet space for longer observations. Star an entry to find it again, or sort a notebook by observation date when putting an old account back in order.',
                    'Use tags to follow one species across multiple walks. Every tag links to a filtered set of entries, and a single observation can appear in several sets without adding a second copy.',
                  ]
                : []),
              fieldnotesLastParagraph,
            ].join('\n\n'),
            'zh-Hant': '把野外觀察整理成桌面筆記，依日期、地點與相片回顧每一趟旅程。',
            ja: '野外での観察記録をまとめるデスクトップ用ノートです。日付、場所、写真を記録できます。',
          }
        : notebook
          ? { en: notebook.description }
          : winterDescription
            ? { en: winterDescription }
            : release === fieldnotesCurrent
              ? {
                  en: 'Fieldnotes 2.4 brings a new notebook archive, a winter map palette and Traditional Chinese menus. Star an observation to find it again on your next walk.',
                  'zh-Hant':
                    'Fieldnotes 2.4 新增筆記封存庫、冬季地圖配色與繁體中文選單。為觀察紀錄加上星號，下次散步時就能輕鬆找到。',
                }
              : target === fieldnotesNotes
                ? {
                    en: 'The new archive groups observations by season. Export keeps captions with photos. Fixed a problem that could hide notes made offline.',
                  }
                : build >= 0 && release
                  ? { en: release.version + ' · Preview of the offline notebook editor.' }
                  : fileChoices || target === paperClock
                    ? (saved?.descriptions ?? pairDescriptions[target.id] ?? fileDescriptions[target.id] ?? {})
                    : {},
      statements: grouped,
      relationCounts: Object.fromEntries(
        Object.entries(grouped)
          .filter(([property]) => definitions.properties[property]!.datatype === 'wikibase-item')
          .map(([property, rows]) => [property, rows.length]),
      ),
      sourceRecords: [],
      resolution: {},
    },
    account: null,
    related: {
      ...related,
      ...Object.fromEntries(
        statements.map(({ property }) => [property.id, { labels: definitions.properties[property.id]!.labels }]),
      ),
      ...(rich && !winterHistory && currentMode !== 'withheld'
        ? { [fieldnotesCurrent.id]: { type: softwareReleaseType, labels: { en: fieldnotesCurrent.label } } }
        : {}),
      ...(release ? { [app.id]: { type: softwareApplicationType, labels: { en: app.label } } } : {}),
      ...(grouped['wdt:P3575'] ? { [byte]: { type: 'schema:Thing', labels: { en: 'byte' } } } : {}),
    },
    summary: {
      id: target.id,
      type,
      types: [type, ...definitions.types[type]!.bases],
      label: { language: label.lang ?? 'en', value: label.text },
      creativeWork: false,
      cover:
        rich || release === fieldnotesCurrent
          ? {
              media: fieldnotesIcon,
              width: 320,
              height: 320,
              placeholder: { thumbhash: '', color: '#075056' },
              variants: [{ format: 'webp', width: 320 }],
              focalPoint: null,
              credit: { ...credit, via: { ...credit.via, name: 'Fieldnotes icon' } },
            }
          : null,
    },
  };
}

const products = [fieldnotes, paperClock, fieldnotesCurrent, olderRelease];
const items: Item[] = [
  ...products,
  ...notebooks,
  ...notebooks.map((item) => item.application),
  ...creditTargets,
  ...releaseTargets,
  ...pairFiles,
  ...notebookFiles,
  fieldnotesPatch,
  fieldnotesPreview,
  ...builds,
];
const historyRows = (targets: (typeof fieldnotesCurrent)[]) =>
  targets.map((target): SubjectLinksResponse['links'][number] => {
    const release = subjectRead(target, 'en');
    const association = release.subject.statements[releaseOfSoftware]![0]!;
    return {
      subject: target.id,
      property: releaseOfSoftware,
      statement: association.id,
      assertion: association,
      type: release.subject.type,
      label: target.label,
      ...(winterHistory
        ? { softwareRelease: { definitions: digest, version: target.version, date: target.date } }
        : {}),
      summary: {
        ...release.summary!,
        description: {
          language: 'en',
          value:
            target === fieldnotesCurrent && !winterHistory
              ? 'Stable release with the new notebook archive.'
              : target === olderRelease
                ? '2.3.1 · Map and location fixes.'
                : release.subject.descriptions.en!,
        },
      },
    };
  });
const empty = { count: { value: 0, exact: true }, next: null };
const history = (target: Item, cursor?: string) => {
  const first = pagedHistory && !cursor;
  const releases =
    target.id !== fieldnotes.id
      ? []
      : winterHistory
        ? pairMode
          ? [fieldnotesCurrent, fieldnotesPatch, fieldnotesPreview]
          : [...winterNotes.keys()]
        : [...(pagedHistory ? [...builds, fieldnotesPreview] : []), fieldnotesCurrent, olderRelease].filter(
            (entry) => currentMode !== 'withheld' || entry !== fieldnotesCurrent,
          );
  const links = historyRows(
    first ? releases.slice(0, builds.length) : pagedHistory ? releases.slice(builds.length) : releases,
  );
  return {
    ...empty,
    links,
    next: first && releases.length > links.length ? fieldnotesCursor : null,
    count: { value: releases.length, exact: true },
    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
  };
};

function creditRows(target: Item, property: string, inverse: boolean, locale: string) {
  if (definitions.properties[property]?.relation?.group !== 'credit') return [];
  return (inverse ? products : [target]).flatMap((owner) => {
    const read = subjectRead(owner, locale);
    return (read.subject.statements[property] ?? []).flatMap((assertion) => {
      const { value } = assertion;
      if (value.type !== 'value' || typeof value.content !== 'string' || (inverse && value.content !== target.id))
        return [];
      const summary = inverse ? read.summary : creditSummaries.get(value.content);
      if (!summary?.label) return [];
      return [
        {
          subject: summary.id,
          target: summary.id,
          external: null,
          property,
          label: summary.label.value,
          type: summary.type,
          summary,
          statement: inverse ? assertion.id : assertion,
          assertion,
          related: read.related,
        },
      ];
    });
  });
}

/** Reuse the same released profile, exact Subject and native planned view as the ordinary route. */
export function softwareShowcasePage(
  target: Item,
  locale = 'en',
  view: View = 'overview',
  continuation?: PageContinuation,
  stream?: string,
): SubjectPageData {
  const data = subjectRead(target, locale);
  if (uncountedDestinations && target === fieldnotesCurrent) {
    for (const property of ['rezics:releaseNotes', 'rezics:distributedOn', 'rezics:hasFile']) {
      delete data.subject.statements[property];
      delete data.subject.relationCounts[property];
    }
    for (const destination of releaseTargets) delete data.related[destination.id];
  }
  const { type } = data.subject;
  const { resolved, views } = resolveCatalogueSubjectView(profile, definitions, type, view)!;
  const pageContext = winterHistory ? {} : { context };
  const { document, plan, directions, streams, selected } = showcasePlan(
    data.subject,
    view,
    resolved.document,
    {
      subject: target.id,
      ...pageContext,
      ...(continuation ? { continuation } : {}),
    },
    stream,
  );
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (selected && selected !== key && read.kind !== 'subject') {
      reads[key] = { status: 204, body: null };
      continue;
    }
    let body: unknown;
    switch (read.kind) {
      case 'subject':
        body = data;
        break;
      case 'links':
      case 'relations': {
        const inverse = read.kind === 'links';
        const rows = creditRows(target, read.property, inverse, locale);
        body =
          inverse && read.property === releaseOfSoftware
            ? history(target, continuation?.cursor)
            : { ...empty, [read.kind]: rows, count: { value: rows.length, exact: true } };
        break;
      }
      case 'subjectThreads':
        body = communityThreadPage(read.threadKind, target, [], null, read.place);
        break;
      case 'collections':
        body = { ...empty, collections: [] };
        break;
    }
    if (body !== undefined) reads[key] = { status: 200, body };
  }
  const softwareTypes = [
    ...new Set([
      softwareApplicationType,
      softwareReleaseType,
      type,
      ...definitions.types[type]!.bases,
      ...releaseTargets.map((item) => item.type),
    ]),
  ];
  const admittedTypes = softwareTypes.filter((id) => Object.hasOwn(definitions.types, id));
  const propertyIds = new Set(definitions.types[type]!.properties);
  if (type === softwareApplicationType) {
    propertyIds.add(releaseOfSoftware);
    propertyIds.add(softwareVersion);
    propertyIds.add('schema:datePublished');
  }
  for (const id of propertyIds)
    for (const qualifier of definitions.properties[id]!.qualifiers ?? []) propertyIds.add(qualifier);
  return {
    subject: target.id,
    ...pageContext,
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document,
    streams,
    views,
    ...(continuation ? { continuation } : {}),
    catalogue: {
      state: 'released',
      type,
      digest,
      directions,
      definitions: {
        types: Object.fromEntries(admittedTypes.map((id) => [id, definitions.types[id]!])),
        properties: Object.fromEntries([...propertyIds].map((id) => [id, definitions.properties[id]!])),
      },
    },
    reads,
  };
}

let pagedHistory = false;
let winterHistory = false;
let pairMode = false;
let fileChoices = false;
let revisitBirch: 'digest' | 'withdrawn' | undefined;
let birchReads = 0;
let pagedFiles = false;
let uncountedDestinations = false;
let interruptStable = false;
let paperClockTerms: 'allowed' | 'denied' | undefined;
const savedTerms = new Map<string, Pick<Subject, 'revision' | 'labels' | 'aliases' | 'descriptions'>>();
export const fileActivity = { lists: 0, reads: [] as string[], withdrawn: false, failNext: false };
let failArtwork = false;
let longAbout = false;
let currentMode: 'available' | 'withheld' | 'unavailable' = 'available';
let suitability: 'show' | 'blur' | undefined;

export function withdrawFieldnotesCurrent() {
  currentMode = 'withheld';
}

export function prepareSoftwareShowcase(
  settings: {
    artworkRetry?: boolean;
    longAbout?: boolean;
    pagedHistory?: boolean;
    winterHistory?: boolean;
    pairMode?: boolean;
    fileChoices?: boolean;
    revisitBirch?: typeof revisitBirch;
    pagedFiles?: boolean;
    uncountedDestinations?: boolean;
    paperClockTerms?: 'allowed' | 'denied' | undefined;
    current?: typeof currentMode;
    revisit?: boolean;
    suitability?: 'show' | 'blur';
  } = {},
) {
  pagedHistory = !!settings.pagedHistory;
  pairMode = !!settings.pairMode;
  winterHistory = !!settings.winterHistory || pairMode;
  fileChoices = !!settings.fileChoices;
  revisitBirch = settings.revisitBirch;
  birchReads = 0;
  pagedFiles = !!settings.pagedFiles;
  uncountedDestinations = !!settings.uncountedDestinations;
  paperClockTerms = settings.paperClockTerms;
  savedTerms.clear();
  interruptStable = !!settings.revisit;
  if (settings.revisit) {
    savedTerms.set(fieldnotesCurrent.id, {
      revision: 2,
      labels: { en: 'Fieldnotes Winter Notes · Stable' },
      aliases: {},
      descriptions: {},
    });
  }
  fileActivity.lists = 0;
  fileActivity.reads = [];
  fileActivity.withdrawn = false;
  fileActivity.failNext = false;
  failArtwork = !!settings.artworkRetry;
  longAbout = !!settings.longAbout;
  currentMode = settings.current ?? 'available';
  suitability = settings.suitability;
  return () => {
    failArtwork = false;
    pagedHistory = false;
    winterHistory = false;
    pairMode = false;
    fileChoices = false;
    revisitBirch = undefined;
    pagedFiles = false;
    uncountedDestinations = false;
    paperClockTerms = undefined;
    savedTerms.clear();
    interruptStable = false;
    longAbout = false;
    currentMode = 'available';
    suitability = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if ((!pagedFiles && !paperClockTerms) || !request.headers.has('authorization')) return;
      const { resources } = (await request.json()) as { resources?: { type: string; id: string }[] };
      if (resources?.length !== 1 || resources[0]?.id !== context.id || resources[0].type !== 'semantic.context')
        return;
      return {
        status: 200,
        resources: [
          {
            ...resources[0],
            viewerActions:
              paperClockTerms === 'denied' ? [] : [{ action: 'statement:propose', operations: ['subject.terms'] }],
          },
        ],
      };
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/subjects\/([^/]+)\/terms$/,
    story: async ({ request, match }) => {
      const target =
        paperClockTerms && match?.[1] === paperClock.id
          ? paperClock
          : pagedFiles && winterFiles.find((item) => item.id === match?.[1]);
      if (!target) return;
      if (target === paperClock && (paperClockTerms !== 'allowed' || !request.headers.has('authorization')))
        return { status: 403, code: 'forbidden' };
      if (target === mac && fileActivity.withdrawn) return { status: 404, code: 'not_found' };
      const { subject } = subjectRead(target, 'en');
      if (request.headers.get('if-match') !== `"${subject.revision}"`)
        return { status: 412, code: 'precondition_failed' };
      const patch = (await request.json()) as TermsPatch;
      const revision = subject.revision + 1;
      savedTerms.set(target.id, { revision, ...patchedTerms(subject, patch) });
      return { status: 200, headers: { etag: `"${revision}"` }, subject: target.id, revision };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/relations$/,
    story: ({ request, match }) => {
      const query = new URL(request.url).searchParams;
      const requested = query.get('property');
      if (
        uncountedDestinations &&
        match?.[1] === fieldnotesCurrent.id &&
        (requested === 'rezics:distributedOn' || requested === 'rezics:releaseNotes')
      ) {
        const later = 'winter+/' + requested + '=2';
        if (!query.has('cursor')) return { status: 200, relations: [], next: later };
        if (query.get('cursor') !== later) return { status: 409, code: 'conflict' };
        const release = subjectRead(fieldnotesCurrent, 'en');
        const target = requested === 'rezics:distributedOn' ? fieldnotesPlatform : fieldnotesNotes;
        const summary = subjectRead(target, 'en').summary;
        const relations = release.subject.statements[requested]!.map((statement) => ({
          statement,
          target: target.id,
          external: null,
          type: target.type,
          label: target.label,
          summary,
          related: release.related,
        }));
        return { status: 200, relations, next: null };
      }
      const property = 'rezics:hasFile';
      const notebook = notebooks.find((item) => item.id === match?.[1] && notebookBuilds.has(item.id));
      const release =
        notebook ??
        (pairMode && match?.[1] === fieldnotesPatch.id
          ? fieldnotesPatch
          : pairMode && match?.[1] === fieldnotesPreview.id
            ? fieldnotesPreview
            : fieldnotesCurrent);
      if (match?.[1] !== release.id || requested !== property) return;
      const paging = notebook ? notebook === notebooks[8] : pagedFiles && (!pairMode || release === fieldnotesPreview);
      fileActivity.lists++;
      const cursor = query.get('cursor');
      if (cursor !== null && (!paging || cursor !== fileCursor)) return { status: 409, code: 'conflict' };
      const first = paging && !cursor;
      if (fileActivity.failNext) {
        fileActivity.failNext = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      const relations = subjectRead(release, 'en').subject.statements[property]!.flatMap((statement) => {
        const file = (
          notebook
            ? notebookBuilds.get(notebook.id)!
            : pairMode && release !== fieldnotesCurrent
              ? pairFiles
              : winterFiles
        ).find((item) => statement.value.type === 'value' && statement.value.content === item.id);
        if (!file || (file === mac && fileActivity.withdrawn)) return [];
        if (paging && first !== (pairMode || notebook ? archives.includes(file) : file === archive)) return [];
        const read = subjectRead(file, 'en');
        const description = pickText(read.subject.descriptions, 'en');
        return [
          {
            statement,
            target: file.id,
            external: null,
            type: file.type,
            label: read.summary.label.value,
            summary: {
              ...read.summary,
              ...(description.text ? { description: { language: description.lang, value: description.text } } : {}),
            },
          },
        ];
      });
      return {
        status: 200,
        relations,
        next: first ? fileCursor : null,
        count: { value: relations.length, exact: !paging },
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/(community|community-realms)$/,
    story: ({ request, match }) => {
      const target = items.find(({ id }) => id === match?.[1]);
      if (!target || (target === fieldnotesCurrent && currentMode !== 'available')) return;
      if (match?.[2] === 'community-realms') return { status: 200, realms: [], next: null };
      return communityFeedRecording(request, target, []);
    },
  },
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const { target, languages, continuation, stream } = (await request.json()) as {
        target?: { subject?: string; view?: View };
        languages?: string[];
        continuation?: PageContinuation;
        stream?: string;
      };
      const software = items.find(({ id }) => id === target?.subject);
      if (!software) return;
      if (revisitBirch && software.id === notebookFiles[1]!.id) {
        birchReads++;
        if (revisitBirch === 'withdrawn' && birchReads > 1) return { status: 404, code: 'not_found' };
      }
      if (fileChoices && [...winterFiles, ...pairFiles].some((file) => file.id === software.id)) {
        fileActivity.reads.push(software.id);
        if ((software === mac || software === previewLinux) && fileActivity.withdrawn)
          return { status: 404, code: 'not_found' };
      }
      if (software === fieldnotesCurrent && interruptStable) {
        interruptStable = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (software === fieldnotesCurrent && currentMode === 'withheld') return { status: 404, code: 'not_found' };
      return { status: 200, ...softwareShowcasePage(software, languages?.[0], target?.view, continuation, stream) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: ({ request, match }) => {
      const target = items.find(({ id }) => id === match?.[1]);
      if (target === fieldnotesCurrent && currentMode !== 'available')
        return currentMode === 'withheld'
          ? { status: 404, code: 'not_found' }
          : { status: 503, code: 'dependency_unavailable' };
      if (target) {
        if ((target === mac || target === previewLinux) && fileActivity.withdrawn)
          return { status: 404, code: 'not_found' };
        const read = subjectRead(target, request.headers.get('accept-language')?.split(',')[0] ?? 'en');
        if (target === paperClock || (pagedFiles && winterFiles.some((file) => file.id === target.id)))
          return { status: 200, ...read, headers: { etag: `"${read.subject.revision}"` } };
        return { status: 200, ...read };
      }
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/preferences$/,
    story: ({ match }) =>
      suitability === undefined || match?.[1] !== storyAccountId()
        ? undefined
        : {
            ...preferences,
            status: 200,
            spoilerLevel: 0,
            suitability,
            reading: { ...preferences.reading, effective: { spoilerLevel: 0, suitability } },
          },
  },
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const input: { ids?: string[] } = await request.json();
      const screenshot =
        input.ids?.length === 1 ? fieldnotesScreenshots.find(({ id }) => id === input.ids?.[0]) : undefined;
      if (!screenshot) return;
      if (failArtwork) {
        failArtwork = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      const { caption: _caption, ...image } = screenshot;
      return { status: 200, images: [image] };
    },
  },
];
