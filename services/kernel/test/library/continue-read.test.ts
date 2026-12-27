import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Value } from 'typebox/value';
import { continuePageSchema } from '../../src/library/adapters/continue-page.ts';
import { continuePosition, pendingAddresses } from '../../src/library/continue-position.ts';
import { mergeContinuePrefix } from '../../src/library/owner-index-continue.ts';
import { encodeListCursor } from '../../src/tokens/list-cursor.ts';

const source = resolve(import.meta.dir, '../../src');
const transpiler = new Bun.Transpiler({ loader: 'ts', target: 'bun' });

function runtimeImports(file: string): string[] {
  return transpiler.scanImports(readFileSync(resolve(source, file), 'utf8')).map(({ path }) => path);
}

const page = {
  subjects: [
    {
      subjectId: '018f2f4b-7c00-7000-8000-000000000001',
      state: null,
      lastActivityAt: '2026-10-31T00:00:00.000001Z',
      activeProgressSession: null,
    },
  ],
  next: null,
};
const header = {
  id: page.subjects[0]!.subjectId,
  type: 'schema:Book',
  types: ['schema:Book', 'schema:CreativeWork'],
  label: { value: 'A book', language: 'en' },
  creativeWork: true,
  cover: null,
};

test('a saturated alias range advances only through its last proven timestamp and terminal pair', () => {
  const lastActivityAt = page.subjects[0]!.lastActivityAt;
  const key = (subjectId: string, lane: number) => ({ lastActivityAt, subjectId, lane });
  const rows = [key('B', 0), key('F', 0), ...Array(3).fill(key('A', 1)), key('B', 2), key('D', 2)];
  expect(mergeContinuePrefix(rows, 3)).toEqual({
    candidates: [{ subjectId: 'A', lastActivityAt }],
    exhausted: false,
  });
  const next = mergeContinuePrefix([key('B', 0), key('C', 1), key('B', 2)], 3);
  expect(next.candidates.map((candidate) => candidate.subjectId)).toEqual(['B', 'C']);
  expect(next.exhausted).toBe(true);
});

test('a withheld suffix can carry 100 addresses within the HTTP cursor limit for this viewer only', async () => {
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32)]]) };
  const now = new Date('2026-12-27T00:00:00Z');
  const subjects = Array.from({ length: 100 }, (_, n) => ({
    subjectId: `018f2f4b-7c00-7000-8000-${String(n + 1).padStart(12, '0')}`,
  }));
  const binding = {
    route: 'GET /v1/libraryContinue',
    viewer: subjects[0]!.subjectId,
    query: { limit: 100, source: 'owner-active-state-session' },
  };
  const after = [
    'a'.repeat(64),
    '123',
    page.subjects[0]!.lastActivityAt,
    subjects[99]!.subjectId,
    pendingAddresses(subjects),
  ];
  const position = await encodeListCursor(tokens, binding, { epoch: 1, after }, now, { profile: 'search' });
  expect(position.length).toBeLessThanOrEqual(4096);
  const read = (viewer: string) => continuePosition(tokens, { ...binding, viewer }, position, now, 100);
  expect((await read(binding.viewer)).held).toEqual(subjects.map((row) => row.subjectId));
  await expect(read(subjects[1]!.subjectId)).rejects.toMatchObject({ code: 'invalid_cursor' });
});

test('Continue response keeps BASIC closed and permits only the nullable native FULL subject summary', () => {
  expect(Value.Check(continuePageSchema(), page)).toBe(true);
  expect(
    Value.Check(continuePageSchema(), {
      ...page,
      subjects: [{ ...page.subjects[0], subject: header }],
    }),
  ).toBe(true);
  expect(
    Value.Check(continuePageSchema(), {
      ...page,
      subjects: [{ ...page.subjects[0], subject: null }],
    }),
  ).toBe(true);
  expect(
    Value.Check(continuePageSchema(), {
      ...page,
      subjects: [{ ...page.subjects[0], subject: { ...header, privatePins: [] } }],
    }),
  ).toBe(false);
});

test('Continue and Feed transport contracts do not depend on route handlers for schemas', () => {
  expect(runtimeImports('library/continue-routes.ts')).not.toContain('./progress-routes.ts');
  expect(runtimeImports('content/feed-contract.ts')).not.toContain('../library/continue-routes.ts');
  expect(runtimeImports('library/transport-contract.ts')).not.toContain('./progress-routes.ts');
});
