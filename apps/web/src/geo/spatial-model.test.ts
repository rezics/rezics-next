import { expect, test } from 'bun:test';
import * as v from 'valibot';
import {
  annotationTarget,
  spatialAnnotationSearch,
  spatialAnnotationPage,
  type SpatialAnnotationSearch,
} from './spatial-model';

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000001';

test('annotation continuations belong to one frame, post or discussion opening', () => {
  const opening = { sourceKind: 'discussion', postId: id, cursor: 'next' } satisfies SpatialAnnotationSearch;
  expect(spatialAnnotationSearch(opening)).toEqual(opening);
  expect(spatialAnnotationSearch({ ...opening, frameId: id })).toEqual({});
  expect(spatialAnnotationSearch({ postId: id, cursor: 'next' })).toEqual({});
  expect(spatialAnnotationSearch({ frameId: id, cursor: 'x'.repeat(4097) })).toEqual({ frameId: id });
});

test('the page cannot substitute a missing revision or exceed the native disclosure window', () => {
  const item = {
    binding: { id, versionId: id },
    frame: { scope: 'private', definition: { kind: 'cartesian' } },
    anchor: { description: 'East stair, landing 3' },
    source: { kind: 'post', threadId: id, postId: id, revisionId: id, label: null },
  };
  const admitted = (items: unknown[]) => v.safeParse(spatialAnnotationPage, { items, next: null }).success;
  expect(admitted([item])).toBe(true);
  expect(admitted([{ ...item, source: { ...item.source, revisionId: undefined } }])).toBe(false);
  expect(admitted(Array(21).fill(item))).toBe(false);
});

test('a shared opening link selects the post, never the thread or a mismatched frame', () => {
  const origin = 'https://rezics.com';
  const thread = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
  const link = '/en/threads/' + thread;
  expect(annotationTarget(link + '?post=' + id + '#post-' + id, 'discussion', origin)).toBe(id);
  expect(annotationTarget('/en/posts/' + id + '/revisions/' + thread, 'post', origin)).toBe(id);
  expect(annotationTarget(link, 'discussion', origin)).toBeUndefined();
  expect(annotationTarget(link + '?post=' + id + '#post-' + thread, 'discussion', origin)).toBeUndefined();
  expect(annotationTarget('https://other.test' + link + '?post=' + id, 'post', origin)).toBeUndefined();
  expect(annotationTarget('/geo/annotations?frameId=' + id, 'post', origin)).toBeUndefined();
  expect(annotationTarget('/geo/annotations?frameId=' + id, 'frame', origin)).toBe(id);
});
