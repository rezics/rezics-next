import { expect, test } from 'bun:test';
import type { CommandTransaction } from '../../src/command/command.ts';
import { fundEnrollment, writeEnrollment } from '../../src/semantic/identity-scope-enrollment.ts';
import { nativeMemberCaptureBound } from '../../src/library/native-source-custody-bounds.ts';
import type { NativeSourceFrontier } from '../../src/library/native-source-custody.ts';
import {
  canOpenMemberCapture,
  captureMembers,
  memberCaptureLimit,
  memberEntry,
  memberFailure,
} from '../../src/semantic/identity-scope-member-page.ts';

test('a committed member page keeps its width and reserves the forward transfer before opening custody', async () => {
  const frontier: NativeSourceFrontier = {
    captureId: '00000000-0000-7000-8000-000000000003',
    driver: 'member',
    after: 'a',
    tie: '00000000-0000-7000-8000-000000000004',
    sessionId: null,
    version: 2,
    scanned: '198',
  };
  const limit = memberCaptureLimit(frontier);
  expect(limit).toBe(99);
  expect(memberCaptureLimit({ ...frontier, scanned: '2' })).toBe(1);
  expect(memberCaptureLimit({ ...frontier, scanned: '197' })).toBe(0);

  const page = nativeMemberCaptureBound(limit);
  const entry = (points: number) =>
    memberEntry(
      {
        reservationId: 'member-registration',
        remaining: {
          ...page,
          nativePoints: points,
          nativeRows: 8192,
          statements: 64,
          emptySeeks: 1024,
          bytes: 1048576,
        },
      },
      Date.now() + 5000,
      'register',
    )!;
  // The range fits after registration. Its consumer guards do not.
  const short = entry(page.nativePoints + 100);
  expect(short.available('nativePoints')).toBeGreaterThanOrEqual(page.nativePoints);
  expect(canOpenMemberCapture(short, limit)).toBe(false);

  const funded = entry(1024);
  expect(canOpenMemberCapture(funded, limit)).toBe(true);
  const before = funded.receipt().used;
  const lost = new Error('lost custody response');
  await expect(
    captureMembers(funded, limit, async () => {
      throw lost;
    }).catch(memberFailure(funded)),
  ).rejects.toMatchObject({
    work: {
      reservationId: 'member-registration',
      used: { candidateKeys: limit, nativeRows: before.nativeRows + page.nativeRows },
    },
  });
});

test('a funded enrollment prefix requires every original even when the directory terminal is shared', async () => {
  const work = (candidateKeys: number) =>
    memberEntry(
      {
        reservationId: 'enroll',
        remaining: {
          ...nativeMemberCaptureBound(99),
          candidateKeys,
          nativeRows: 8192,
          nativePoints: 1024,
          statements: 256,
          emptySeeks: 1024,
          bytes: 1048576,
        },
      },
      Date.now() + 5000,
      'register',
    )!;
  const smaller = work(2);
  expect(fundEnrollment(smaller, 5)).toBe(2);
  expect(fundEnrollment(smaller, 5)).toBe(0);
  expect(fundEnrollment(work(5), 1)).toBe(1);

  const id = (n: number) => `00000000-0000-7000-8000-00000000000${n}`;
  const address = { partition_no: 0, source_key: 'registration', scope_id: 'collection-source', registration: id(1) };
  const targets = [id(2), id(3)].map((original) => ({ original, home: 0, generation: id(4), group: id(5) }));
  const written = (...returned: number[]) =>
    writeEnrollment(
      {
        query: async () => ({ rowCount: returned.length, rows: returned.map((n) => ({ original: id(n) })) }),
      } as unknown as CommandTransaction,
      address,
      targets,
    );
  expect(await written(3, 2)).toBe(true);
  expect(await written(2)).toBe(false);
  expect(await written(2, 2)).toBe(false);
  expect(await written(2, 6)).toBe(false);
});
