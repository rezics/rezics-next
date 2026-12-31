import {
  planReads,
  platformRegistry,
  profileDigest,
  resolveCatalogueSubjectView,
  type View,
  type CompositionDocument,
  type PresentationProfile,
} from '@rezics/composition';
import platformProfileJson from '@rezics/composition/profiles/platform.json' with { type: 'json' };
import type { ZonePageResponse, ZonePublic } from '../../../zones/appearance';
import starterJson from '@rezics/definitions/presentation/game/zone.json' with { type: 'json' };
import { gameDefinitions, gameSubjectMap, gameSummary, visualNovel } from '../../fixtures/game-showcase';
import { gameShowcasePage } from '../game-showcase';
import { copyStarterIntro } from './starter-document';

type Starter = {
  labels: ZonePublic['labels'];
  pages: { route: string; document: CompositionDocument }[];
  scope: string[];
};

const starter = starterJson as unknown as Starter;
const profile = profileDigest(platformProfileJson as PresentationProfile);

export const videoGameZoneIds = {
  admittedPreview: '0193c000-0004-7000-8000-000000000000',
  platformClosed: '0193c000-0004-7000-8000-000000000001',
  semanticNotReady: '0193c000-0004-7000-8000-000000000002',
  readyEmpty: '0193c000-0004-7000-8000-000000000003',
  sparse: '0193c000-0004-7000-8000-000000000004',
  concealedPrivate: '0193c000-0004-7000-8000-000000000005',
  missing: '0193c000-0004-7000-8000-000000000006',
} as const;

export type VideoGameReadState = 'admitted-preview' | 'ready-empty' | 'sparse';

export type VideoGameWork = {
  id: string;
  label: string;
  description: string;
};

export const videoGameWorks: readonly VideoGameWork[] = [
  {
    id: '0193c100-0004-7000-8000-000000000001',
    label: 'Paper Comet',
    description: 'A fictional adventure game made for this development preview.',
  },
  {
    id: '0193c100-0004-7000-8000-000000000002',
    label: 'Cloud Orchard',
    description: 'A fictional puzzle game made for this development preview.',
  },
  {
    id: visualNovel.id,
    label: visualNovel.labels.en!,
    description: visualNovel.descriptions.en!,
  },
];

const routeCopy: Record<string, string> = {
  '': 'These fictional games include a visual novel.',
  'add-ons':
    'Static development-preview page for independently referable add-ons. This starter defines no add-on list here.',
  releases:
    'Static development-preview page for release-level details such as platform, language, and publication date. This starter defines no release list here.',
};

function withIntro(document: CompositionDocument, copy: string): CompositionDocument {
  const authored = copyStarterIntro(document, 'Video games');
  authored.intro.props['text'] = copy;
  return authored.document;
}

const routeDocuments = Object.fromEntries(
  starter.pages.map(({ route, document }) => [route, withIntro(document, routeCopy[route] ?? routeCopy['']!)]),
) as Record<string, CompositionDocument>;

function homeWorksReadKey() {
  const homePlan = planReads(platformRegistry, routeDocuments['']!, { subject: null });
  const key = homePlan.nodes['works'];
  if (!key) throw new Error('The Video games starter no longer plans its works list.');
  return key;
}

const homeReadKey = homeWorksReadKey();

export const videoGameCandidate = {
  profile,
  labels: starter.labels,
  routes: starter.pages.map(({ route }) => route),
  savedScopeIds: starter.scope,
  documents: routeDocuments,
} satisfies {
  profile: string;
  labels: ZonePublic['labels'];
  routes: readonly string[];
  savedScopeIds: readonly string[];
  documents: Record<string, CompositionDocument>;
};

function publicZone(id: string): ZonePublic {
  return {
    id,
    revision: '1',
    labels: videoGameCandidate.labels,
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: {},
    navigation: videoGameCandidate.routes.map((route) => ({ route })),
  };
}

function searchBody(state: VideoGameReadState, locale: string) {
  const works = state === 'admitted-preview' ? videoGameWorks : state === 'sparse' ? videoGameWorks.slice(0, 1) : [];
  return {
    subjects: works
      .toSorted((a, b) => a.label.localeCompare(b.label, 'en'))
      .map(({ id, label }) => ({
        id,
        type: 'schema:VideoGame',
        labels: id === visualNovel.id ? visualNovel.labels : { en: label },
        summary: id === visualNovel.id ? gameSummary(id, locale) : null,
      })),
    next: null,
  };
}

export function videoGameZonePageResponse(
  zoneId: string,
  route: string,
  state: VideoGameReadState,
  locale = 'en',
): ZonePageResponse | undefined {
  const document = videoGameCandidate.documents[route];
  if (!document) return undefined;
  return {
    profile: videoGameCandidate.profile,
    template: { scope: 'route', key: route },
    document,
    reads: route === '' ? { [homeReadKey]: { status: 200, body: searchBody(state, locale) } } : {},
    zone: publicZone(zoneId),
  };
}

export type VideoGameSubjectResponse = Omit<ZonePageResponse, 'zone'> & { subject: string };

export function videoGameSubjectResponse(subjectId: string): VideoGameSubjectResponse | undefined {
  if (subjectId === visualNovel.id) return { ...gameShowcasePage(subjectId), subject: subjectId };
  const work = videoGameWorks.find(({ id }) => id === subjectId);
  if (!work) return undefined;
  return {
    profile: videoGameCandidate.profile,
    template: { scope: 'type', key: 'schema:VideoGame' },
    document: {
      root: { props: {} },
      content: [
        { type: 'Heading', props: { id: 'game-title', text: work.label, level: 1 } },
        { type: 'Text', props: { id: 'game-preview', text: work.description } },
      ],
    },
    reads: {},
    subject: work.id,
  };
}

// The shared Game reader owns the subject projection. Zone responses carry only the admitted page fields.
export function gameZoneMemberPage(
  zone: ZonePublic,
  subjectId: string,
  view: View = 'overview',
  locale = 'en',
): ZonePageResponse | undefined {
  const item = gameSubjectMap.get(subjectId);
  if (
    !item ||
    !resolveCatalogueSubjectView(platformProfileJson as PresentationProfile, gameDefinitions, item.type, view)
  )
    return;
  const { profile, template, document, reads, views } = gameShowcasePage(subjectId, view, { locale });
  return { zone, subject: subjectId, profile, template, document, reads, ...(views && { views }) };
}

export function videoGameZoneSubjectResponse(
  zoneId: string,
  subjectId: string,
  view: View = 'overview',
  locale = 'en',
): ZonePageResponse | undefined {
  if (
    zoneId === videoGameZoneIds.readyEmpty ||
    (zoneId === videoGameZoneIds.sparse && subjectId !== videoGameWorks[0]!.id)
  )
    return;
  if (subjectId === visualNovel.id) return gameZoneMemberPage(publicZone(zoneId), subjectId, view, locale);
  if (view !== 'overview') return;
  const subject = videoGameSubjectResponse(subjectId);
  return subject ? { ...subject, zone: publicZone(zoneId) } : undefined;
}
