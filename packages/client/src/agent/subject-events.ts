import { EVENT_LIMITS, FilterError } from '@rezics/filter';
import { Type as t } from 'typebox';
import { EventSearchError, searchEvents } from '../event-search.ts';
import { searchCursor } from '../subject-facets.ts';
import { AgentError, agentFailure, closed, id, language, tool, type AgentContext } from './runtime.ts';
import { requireCollectionRead } from './subject-search.ts';

const target = t.Object(
  {
    property: t.String({ minLength: 1, maxLength: 128 }),
    in: t.Array(id, { minItems: 1, maxItems: EVENT_LIMITS.targets, uniqueItems: true }),
    role: t.Optional(id),
    concept: t.Optional(t.Object({ scheme: id, includeChildren: t.Optional(t.Boolean()) }, closed)),
  },
  closed,
);
const criteria = {
  contextId: t.Optional(id),
  direction: t.Optional(t.Union([t.Literal('asc'), t.Literal('desc')])),
  relations: t.Optional(t.Array(target, { minItems: 1, maxItems: EVENT_LIMITS.relations })),
};
const endpoint = t.Optional(t.String({ minLength: 4, maxLength: 23 }));
const input = t.Object(
  {
    events: t.Union([
      t.Object(
        {
          ...criteria,
          axis: t.Literal('calendar'),
          range: t.Optional(t.Object({ gte: endpoint, lte: endpoint }, { ...closed, minProperties: 1 })),
          includeApproximate: t.Optional(t.Boolean()),
        },
        closed,
      ),
      t.Object(
        {
          ...criteria,
          axis: t.Literal('story'),
          work: id,
          through: t.Integer({ minimum: 1, maximum: EVENT_LIMITS.progress }),
          order: t.Optional(t.Union([t.Literal('chronology'), t.Literal('reveal')])),
        },
        closed,
      ),
    ]),
    text: t.Optional(t.String({ pattern: '\\S', maxLength: 512 })),
    language: t.Optional(language),
    collectionId: t.Optional(id),
    limit: t.Optional(t.Integer({ minimum: 1, maximum: EVENT_LIMITS.page })),
    cursor: t.Optional(searchCursor),
  },
  closed,
);

export function subjectEventsTool(host: AgentContext) {
  return tool(
    'subject_search_events',
    'Browse a calendar or a work timeline. Use inclusive Gregorian YYYY, YYYY-MM or YYYY-MM-DD in range (0000 = 1 BCE). ' +
      'Only include approximate dates in a range when requested. For a story require the exact work and the reader’s completed unit through. ' +
      'Use subject_describe to find Event relations. A role refines one participant. ' +
      'Repeat all inputs with next as cursor even after a sparse or preparing page. Never widen a refused scope.',
    input,
    async ({ language, collectionId, ...query }) => {
      if (collectionId) requireCollectionRead(host, 'subject.search');
      try {
        return await searchEvents(host.kernel(), {
          ...query,
          languages: [language ?? 'en'],
          ...(collectionId ? { filter: { collection: { id: collectionId } } } : {}),
        });
      } catch (error) {
        if (error instanceof FilterError)
          throw new AgentError(error.message, { code: 'invalid_arguments', next: 'inspect_schema' });
        if (error instanceof EventSearchError) throw agentFailure(error.failure);
        throw error;
      }
    },
    { access: 'read', operations: ['subject.search'] },
  );
}
