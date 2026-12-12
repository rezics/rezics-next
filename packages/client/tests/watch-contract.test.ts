import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const contract = JSON.parse(readFileSync(new URL('../../../contracts/openapi.json', import.meta.url), 'utf8'));
const inventory = contract.paths['/v1/accounts/{accountId}/watches'].get;
const schema = inventory.responses['200'].content['application/json'].schema;

test('published watch pages distinguish available kinds and retain only personal removal metadata when unavailable', () => {
  expect(schema.additionalProperties).toBe(false);
  expect(schema.required.slice().sort()).toEqual(['actions', 'items', 'next', 'viewer']);
  expect(schema.properties.items.maxItems).toBe(20);
  expect(schema.properties.next.maxLength).toBe(4096);
  expect(schema.properties.viewer.required.slice().sort()).toEqual(['accountId', 'state']);
  expect(schema.properties.viewer.properties.state.const).toBe('current');
  expect(schema.properties.actions.required).toEqual(['remove']);
  expect(schema.properties.actions.properties.remove.enum.slice().sort()).toEqual(['available', 'denied']);
  const variants = schema.properties.items.items.anyOf;
  expect(variants).toHaveLength(3);
  const available = [];
  const privateFields = ['command', 'createdAt', 'id', 'kind', 'revision', 'state'];
  for (const row of variants) {
    expect(row.additionalProperties).toBe(false);
    expect(row.properties.revision.minimum).toBe(1);
    expect(row.properties.createdAt.format).toBe('date-time');
    expect(row.properties.id.pattern).toBeString();
    expect(Object.keys(row.properties.command.properties).sort()).toEqual(['expectedRevision', 'kind', 'watchId']);
    if (row.properties.state.const === 'available') {
      available.push(row.properties.kind.const);
      expect(row.required).toEqual(expect.arrayContaining(['resourceId', 'title', 'place', 'command']));
    } else {
      expect(row.properties.state.const).toBe('unavailable');
      expect(row.properties.kind.enum.slice().sort()).toEqual(['publication', 'thread']);
      expect(Object.keys(row.properties).sort()).toEqual(privateFields);
      expect(row.required.slice().sort()).toEqual(privateFields);
    }
  }
  expect(available.sort()).toEqual(['publication', 'thread']);
});

test('published watch selection, removal and publication-place CAS inputs remain explicit', () => {
  const selection = inventory.parameters.find((parameter: any) => parameter.name === 'kind');
  expect(selection).toMatchObject({ in: 'query', required: true, schema: { enum: ['thread', 'publication'] } });
  const removal = contract.paths['/v1/accounts/{accountId}/watches/{watchId}'].delete;
  expect(removal.requestBody.content['application/json'].schema).toMatchObject({
    additionalProperties: false,
    required: ['expectedRevision'],
  });
  const place = contract.paths['/v1/publication-places/{placeId}/watch'];
  expect(place.get.parameters.find((parameter: any) => parameter.name === 'kind')).toMatchObject({
    in: 'query',
    required: true,
    schema: { enum: ['discussion', 'review'] },
  });
  const read = place.get.responses['200'].content['application/json'].schema;
  expect(read.required.toSorted()).toEqual(['accountId', 'actions', 'placeId', 'source', 'viewer']);
  expect(read.properties.viewer.required.toSorted()).toEqual(['revision', 'state', 'watching']);
  const update = place.put.requestBody.content['application/json'].schema;
  expect(update.additionalProperties).toBe(false);
  expect(update.required.toSorted()).toEqual(['expectedRevision', 'watching']);
});
