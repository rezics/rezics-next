import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import type { ZonePageRequest } from '../../zones/appearance';
import { gameZoneMemberPage } from './zone-candidates/game';
import {
  visualNovelMember,
  visualNovelPageResponse,
  visualNovelZone,
  visualNovelZoneIds,
} from './zone-candidates/visual-novel';

function recording(
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): KernelRecording {
  return {
    status,
    headers: { 'content-type': 'application/json', ...headers },
    ...body,
  };
}

async function answer(zoneId: string, request: Request): Promise<KernelRecording | undefined> {
  if (zoneId === visualNovelZoneIds.closed) return recording(403, { error: 'platform_closed' });
  if (zoneId === visualNovelZoneIds.unavailable)
    return recording(503, { error: 'semantic_not_ready' }, { 'retry-after': '1' });
  const missing = recording(404, { error: 'not_found' });
  if (zoneId === visualNovelZoneIds.private || zoneId === visualNovelZoneIds.missing) return missing;

  const { target, languages } = (await request.json()) as ZonePageRequest;
  const locale = languages?.[0] ?? 'en';
  if ('route' in target) {
    const cursor = new URL(request.url).searchParams.get('cursor');
    const page = visualNovelPageResponse(zoneId, target.route, locale, cursor);
    return page ? recording(200, page) : missing;
  }
  if (zoneId === visualNovelZoneIds.empty || !visualNovelMember(target.subject)) return missing;
  const page = gameZoneMemberPage(visualNovelZone(zoneId), target.subject, target.view, locale);
  return page ? recording(200, page) : missing;
}

/** Exact candidate IDs precede the broad Zone fake and leave every other Zone to its owner. */
export const routes: FakeRoute[] = Object.values(visualNovelZoneIds).map((zoneId) => ({
  method: 'POST',
  path: `/v1/zones/${zoneId}:readPage`,
  story: ({ request }) => answer(zoneId, request),
  fixture: ({ request }) => answer(zoneId, request),
}));
