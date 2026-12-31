import { expect, test } from 'bun:test';
import { committedOpenApi } from '../support/committed-openapi.ts';

test('Subject thread OpenAPI exposes the closed contextual card envelope', () => {
  const operation = committedOpenApi().paths['/v1/subjects/{id}/threads']?.get;
  expect(operation).toMatchObject({ operationId: 'subject_threads.list', 'x-action': 'subject:read' });
  for (const name of [
    'place',
    'kind',
    'comments',
    'q',
    'reviewTagId',
    'ratingQuestionId',
    'stars',
    'sort',
    'following',
    'reviewTotal',
  ]) {
    expect(operation?.parameters).toContainEqual(
      expect.objectContaining({ name, in: 'query', required: name === 'place' || name === 'kind' }),
    );
  }
  const schema = operation?.responses?.[200]?.content?.['application/json']?.schema as {
    required: string[];
    properties: {
      context: { required: string[] };
      reviewTotal: { anyOf: { properties: { state: { const: string } }; required: string[] }[] };
    };
  };
  expect(schema.required.toSorted()).toEqual(['context', 'entry', 'next', 'reactionsAsOf', 'threads']);
  expect(schema.properties.context.required.toSorted()).toEqual(['kind', 'place', 'subject']);
  const variants = schema.properties.reviewTotal.anyOf;
  expect(variants).toHaveLength(2);
  const exact = variants.find((variant) => variant.properties.state.const === 'exact');
  const incomplete = variants.find((variant) => variant.properties.state.const === 'incomplete');
  expect(exact?.required.toSorted()).toEqual(['state', 'value']);
  expect(incomplete?.required).toEqual(['state']);
  expect(schema).toMatchObject({
    additionalProperties: false,
    properties: {
      reviewQuery: { properties: { stars: { type: 'integer', minimum: 1, maximum: 10 } } },
      context: { additionalProperties: false },
      threads: {
        items: {
          additionalProperties: false,
          properties: {
            card: expect.anything(),
            comment: { const: true },
            reviewContext: expect.anything(),
            reactions: expect.anything(),
            viewerReaction: expect.anything(),
          },
        },
      },
    },
  });
  expect(Object.keys(schema.properties).sort()).toEqual([
    'context',
    'entry',
    'following',
    'next',
    'reactionsAsOf',
    'reviewQuery',
    'reviewTags',
    'reviewTotal',
    'selectedReviewTagName',
    'sort',
    'threads',
  ]);
});
