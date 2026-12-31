import { expect, test } from 'bun:test';
import type { DriveRequest, DriveResponse } from '@rezics/operations/drive';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('an exact display allowance follows the current type and a reset cannot silently inherit a different default', async () => {
  const native = await postPublicationFixture();
  try {
    const { system, author } = native;
    const grant = (role: 'read' | 'admin') =>
      grantAccountActions(
        system.kernel,
        nativeOperator(system),
        { id: GLOBAL_CONTEXT, route: 0 },
        author.actor.accountId,
        ['drive:' + role, 'gate:drive_' + role],
      );
    async function call<K extends keyof DriveRequest>(op: K, body: DriveRequest[K], status = 200) {
      const reply = await native.call('POST', '/v1/drive/' + op, body);
      expect(reply.status, op + ' ' + JSON.stringify(reply.value)).toBe(status);
      return reply.value as DriveResponse[K];
    }
    const subjectType = 'schema:VideoGame';
    async function create(type: string) {
      const { subject } = await native.command('/v1/subjects', { type, labels: { en: 'North ' + type } });
      return subject.id as string;
    }
    const subjectId = await create(subjectType);
    const video = await create('rezics:VideoWork');
    const other = await create('wd:Q689445');
    const scope = { ownerKind: 'subject', ownerId: subjectId } as const;
    await grant('read');
    expect(await call('subjectCapacity', { subjectId: video })).toEqual({ subject: null });
    const initial = (await call('subjectCapacity', { subjectId })).subject!;
    expect(initial).toMatchObject({
      subjectId,
      subjectType,
      overridden: false,
      limitBytes: 1_000_000_000,
      usedBytes: 0,
    });
    expect(initial.purposes.map((entry) => entry.purpose)).toEqual(['cover', 'screenshot', 'trailer', 'gameplay']);
    await call('resources', { scope, category: 'wiki' }, 403);
    await call('subjectRules', { subjectType }, 403);
    await grant('admin');
    const { revision, ...settings } = await call('subjectRules', { subjectType });
    const write = {
      subjectId,
      subjectType,
      expectedRevision: revision,
      expectedDefaultRevision: revision,
      settings: { ...settings, limitBytes: 0 },
    } as const;
    await call('subjectPolicy', { ...write, subjectId: video }, 404);
    await call('subjectPolicy', { ...write, subjectId: other }, 404);
    await call(
      'subjectPolicy',
      { ...write, settings: { ...settings, purposes: Array(4).fill(settings.purposes[0]) } },
      400,
    );
    await call('subjectPolicy', write);
    await call('subjectPolicy', write, 409);
    const pinned = (await call('usage', { scope })).subject!;
    expect(pinned).toMatchObject({ subjectId, overridden: true, limitBytes: 0, defaultRevision: revision });
    const reset = { ...write, expectedRevision: pinned.revision, settings: null };
    await call('subjectPolicy', { ...write, subjectId: null, settings: { ...settings, limitBytes: 42 } });
    await call('subjectPolicy', reset, 409);
    const current = (await call('subjectCapacity', { subjectId })).subject!;
    expect(current.limitBytes).toBe(0);
    await call('subjectPolicy', { ...reset, expectedDefaultRevision: current.defaultRevision });
    expect((await call('subjectCapacity', { subjectId })).subject).toMatchObject({
      overridden: false,
      limitBytes: 42,
      revision: current.defaultRevision,
    });
    expect((await call('subjectCapacity', { subjectId: other })).subject).toMatchObject({
      subjectType: 'wd:Q689445',
      limitBytes: 1_000_000_000,
    });
    // Policy edits and reads should allocate no balance for an empty catalogue entry.
    expect(
      (await system.database.admin.query('SELECT 1 FROM content.file_subject_balance WHERE subject_id=$1', [subjectId]))
        .rowCount,
    ).toBe(0);
  } finally {
    await native.close();
  }
}, 180_000);
