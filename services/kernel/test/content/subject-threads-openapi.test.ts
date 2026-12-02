import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const contract = JSON.parse(readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'));

test('Subject thread OpenAPI exposes the closed contextual card envelope', () => {
  const operation = contract.paths['/v1/subjects/{id}/threads'].get;
  const response = operation.responses['200'].content['application/json'].schema;
  const fields = response.properties;
  const entry = fields.threads.items;
  const context = fields.context;

  expect(operation.operationId).toBe('subject_threads.list');
  expect(response.additionalProperties).toBe(false);
  expect(response.required).toEqual(['entry', 'threads', 'next', 'reactionsAsOf', 'context']);
  expect(Object.keys(fields).sort()).toEqual([
    'context',
    'entry',
    'next',
    'reactionsAsOf',
    'reviewQuery',
    'reviewTotal',
    'threads',
  ]);
  expect(operation.parameters).toContainEqual(
    expect.objectContaining({ name: 'reviewTotal', in: 'query', required: false }),
  );
  expect(operation.parameters).toContainEqual(expect.objectContaining({ name: 'stars', in: 'query', required: false }));
  expect(fields.reviewQuery.properties.stars).toMatchObject({ type: 'integer', minimum: 1, maximum: 5 });
  expect(fields.reviewTotal.anyOf).toHaveLength(2);
  expect(fields.reviewTotal.anyOf[0].required).toEqual(['state', 'value']);
  expect(fields.reviewTotal.anyOf[1].required).toEqual(['state']);
  expect(context.additionalProperties).toBe(false);
  expect(context.required).toEqual(['subject', 'place', 'kind']);
  expect(entry.additionalProperties).toBe(false);
  expect(entry.properties).toHaveProperty('card');
  expect(entry.properties).toHaveProperty('reviewContext');
  expect(entry.properties).toHaveProperty('reactions');
  expect(entry.properties).toHaveProperty('viewerReaction');
});
