import { isView } from '@rezics/composition';
import type { ZonePageTarget } from '../../zones/appearance';
import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import {
  videoGameCandidate,
  videoGameSubjectResponse,
  videoGameZoneIds,
  videoGameZonePageResponse,
  videoGameZoneSubjectResponse,
  type VideoGameReadState,
} from './zone-candidates/game';

type StoryState = VideoGameReadState | 'platform-closed' | 'semantic-not-ready' | 'concealed-private' | 'missing';

const zoneStates: [string, StoryState][] = [
  [videoGameZoneIds.admittedPreview, 'admitted-preview'],
  [videoGameZoneIds.platformClosed, 'platform-closed'],
  [videoGameZoneIds.semanticNotReady, 'semantic-not-ready'],
  [videoGameZoneIds.readyEmpty, 'ready-empty'],
  [videoGameZoneIds.sparse, 'sparse'],
  [videoGameZoneIds.concealedPrivate, 'concealed-private'],
  [videoGameZoneIds.missing, 'missing'],
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

function routeTarget(value: unknown): ZonePageTarget | undefined {
  if (!isRecord(value)) return;
  if (typeof value.route === 'string' && Object.keys(value).length === 1) return { route: value.route };
  if (typeof value.subject !== 'string' || Object.keys(value).some((key) => key !== 'subject' && key !== 'view'))
    return;
  if (value.view !== undefined && !isView(value.view)) return;
  return { subject: value.subject, ...(value.view && { view: value.view }) };
}

function storyZoneRoute(zoneId: string, state: StoryState): FakeRoute {
  return {
    method: 'POST',
    path: `/v1/zones/${zoneId}:readPage`,
    story: async ({ request }) => {
      const body = await readJson(request);
      const target = isRecord(body) ? routeTarget(body.target) : undefined;
      if (!target) return undefined;
      if (state === 'concealed-private' || state === 'missing') return { status: 404, code: 'not_found' };
      if (state === 'platform-closed') return { status: 403, code: 'platform_closed' };
      if (state === 'semantic-not-ready')
        return { status: 503, code: 'semantic_not_ready', headers: { 'Retry-After': '1' } };
      const locale =
        isRecord(body) && Array.isArray(body.languages) && typeof body.languages[0] === 'string'
          ? body.languages[0]
          : 'en';
      if ('route' in target) {
        if (!videoGameCandidate.routes.includes(target.route)) return { status: 404, code: 'not_found' };
        const page = videoGameZonePageResponse(zoneId, target.route, state, locale);
        return page ? ({ status: 200, ...page } satisfies KernelRecording) : undefined;
      }
      const page = videoGameZoneSubjectResponse(zoneId, target.subject, target.view, locale);
      return page ? ({ status: 200, ...page } satisfies KernelRecording) : { status: 404, code: 'not_found' };
    },
  };
}

export const routes: FakeRoute[] = [
  ...zoneStates.map(([id, state]) => storyZoneRoute(id, state)),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const body = await readJson(request);
      const target = isRecord(body) ? body.target : undefined;
      if (
        !isRecord(target) ||
        typeof target.subject !== 'string' ||
        Object.keys(target).some((key) => key !== 'subject' && key !== 'view') ||
        (target.view !== undefined && target.view !== 'overview')
      )
        return undefined;
      const page = videoGameSubjectResponse(target.subject);
      return page ? ({ status: 200, ...page } satisfies KernelRecording) : undefined;
    },
  },
];
