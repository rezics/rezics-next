import { t } from 'elysia';
import { EVENT_LIMITS } from '@rezics/filter';
import { eventSchemas } from '../event-schema.ts';
import type { Static } from 'typebox';
import { geoQueryBody, geoScopedClusterRequestSchema } from '../../geo/http-schema.ts';
import { memoizedValue } from '../../memoized.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { LIST_CURSOR_BOUNDS } from '../../tokens/list-cursor.ts';
import { EmptyRecoveryActionsSchema } from './empty-recovery-schemas.ts';
import { facetSchemas, searchTextSchema } from './facets.ts';

const closed = { additionalProperties: false } as const;
export function searchRequest() {
  return memoizedValue(searchRequest, () => {
    const { eventCriteriaSchema } = eventSchemas();
    const { facetPreviewRequestSchema } = facetSchemas();
    const cursor = t.Optional(t.String({ maxLength: LIST_CURSOR_BOUNDS.search.maxTokenLength }));
    const geo = t.Object(
      {
        window: t.Union([
          ...geoQueryBody.properties.window.anyOf,
          t.Object({ kind: t.Literal('administrativeArea'), subjectId: t.String({ format: 'uuid' }) }, closed),
        ]),
      },
      closed,
    );
    const predicates = {
      text: t.Optional(searchTextSchema),
      filter: t.Optional(t.Any()),
      spoilerThreshold: t.Optional(t.Integer({ minimum: 0, maximum: 2 })),
      sort: t.Optional(
        t.Union([
          t.Literal('relevance'),
          t.Literal('name'),
          t.Literal('id'),
          t.Literal('collections'),
          t.Literal('rating'),
          t.Literal('distance'),
        ]),
      ),
      languages: t.Optional(t.Array(t.String(), { minItems: 1, maxItems: 8 })),
    };
    const hits = {
      ...predicates,
      prepareShare: t.Optional(t.Boolean()),
      limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
      descriptions: t.Optional(t.Boolean()),
      properties: t.Optional(t.Array(t.String(), { minItems: 1, maxItems: 4 })),
    };
    const pages = {
      ...hits,
      cursor,
      facetPreview: t.Optional(facetPreviewRequestSchema),
      emptyRecovery: t.Optional(t.Literal(false, { description: 'Omit supplemental recovery for an empty result.' })),
      emptyRecoveryActions: EmptyRecoveryActionsSchema,
    };
    const catalogue = t.Object(
      {
        ...pages,
        bookPreviewDay: t.Optional(
          t.Integer({
            minimum: 0,
            maximum: 100_000_000,
            description:
              'Books preview for a UTC day since 1970-01-01. Use only the Book type, one language, descriptions and up to 20 slots. Omit sort and repeat the same day with the cursor.',
          }),
        ),
        geo: t.Optional(geo),
        population: t.Optional(t.Object({ realm: t.String({ format: 'uuid' }) }, closed)),
        kindCursor: cursor,
      },
      closed,
    );
    const directoryId = t.Optional(
      t.String({
        format: 'uuid',
        pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
      }),
    );
    const discovery = t.Object(
      {
        ...pages,
        representation: t.Literal('discovery-v1'),
        kindPage: t.Optional(
          t.Object(
            { limit: t.Integer({ minimum: 1, maximum: 8 }), metadataOnly: t.Optional(t.Literal(true)), cursor },
            closed,
          ),
        ),
        kindCountLeaf: t.Optional(t.Integer({ minimum: 0 })),
        collectionDirectory: t.Optional(
          t.Object(
            {
              presentationKind: t.Optional(t.String({ minLength: 1, maxLength: 256 })),
              curator: directoryId,
              subject: directoryId,
              order: t.Union([t.Literal('recent'), t.Literal('popular')]),
            },
            closed,
          ),
        ),
        textField: t.Optional(t.Literal('credited_creator')),
        creditQualifiers: t.Optional(
          t.Array(
            t.Object(
              {
                property: t.String({ minLength: 1, maxLength: 256 }),
                value: t.String({ minLength: 1, maxLength: 256 }),
              },
              closed,
            ),
            { minItems: 1, maxItems: 4 },
          ),
        ),
      },
      closed,
    );
    const releases = {
      ...hits,
      representation: t.Literal('release-groups-v1'),
      filter: t.Any(),
      sort: t.Optional(t.Union([t.Literal('name'), t.Literal('relevance')])),
    };
    const groups = t.Object({ ...releases, cursor }, closed);
    const work = t.String({ format: 'uuid' });
    const children = t.Object({ ...releases, work, childCursor: cursor }, closed);
    const clusters = t.Object({ ...predicates, geo, geoClusters: geoScopedClusterRequestSchema }, closed);

    const events = t.Object(
      {
        representation: t.Literal('events-v1'),
        events: eventCriteriaSchema,
        text: predicates.text,
        languages: predicates.languages,
        filter: t.Optional(t.Object({ collection: t.Object({ id: t.String({ format: 'uuid' }) }, closed) }, closed)),
        limit: t.Optional(t.Integer({ minimum: 1, maximum: EVENT_LIMITS.page })),
        cursor,
      },
      closed,
    );
    const searchRequestSchema = t.Union([catalogue, discovery, groups, children, clusters, events]);

    // Check individual fields at ingress. Search and Geo grants must precede diagnostics about combinations.
    const fields = t.Object(
      {
        ...catalogue.properties,
        ...discovery.properties,
        representation: t.Optional(
          t.Union([discovery.properties.representation, releases.representation, events.properties.representation]),
        ),
        events: t.Optional(eventCriteriaSchema),
        work: t.Optional(work),
        childCursor: cursor,
        geoClusters: t.Optional(geoScopedClusterRequestSchema),
      },
      closed,
    );
    type SearchRequestFields = Static<typeof fields>;
    type Exclusive<T> = T extends unknown ? T & { [K in Exclude<keyof SearchRequestFields, keyof T>]?: never } : never;
    const searchRequestBody = t.Unsafe<Exclusive<Static<typeof searchRequestSchema>>>(fields);

    function checkSearchFields(input: SearchRequestFields) {
      const {
        representation,
        geoClusters,
        work,
        childCursor,
        cursor,
        kindCursor,
        kindPage,
        kindCountLeaf,
        population,
      } = input;
      function invalid(pointer: string): never {
        throw new ProblemError('invalid_request', { errors: [{ pointer, code: 'invalid_format' }] });
      }
      function unsupported(pointer: string): never {
        throw new ProblemError('unsupported_query', { errors: [{ pointer, code: 'unsupported' }] });
      }
      const keys = Object.keys(input);
      if (representation === 'events-v1') {
        if (!input.events) invalid('/events');
        for (const key of keys) if (!Object.hasOwn(events.properties, key)) unsupported('/' + key);
        return;
      }
      if (geoClusters === undefined) {
        if (
          kindPage?.metadataOnly &&
          (representation !== 'discovery-v1' ||
            keys.some((key) => !['representation', 'kindPage', 'languages'].includes(key)))
        )
          invalid('/kindPage/metadataOnly');
        if (representation === undefined && (kindPage !== undefined || kindCountLeaf !== undefined))
          invalid('/representation');
        if (representation === 'discovery-v1' && kindCursor !== undefined) invalid('/kindCursor');
        if (input.geo !== undefined && input.facetPreview !== undefined) unsupported('/facetPreview');
        if (input.geo !== undefined && input.emptyRecoveryActions !== undefined) unsupported('/emptyRecoveryActions');
        if (representation === 'release-groups-v1') {
          if (
            population !== undefined ||
            kindPage !== undefined ||
            kindCountLeaf !== undefined ||
            kindCursor !== undefined
          )
            unsupported('/representation');
          if (childCursor !== undefined && work === undefined) invalid('/work');
          if (work !== undefined && cursor !== undefined) invalid('/cursor');
          if (input.filter === undefined) unsupported('/filter');
          if (input.sort !== undefined && input.sort !== 'name' && input.sort !== 'relevance') unsupported('/sort');
        }
      }
      const mode =
        geoClusters !== undefined
          ? clusters
          : representation === 'discovery-v1'
            ? discovery
            : representation === 'release-groups-v1'
              ? work === undefined
                ? groups
                : children
              : catalogue;
      for (const key of keys) if (!Object.hasOwn(mode.properties, key)) unsupported('/' + key);
    }
    return { searchRequestBody, searchRequestSchema, checkSearchFields };
  });
}

export type SearchRequestFields = Parameters<ReturnType<typeof searchRequest>['checkSearchFields']>[0];
