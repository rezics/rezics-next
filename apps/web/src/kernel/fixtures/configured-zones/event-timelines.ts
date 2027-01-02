import type { EventTimelineProps, ZoneConfiguration, ZonePage } from '@rezics/composition';

/** Keep private Collection IDs in mounts. A public timeline only describes which source to use. */
export function eventTimelineZoneConfiguration({
  labels,
  primaryLanguage,
  introductions,
  homeId,
  timelines,
}: Pick<ZoneConfiguration, 'labels' | 'primaryLanguage' | 'introductions'> & {
  homeId: string;
  timelines: readonly (Omit<EventTimelineProps, 'id'> & { pageId: string; route: string })[];
}): ZoneConfiguration {
  const pages: ZonePage[] = [
    {
      id: homeId,
      route: '',
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'title', level: 1, text: labels } },
          ...(introductions ? [{ type: 'Text', props: { id: 'overview', text: introductions } }] : []),
        ],
      },
    },
  ];
  for (const { pageId, route, ...props } of timelines) {
    pages.push({
      id: pageId,
      route,
      document: {
        root: { props: {} },
        content: [
          {
            type: 'EventTimeline',
            props: { id: 'timeline', ...props },
          },
        ],
      },
    });
  }
  return {
    labels,
    primaryLanguage,
    ...(introductions && { introductions }),
    scope: timelines.some((page) => page.source === 'scope') ? ['event/all'] : [],
    pages: pages.sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0)),
  };
}
