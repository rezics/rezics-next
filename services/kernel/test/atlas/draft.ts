import type { AtlasDraft } from '@rezics/document/atlas';
import { newId } from '../../src/route/route.ts';

export function draft(title: string): AtlasDraft {
  return {
    title,
    description: 'A night train journey',
    subjectIds: [],
    definition: {
      format: 1,
      calendar: 'Day',
      start: -1,
      end: 7,
      initial: 0,
      branches: ['Return'],
      sheets: [
        {
          key: 'route',
          title: 'Train route',
          source: { postId: newId(1), revisionId: newId(1), occurrenceId: 'map-1' },
          bindings: [{ marker: 'station', from: 0 }],
        },
      ],
      events: [{ key: 'one', title: 'Departure', at: 2, sheet: 'route', marker: 'station' }],
    },
  };
}
