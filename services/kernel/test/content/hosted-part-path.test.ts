import { expect, test } from 'bun:test';
import { HOSTED_DEPTH_LIMIT } from '../../src/content/contract/hosted-chapters-limits.ts';
import { type OrderedHostedPlacement } from '../../src/content/hosted-chapters-model.ts';
import { collectHostedPartPath } from '../../src/content/hosted-part-path.ts';

function part(occurrenceId: string, parentId: string | null): OrderedHostedPlacement {
  return { occurrenceId, parentId, position: 0, ordinal: 0, title: `Part ${occurrenceId}`, kind: 'part' };
}

function observed(placements: readonly OrderedHostedPlacement[]) {
  const byId = new Map(placements.map((placement) => [placement.occurrenceId, placement]));
  const calls: string[] = [];
  return {
    calls,
    read: async (id: string) => {
      calls.push(id);
      return byId.get(id) ?? null;
    },
  };
}

test('reads only the exact ancestors, once each, and returns an inclusive root-first path', async () => {
  const source = observed([
    part('leaf', 'middle'),
    part('root', null),
    part('middle', 'root'),
    part('sibling', 'root'),
  ]);
  expect(await collectHostedPartPath('leaf', source.read)).toEqual({
    state: 'available',
    parts: [
      { occurrenceId: 'root', parentId: null, title: 'Part root' },
      { occurrenceId: 'middle', parentId: 'root', title: 'Part middle' },
      { occurrenceId: 'leaf', parentId: 'middle', title: 'Part leaf' },
    ],
  });
  expect(source.calls).toEqual(['leaf', 'middle', 'root']);
});

test('retains absence separately from an invalid path and never emits partial titles or a chapter target', async () => {
  const absent = observed([part('leaf', 'missing')]);
  expect(await collectHostedPartPath('leaf', absent.read)).toEqual({ state: 'not-found' });

  const chapter: OrderedHostedPlacement = {
    occurrenceId: 'chapter',
    parentId: 'higher',
    position: 0,
    ordinal: 0,
    title: 'Not a part',
    kind: 'chapter',
    target: { threadId: 'thread', postId: 'post', revisionId: 'revision', sha256: 'digest' },
  };
  const invalid = observed([part('leaf', 'chapter'), chapter, part('higher', null)]);
  expect(await collectHostedPartPath('leaf', invalid.read)).toEqual({ state: 'unavailable' });
  expect(invalid.calls).toEqual(['leaf', 'chapter']);

  expect(await collectHostedPartPath('leaf', async () => part('unrelated', null))).toEqual({
    state: 'unavailable',
  });
});

test('stops on a cycle or a chain beyond Content depth without an additional lookup', async () => {
  const cycle = observed([part('leaf', 'middle'), part('middle', 'leaf')]);
  expect(await collectHostedPartPath('leaf', cycle.read)).toEqual({ state: 'unavailable' });
  expect(cycle.calls).toEqual(['leaf', 'middle']);

  const chainAtDepth = Array.from({ length: HOSTED_DEPTH_LIMIT }, (_, index) =>
    part(String(index), index + 1 === HOSTED_DEPTH_LIMIT ? null : String(index + 1)),
  );
  const deepest = observed(chainAtDepth);
  const complete = await collectHostedPartPath('0', deepest.read);
  expect(complete.state === 'available' && complete.parts.length).toBe(HOSTED_DEPTH_LIMIT);

  const overflowing = observed([
    ...chainAtDepth.slice(0, -1),
    part(String(HOSTED_DEPTH_LIMIT - 1), String(HOSTED_DEPTH_LIMIT)),
    part(String(HOSTED_DEPTH_LIMIT), null),
  ]);
  expect(await collectHostedPartPath('0', overflowing.read)).toEqual({ state: 'unavailable' });
  expect(overflowing.calls).toHaveLength(HOSTED_DEPTH_LIMIT);
});
