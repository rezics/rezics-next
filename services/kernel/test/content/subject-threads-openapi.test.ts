import { expect, test } from 'bun:test';
import { committedOpenApi } from '../support/committed-openapi.ts';

test('Subject thread OpenAPI exposes the closed contextual card envelope', () => {
  const operation = committedOpenApi().paths['/v1/subjects/{id}/threads']?.get;
  expect(operation).toMatchObject({ operationId: 'subject_threads.list', 'x-action': 'subject:read' });
  for (const name of ['place', 'kind', 'q', 'ratingQuestionId', 'stars', 'reviewTotal']) {
    expect(operation?.parameters).toContainEqual(
      expect.objectContaining({ name, in: 'query', required: name === 'place' || name === 'kind' }),
    );
  }
  const schema = operation?.responses?.[200]?.content?.['application/json']?.schema;
  expect(schema).toMatchObject({
    additionalProperties: false,
    required: ['entry', 'threads', 'next', 'reactionsAsOf', 'context'],
    properties: {
      reviewQuery: { properties: { stars: { type: 'integer', minimum: 1, maximum: 5 } } },
      reviewTotal: { anyOf: [{ required: ['state', 'value'] }, { required: ['state'] }] },
      context: { additionalProperties: false, required: ['subject', 'place', 'kind'] },
      threads: {
        items: {
          additionalProperties: false,
          properties: {
            card: expect.anything(),
            reviewContext: expect.anything(),
            reactions: expect.anything(),
            viewerReaction: expect.anything(),
          },
        },
      },
    },
  });
  expect(Object.keys((schema as { properties: object }).properties).sort()).toEqual([
    'context',
    'entry',
    'next',
    'reactionsAsOf',
    'reviewQuery',
    'reviewTotal',
    'threads',
  ]);
});
