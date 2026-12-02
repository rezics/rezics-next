import type { SubjectRead } from '@rezics/client';
import {
  definedViews,
  PAGE_GLOBAL_CONTEXT,
  pickText,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
  type PresentationProfile,
  type View,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import type { Release } from '@rezics/definitions';
import type { SubjectPageData } from '../../features/pages/page-model';
import type { DocumentImagePresentation } from '../../threads/document-media';
import type { FakeRoute } from '../fake-modules';
import recorded from '../recorded/definitions-release.json';
import { communityThreadPage } from './subject-community';

const profile = profileJson as PresentationProfile;
const type = 'schema:SoftwareApplication';
const definitions = recorded.release as Release;
const digest = recorded.digest;
const id = (number: number) => `0193e100-0000-7000-8000-${String(number).padStart(12, '0')}`;
const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' as const } };

export const fieldnotes = { id: id(1), label: 'Fieldnotes' };
export const paperClock = { id: id(2), label: 'Paper Clock' };
export const fieldnotesWebsite = 'https://fieldnotes.example/notebooks';
export const fieldnotesIdentity = 'https://directory.example/software/fieldnotes';
export const fieldnotesIcon = id(10);
export const fieldnotesIllustration = id(11);
export const fieldnotesExcerpt = 'A desktop notebook for collecting observations from the field.';
export const fieldnotesLastParagraph =
  'Export a notebook as plain text when you want to share the record or keep a copy with your other working files.';

const credit = {
  rightsHolder: 'REZICS Software story fixture',
  license: 'CC0-1.0',
  via: { name: 'Fieldnotes illustration', url: 'https://fieldnotes.example/credits' },
  obligations: [],
};
const illustration: DocumentImagePresentation = {
  id: fieldnotesIllustration,
  containerId: fieldnotes.id,
  digest: '01922a6693f9f0592cfac0c76dc4761fbc49c47cd239a600fe4b737a160358d2',
  width: 960,
  height: 640,
  variants: [{ format: 'webp', width: 960, height: 640 }],
  placeholder: null,
  focalPoint: null,
  credit,
};

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];

function assertion(number: number, property: string, content: string): Statement {
  return {
    id: id(number),
    rank: 'normal',
    property: { id: property, data_type: definitions.properties[property]!.datatype },
    value: { type: 'value', content },
    qualifiers: [],
    references: [],
    rezics: { release: digest, revision: 1 },
  };
}

function subjectRead(target: typeof fieldnotes, locale: string): SubjectRead {
  const rich = target.id === fieldnotes.id;
  const labels = rich ? { en: target.label, ja: '野帳ノート' } : { en: target.label };
  const label = pickText(labels, locale);
  const subject: Subject = {
    id: target.id,
    type,
    context: context.id,
    release: digest,
    revision: 1,
    labels,
    aliases: {},
    descriptions: rich
      ? {
          en: [
            fieldnotesExcerpt,
            'Group entries into notebooks, add a location and date, and attach the photographs you want to keep with each observation. Notes can be sorted by the date they were written or browsed by the labels you give them.',
            'The writing view leaves room for longer descriptions as well as short observations. Star useful entries to find them again the next time you open the notebook.',
            fieldnotesLastParagraph,
          ].join('\n\n'),
          ja: '野外での観察記録をまとめるデスクトップ用ノートです。日付、場所、写真を記録できます。',
        }
      : {},
    statements: rich
      ? {
          'schema:image': [
            assertion(20, 'schema:image', fieldnotesIcon),
            assertion(21, 'schema:image', fieldnotesIllustration),
          ],
          'schema:url': [assertion(22, 'schema:url', fieldnotesWebsite)],
          'schema:sameAs': [assertion(23, 'schema:sameAs', fieldnotesIdentity)],
        }
      : {},
    relationCounts: {},
    sourceRecords: [],
    resolution: {},
  };
  return {
    subject,
    account: null,
    related: Object.fromEntries(
      Object.keys(subject.statements).map((property) => [
        property,
        { labels: definitions.properties[property]!.labels },
      ]),
    ),
    summary: {
      id: target.id,
      type,
      types: [type, 'schema:Thing'],
      label: { language: label.lang ?? 'en', value: label.text },
      creativeWork: false,
      cover: rich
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

function item(id: string | undefined) {
  if (id === fieldnotes.id) return fieldnotes;
  if (id === paperClock.id) return paperClock;
}

/** The examples open the released generic template and supply only its planned native-shaped reads. */
export function softwareShowcasePage(
  target: typeof fieldnotes,
  locale = 'en',
  view: View = 'overview',
): SubjectPageData {
  const selector = { type, bases: definitions.types[type]!.bases };
  const resolved = resolveView(profile, selector, view)!;
  const plan = planReads(platformRegistry, resolved.document, { subject: target.id, context });
  const empty = { count: { value: 0, exact: true }, next: null };
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    let body: unknown;
    switch (read.kind) {
      case 'subject':
        body = subjectRead(target, locale);
        break;
      case 'relations':
      case 'links':
        body = { ...empty, [read.kind]: [] };
        break;
      case 'subjectThreads':
        body = communityThreadPage(read.threadKind, target, [], null, read.place);
        break;
      case 'collections':
        body = { ...empty, collections: [] };
        break;
    }
    if (body !== undefined) reads[key] = { status: 200, body };
  }
  return {
    subject: target.id,
    context,
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document: resolved.document,
    views: definedViews(profile, selector),
    catalogue: {
      state: 'released',
      type,
      digest,
      definitions: { types: definitions.types, properties: definitions.properties },
    },
    reads,
  };
}

let failArtwork = false;
export function prepareSoftwareArtworkRetry() {
  failArtwork = true;
  return () => {
    failArtwork = false;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const { target, languages } = (await request.json()) as {
        target?: { subject?: string; view?: View };
        languages?: string[];
      };
      const software = item(target?.subject);
      if (software) return { status: 200, ...softwareShowcasePage(software, languages?.[0], target?.view) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: ({ request, match }) => {
      const target = item(match?.[1]);
      if (target)
        return { status: 200, ...subjectRead(target, request.headers.get('accept-language')?.split(',')[0] ?? 'en') };
    },
  },
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const input: { ids?: string[] } = await request.json();
      if (input.ids?.length !== 1 || input.ids[0] !== illustration.id) return;
      if (failArtwork) {
        failArtwork = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      return { status: 200, images: [illustration] };
    },
  },
];
