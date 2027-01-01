import { EVENT_LIMITS, parseEventCriteria, type EventSearchRequest, type EventSelection } from '@rezics/filter';
import type { FakeRoute } from '../fake-modules';
import { eventCollectionId } from './zone-candidates/events/catalogue';
import { pickerRoutes } from './zone-candidates/events/pickers';
import { exampleSource } from './zone-candidates/events/source';
import { exampleWindow } from './zone-candidates/events/window';

async function read({ request }: { request: Request }) {
  const body = (await request.clone().json()) as EventSearchRequest;
  if (body.representation !== 'events-v1') return;
  try {
    const criteria = parseEventCriteria(body.events);
    if (body.filter && body.filter.collection.id !== eventCollectionId) return { status: 404, code: 'not_found' };
    const { contextId, ...refinements } = criteria;
    const selection: EventSelection = {
      ...(body.text && { text: body.text }),
      ...(refinements.relations && { relations: refinements.relations }),
      ...(refinements.direction && { direction: refinements.direction }),
      ...(criteria.axis === 'calendar'
        ? {
            ...(criteria.includeApproximate && { includeApproximate: true }),
            ...(criteria.range && { range: criteria.range }),
          }
        : { through: criteria.through, ...(criteria.order && { order: criteria.order }) }),
    };
    const shared = contextId ? { contextId } : {};
    const scope =
      criteria.axis === 'calendar'
        ? ({ axis: 'calendar', ...shared } as const)
        : {
            axis: 'story' as const,
            work: criteria.work,
            maxThrough: EVENT_LIMITS.progress,
            ...shared,
          };
    const timeline = exampleSource(body.filter ? 'collection' : 'scope', scope);
    if (!timeline) return { status: 404, code: 'not_found' };
    const result = exampleWindow(
      timeline,
      selection,
      body.languages?.[0] ?? 'en',
      body.cursor,
      body.limit ?? EVENT_LIMITS.defaultPage,
    );
    return { status: 200, ...result };
  } catch {
    return { status: 400, code: 'invalid_request' };
  }
}

export const routes: FakeRoute[] = [
  ...pickerRoutes,
  { method: 'POST', path: '/v1/subjects:search', story: read, fixture: read },
];
