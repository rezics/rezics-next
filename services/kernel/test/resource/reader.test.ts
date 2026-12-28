import { expect, test } from 'bun:test';
import type { CollectionTarget } from '@rezics/operations/resource';
import { createResourceReader, type ResourceReader } from '../../src/resource/reader.ts';

const viewer = { kind: 'anonymous' } as const;
const id = '00000000-0000-7000-8000-000000000001';
const post = { family: 'post', id } as const;
const thread = { family: 'thread', id } as const;

test('a mixed page preserves repeated occurrences, withheld slots and equal IDs in different families', async () => {
  const subject = { family: 'subject', id } as const;
  const collection = { family: 'subject', subjectOwner: 'library', id } as const;
  const conversation = { family: 'conversation', id: '00000000-0000-4000-8000-000000000001' } as const;
  const requested: CollectionTarget[] = [];
  const read: ResourceReader = async (_actor, targets) => {
    requested.push(...targets);
    return targets.map((target) =>
      target.subjectOwner === 'library'
        ? null
        : { ...target, title: target.family, ...(target.family === 'post' ? { threadId: thread.id } : {}) },
    );
  };
  const resolve = createResourceReader({ discussions: read, conversations: read, pages: read });
  const page = [post, collection, thread, post, subject, conversation, { ...conversation, id }];
  const rows = await resolve(viewer, page, 1000);
  expect(rows.map((row) => row?.title ?? null)).toEqual([
    'post',
    null,
    'thread',
    'post',
    'subject',
    'conversation',
    null,
  ]);
  expect(requested).toHaveLength(5);
  expect(requested.filter((target) => target.family === 'post')).toEqual([post]);
  await expect(resolve(viewer, Array(101).fill(post), 1000)).rejects.toThrow(RangeError);
  expect(requested).toHaveLength(5);
});

test('an owner returning a different resource cannot substitute its title for a requested target', async () => {
  const wrong: ResourceReader = async () => [{ ...thread, title: 'wrong family' }];
  const resolve = createResourceReader({ discussions: wrong, conversations: wrong, pages: wrong });
  await expect(resolve(viewer, [post], 1000)).rejects.toMatchObject({ code: 'dependency_unavailable' });
  const catalogue: ResourceReader = async () => [{ family: 'subject', id, title: 'wrong owner' }];
  const managed = createResourceReader({ discussions: wrong, conversations: wrong, pages: catalogue });
  await expect(managed(viewer, [{ family: 'subject', subjectOwner: 'library', id }], 1000)).rejects.toMatchObject({
    code: 'dependency_unavailable',
  });
});
