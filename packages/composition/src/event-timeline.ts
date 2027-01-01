// SPDX-License-Identifier: Apache-2.0
import { EVENT_LIMITS, type EventScope } from '@rezics/filter';
import type { CompositionNode } from './registry.ts';
import * as Type from './schema-builders.ts';
import { localizedText, plainText, subjectId } from './strings.ts';

/** Private source names and Collection IDs are resolved by the authoritative Zone reader. */
export type EventTimelineRead = {
  kind: 'eventTimeline';
  source: 'scope' | 'collection';
  scope: EventScope;
  limit: number;
};
export type EventTimelineProps = Omit<EventTimelineRead, 'kind'> & {
  id: string;
  title?: string | Record<string, string>;
};

const closed = { additionalProperties: false } as const;
const predicate = Type.Object(
  {
    // Local Context property names allow hyphens. The shared Event parser checks the exact vocabulary syntax.
    property: plainText({ maxLength: 256 }),
    in: Type.Array(subjectId(), { minItems: 1, maxItems: EVENT_LIMITS.targets, uniqueItems: true }),
    role: Type.Optional(subjectId()),
    concept: Type.Optional(
      Type.Object({ scheme: subjectId(), includeChildren: Type.Optional(Type.Boolean()) }, closed),
    ),
  },
  closed,
);
const constraints = {
  contextId: Type.Optional(subjectId()),
  relations: Type.Optional(Type.Array(predicate, { minItems: 1, maxItems: EVENT_LIMITS.scopeRelations })),
};

export const eventTimelineComponent = {
  type: 'EventTimeline',
  props: Type.Object(
    {
      title: Type.Optional(localizedText({ maxLength: 120 })),
      source: Type.Union([Type.Literal('scope'), Type.Literal('collection')]),
      scope: Type.Union([
        Type.Object({ axis: Type.Literal('calendar'), ...constraints }, closed),
        Type.Object(
          {
            axis: Type.Literal('story'),
            work: subjectId(),
            maxThrough: Type.Integer({ minimum: 1, maximum: EVENT_LIMITS.progress }),
            unit: Type.Optional(Type.Union([Type.Literal('episode'), Type.Literal('chapter'), Type.Literal('part')])),
            ...constraints,
          },
          closed,
        ),
      ]),
      limit: Type.Integer({ minimum: 1, maximum: EVENT_LIMITS.page }),
    },
    closed,
  ),
  read(props: CompositionNode['props']): EventTimelineRead {
    const { source, scope, limit } = props as EventTimelineProps;
    return { kind: 'eventTimeline', source, scope, limit };
  },
};
