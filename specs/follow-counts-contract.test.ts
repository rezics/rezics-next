import { expect, test } from 'bun:test';
import { FOLLOW_COUNTS_ROUTES } from './follow-counts-driver.ts';

test('published private follow counts expose only a safe count and the requested target', async () => {
  const { paths } = await Bun.file(new URL('../contracts/openapi.json', import.meta.url)).json();
  const count = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
  for (const kind of ['target', 'outgoing'] as const) {
    const path = FOLLOW_COUNTS_ROUTES[kind].replace(/:(\w+)/g, '{$1}');
    const schema = paths[path].get.responses['200'].content['application/json'].schema;
    const fields = kind === 'target' ? ['followerCount', 'targetId', 'targetType'] : ['followingCount'];
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties).sort()).toEqual(fields);
    expect(schema.required.slice().sort()).toEqual(fields);
    if (kind === 'target') {
      expect(schema.properties.followerCount).toMatchObject(count);
      expect(schema.properties.targetId.type).toBe('string');
      expect(schema.properties.targetType.enum.slice().sort()).toEqual(['collection', 'realm', 'subject']);
    } else {
      expect(schema.properties.followingCount).toMatchObject(count);
    }
  }
});
