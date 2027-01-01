import { eventTimelineZoneConfiguration } from '../../../fixtures/configured-zones/event-timelines';
import { eventCollectionId, labels, type Example } from './catalogue';
import { pageSize } from './window';

const pageIds: Record<string, string> = {
  timeline: '6731dab4-084e-42ff-ad07-fbb2492ceb76',
  collection: '918066eb-7fdb-4d81-ad57-5dd59d720714',
  publication: 'f948a17a-8245-409f-b7ac-d6ce704650cb',
};

/** Page IDs are stable within each Zone. Replace all catalogue and editorial IDs before reuse. */
export function eventExampleConfiguration(example: Example) {
  const timelines = example.timelines.map(({ route, title, source, scope }) => ({
    pageId: pageIds[route]!,
    route,
    title: labels(title),
    source,
    scope,
    limit: pageSize,
  }));
  return {
    configuration: eventTimelineZoneConfiguration({
      homeId: '9e8d04e9-1e48-477c-8dc2-08dd3846cb61',
      labels: labels(example.zone.labels),
      primaryLanguage: 'en',
      introductions: labels(example.introduction),
      timelines,
    }),
    mounts: timelines.some((row) => row.source === 'collection') ? [eventCollectionId] : [],
  };
}
