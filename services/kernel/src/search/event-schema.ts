import { EVENT_LIMITS, EVENT_PERIODS } from '@rezics/filter';
import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const key = t.String({ minLength: 1, maxLength: 128 });
const bound = t.String({ minLength: 4, maxLength: 23 });

export function eventSchemas() {
  return memoizedValue(eventSchemas, () => {
    const cursor = t.String({ minLength: 1, maxLength: EVENT_LIMITS.cursor });
    const direction = t.Union([t.Literal('asc'), t.Literal('desc')]);
    const order = t.Union([t.Literal('chronology'), t.Literal('reveal')]);
    const progress = t.Integer({ minimum: 1, maximum: EVENT_LIMITS.progress });

    const eventRangeSchema = t.Object({ gte: t.Optional(bound), lte: t.Optional(bound) }, closed);

    const eventRelationFilterSchema = t.Object(
      {
        property: key,
        in: t.Array(id, { minItems: 1, maxItems: EVENT_LIMITS.targets, uniqueItems: true }),
        role: t.Optional(id),
        concept: t.Optional(t.Object({ scheme: id, includeChildren: t.Optional(t.Boolean()) }, closed)),
      },
      closed,
    );

    const refinements = {
      direction: t.Optional(direction),
      relations: t.Optional(t.Array(eventRelationFilterSchema, { minItems: 1, maxItems: EVENT_LIMITS.relations })),
    };
    const calendar = {
      range: t.Optional(eventRangeSchema),
      includeApproximate: t.Optional(t.Boolean()),
    };
    const story = {
      through: progress,
      order: t.Optional(order),
    };
    const contextId = t.Optional(id);

    const eventSelectionSchema = t.Object(
      {
        ...refinements,
        ...calendar,
        ...story,
        through: t.Optional(story.through),
        text: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
      },
      closed,
    );

    const eventCriteriaSchema = t.Union([
      t.Object({ axis: t.Literal('calendar'), contextId, ...refinements, ...calendar }, closed),
      t.Object({ axis: t.Literal('story'), contextId, work: id, ...refinements, ...story }, closed),
    ]);

    const instant = t.Object(
      {
        year: t.Integer(),
        month: t.Optional(t.Integer({ minimum: 1, maximum: 12 })),
        day: t.Optional(t.Integer({ minimum: 1, maximum: 31 })),
        approximate: t.Optional(t.Boolean()),
        before: t.Optional(t.Integer({ minimum: 0 })),
        after: t.Optional(t.Integer({ minimum: 0 })),
      },
      closed,
    );
    const date = t.Union([
      t.Null(),
      t.Object({ axis: t.Literal('calendar'), start: instant, end: t.Optional(instant) }, closed),
      t.Object(
        {
          axis: t.Literal('story'),
          work: id,
          revealAt: progress,
          position: t.Optional(progress),
          date: t.Optional(t.String({ pattern: '^[0-9]{2}-[0-9]{2}$' })),
          period: t.Optional(t.Enum(EVENT_PERIODS)),
        },
        closed,
      ),
    ]);

    const label = t.String({ minLength: 1, maxLength: EVENT_LIMITS.label });
    const target = { subjectId: id, name: label };
    const eventCardSchema = t.Object(
      {
        id,
        type: t.String({ minLength: 1, maxLength: 256 }),
        name: label,
        description: t.Optional(t.String({ maxLength: EVENT_LIMITS.description })),
        date,
        relations: t.Array(
          t.Object(
            {
              ...target,
              property: key,
              propertyLabel: t.Optional(label),
              role: t.Optional(t.Object(target, closed)),
            },
            closed,
          ),
          { maxItems: EVENT_LIMITS.cardRelations },
        ),
        sources: t.Array(
          t.Object(
            {
              label,
              url: t.Optional(t.String({ maxLength: EVENT_LIMITS.url })),
              subjectId: t.Optional(id),
              property: t.Optional(key),
            },
            closed,
          ),
          { maxItems: EVENT_LIMITS.sources },
        ),
      },
      closed,
    );

    const representation = t.Literal('events-v1');
    const eventSearchPageSchema = t.Union([
      t.Object(
        {
          representation,
          state: t.Literal('ready'),
          events: t.Array(eventCardSchema, { maxItems: EVENT_LIMITS.page }),
          next: t.Union([cursor, t.Null()]),
          as_of: t.String({ format: 'date-time' }),
        },
        closed,
      ),
      t.Object({ representation, state: t.Literal('preparing'), next: cursor }, closed),
    ]);

    return { eventSelectionSchema, eventCriteriaSchema, eventSearchPageSchema };
  });
}
