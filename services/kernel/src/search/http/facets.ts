import { memoizedValue } from '../../memoized.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { FILTER_LIMITS } from '@rezics/filter';
import type { TextNode } from '@rezics/search-text';
import { PlatformClosedError } from '../../access/gates/admission.ts';
import { classifyUnavailability } from '../../access/unavailable.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { problemObject } from '../../http/problem-schema.ts';
import { logInternalError, problemResponse } from '../../http/problem.ts';
import { LIST_CURSOR_BOUNDS } from '../../tokens/list-cursor.ts';
import type { FacetRequest } from '../facets.ts';

const object = { additionalProperties: false } as const;
// Validate recursive operands and the aggregate work limits in shared Search admission.
export const searchTextSchema = t.Union([
  t.String(),
  t.Unsafe<TextNode>({
    type: 'object',
    additionalProperties: true,
    required: ['kind'],
    properties: {
      kind: { enum: ['term', 'phrase', 'and', 'or', 'not'] },
      value: { type: 'string', maxLength: 512 },
      child: { type: 'object', additionalProperties: true },
      children: { type: 'array', minItems: 2, maxItems: 64, items: { type: 'object', additionalProperties: true } },
    },
    description:
      'A structured text expression. Leaves have a value, negation has a child, and conjunctions and disjunctions have children.',
  }),
]);
export function facetSchemas() {
  return memoizedValue(facetSchemas, () => {
    const facetQueryFields = {
      text: t.Optional(searchTextSchema),
      textField: t.Optional(t.Literal('credited_creator')),
      creditQualifiers: t.Optional(
        t.Array(
          t.Object(
            {
              property: t.String({ minLength: 1, maxLength: 256 }),
              value: t.String({ minLength: 1, maxLength: 256 }),
            },
            object,
          ),
          { minItems: 1, maxItems: 4 },
        ),
      ),
      filter: t.Optional(t.Any()),
      conditions: t.Optional(t.Any()),
      kinds: t.Optional(
        t.Array(t.String({ minLength: 1, maxLength: 128 }), { minItems: 1, maxItems: FILTER_LIMITS.in }),
      ),
      languages: t.Optional(t.Array(t.String(), { minItems: 1, maxItems: 8 })),
      scope: t.Optional(
        t.Object(
          { kind: t.Union([t.Literal('realm'), t.Literal('collection')]), id: t.String({ format: 'uuid' }) },
          object,
        ),
      ),
    };
    const facetRequestSchema = t.Object(
      {
        ...facetQueryFields,
        facets: t.Array(
          t.Object(
            {
              property: t.String(),
              size: t.Optional(t.Integer({ minimum: 1, maximum: 20 })),
              cursor: t.Optional(t.String({ maxLength: LIST_CURSOR_BOUNDS.search.maxTokenLength })),
            },
            object,
          ),
          { minItems: 1, maxItems: 8 },
        ),
      },
      object,
    );
    const facetPreviewRequestSchema = t.Object(
      {
        query: t.Object(facetQueryFields, object),
        properties: t.Array(t.String({ minLength: 1, maxLength: 256 }), {
          minItems: 1,
          maxItems: 9,
          uniqueItems: true,
        }),
        keepType: t.Boolean(),
        deferForCheckedBook: t.Optional(t.Literal(true)),
      },
      object,
    );

    const facetResponse = t.Object(
      {
        facets: t.Array(
          t.Object(
            {
              property: t.String(),
              next: t.Union([t.String(), t.Null()]),
              values: t.Array(
                t.Object(
                  {
                    value: t.String(),
                    labels: t.Record(t.String(), t.String()),
                  },
                  object,
                ),
              ),
            },
            object,
          ),
        ),
        as_of: t.String({ format: 'date-time' }),
      },
      object,
    );

    const facetPreviewProblemSchema = t.Object(
      {
        ...problemObject('internal_error').properties,
        type: t.String(),
        title: t.String(),
        status: t.Integer({ minimum: 400, maximum: 599 }),
        code: t.String(),
        retryable: t.Boolean(),
      },
      { additionalProperties: true },
    );
    const facetPreviewResponseSchema = t.Union([
      t.Object({ status: t.Literal(200), data: facetResponse }, object),
      t.Object(
        {
          status: facetPreviewProblemSchema.properties.status,
          error: facetPreviewProblemSchema,
          retryAfter: t.Optional(t.String()),
        },
        object,
      ),
    ]);
    return { facetRequestSchema, facetPreviewRequestSchema, facetResponse, facetPreviewResponseSchema };
  });
}

export type FacetPreviewResponse = Static<ReturnType<typeof facetSchemas>['facetPreviewResponseSchema']>;

type FacetPreviewRequest = Static<ReturnType<typeof facetSchemas>['facetPreviewRequestSchema']>;
type FacetApplicability = 'all' | 'partial' | 'none' | 'unknown';

export function selectFacetPreview(
  preview: FacetPreviewRequest,
  applicability: { type: FacetApplicability; statement: FacetApplicability },
): FacetRequest['facets'] {
  const properties = preview.properties
    .filter((property) => {
      const coverage = property === 'type' ? applicability.type : applicability.statement;
      return coverage === 'all' || coverage === 'partial';
    })
    .slice(0, 8);
  return (
    preview.keepType || properties.length < 2 ? properties : properties.filter((property) => property !== 'type')
  ).map((property) => ({ property, size: 10 }));
}

export async function facetPreviewProblem(error: unknown): Promise<FacetPreviewResponse> {
  const cause = error instanceof PlatformClosedError ? new ProblemError('platform_closed') : error;
  const context = { method: 'POST', id: Bun.randomUUIDv7(), action: 'subject:read', route: '/v1/subjects:facets' };
  const problem = problemResponse(cause, context);
  if (
    problem.status === 500 ||
    (problem.status === 503 &&
      (!(cause instanceof ProblemError) || cause.code === 'overloaded') &&
      classifyUnavailability(cause) !== 'deadline')
  ) {
    logInternalError({
      requestId: context.id,
      method: context.method,
      route: context.route,
      cause,
      ...(problem.status === 503 ? { event: 'dependency_unavailable' as const } : {}),
    });
  }
  const retryAfter = problem.headers.get('retry-after');
  return {
    status: problem.status,
    error: await problem.json(),
    ...(retryAfter === null ? {} : { retryAfter }),
  };
}
