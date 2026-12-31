import {
  planReads,
  platformRegistry,
  profileDigest,
  type CompositionDocument,
  type PresentationProfile,
} from '@rezics/composition';
import platform from '@rezics/composition/profiles/platform.json' with { type: 'json' };
import starter from '@rezics/definitions/presentation/visual-novel/zone.json' with { type: 'json' };
import type { ZonePageResponse, ZonePublic } from '../../../zones/appearance';
import { gameSummary, letterReleases, visualNovel } from '../../fixtures/game-showcase';

export const visualNovelZoneIds = {
  preview: '0193c000-0008-7000-8000-000000000000',
  empty: '0193c000-0008-7000-8000-000000000001',
  sparse: '0193c000-0008-7000-8000-000000000002',
  closed: '0193c000-0008-7000-8000-000000000003',
  unavailable: '0193c000-0008-7000-8000-000000000004',
  private: '0193c000-0008-7000-8000-000000000005',
  missing: '0193c000-0008-7000-8000-000000000006',
} as const;

const profile = profileDigest(platform as PresentationProfile);
const pages = new Map(
  starter.pages.map(({ route, document }) => {
    const page = document as unknown as CompositionDocument;
    const plan = planReads(platformRegistry, page, { subject: null });
    const node = route === 'releases' ? 'releases' : 'works';
    const key = plan.nodes[node];
    if (!key) throw new Error(`Missing visual novel ${node} list`);
    return [route, { document: page, key }] as const;
  }),
);

export function visualNovelZone(id: string): ZonePublic {
  return {
    id,
    revision: '1',
    labels: starter.labels,
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: {},
    sidebar: starter.sidebar,
    navigation: starter.pages.map(({ route }) => ({ route })),
  };
}

// One classified game and two of its distinct editions. The same IDs open in the Game reader.
const works = [visualNovel];
const releases = [letterReleases[1]!, letterReleases[0]!];
export function visualNovelMember(id: string): boolean {
  return visualNovel.id === id || letterReleases.some((release) => release.id === id);
}

export function visualNovelPageResponse(
  zoneId: string,
  route: string,
  locale: string,
  cursor: string | null,
): ZonePageResponse | undefined {
  const page = pages.get(route);
  if (!page) return;
  const sparse = zoneId === visualNovelZoneIds.sparse && !cursor;
  const rows = route === 'releases' ? releases : works;
  const subjects =
    sparse || zoneId === visualNovelZoneIds.empty
      ? []
      : rows.map(({ id, type, labels }) => ({ id, type, labels, summary: gameSummary(id, locale) }));
  const next = sparse ? 'next_window' : null;
  return {
    profile,
    template: { scope: 'route', key: route },
    document: page.document,
    reads: { [page.key]: { status: 200, body: { subjects, next } } },
    zone: visualNovelZone(zoneId),
  };
}
