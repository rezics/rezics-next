import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

test('Video work posters override the bundled portrait frame', () => {
  for (const [id, type] of Object.entries(bundledRelease.types))
    expect(type.coverRatio, id).toBe(id === 'rezics:VideoWork' ? '16:9' : '5:7');
});
