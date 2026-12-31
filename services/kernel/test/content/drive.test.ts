import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { DRIVE_ACTIONS, DRIVE_CHUNK_BYTES, type DriveResponse } from '@rezics/operations/drive';
import { maintainDrive } from '../../src/content/files/cleanup.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');

test('Drive reserves once, pins release review and moves a complete game only after recipient capacity is available', async () => {
  const native = await postPublicationFixture();
  try {
    const { system, author } = native;
    const operator = nativeOperator(system);
    const owner = author.actor.accountId;
    const recipient = system.actors.other.actor.accountId;
    async function drive(op: string, body: unknown, status = 200, other = false, key?: string) {
      const result = await native.call('POST', '/v1/drive/' + op, body, {
        other,
        anonymous: op.startsWith('public/'),
        ...(key ? { key } : {}),
      });
      expect(result.status, op + ' ' + (result.status === status ? '' : JSON.stringify(result.value))).toBe(status);
      return result.value;
    }
    async function game(other = false) {
      const { items } = await drive('usage', {}, 200, other);
      return (items as DriveResponse['usage']['items']).find((item) => item.category === 'game');
    }
    await drive('list', {}, 403);
    for (const account of [owner, recipient]) {
      await grantAccountActions(
        system.kernel,
        operator,
        { id: GLOBAL_CONTEXT, route: 0 },
        account,
        DRIVE_ACTIONS.flatMap((action) => ['drive:' + action, 'gate:drive_' + action]),
      );
    }
    const root = await drive('folder', { name: 'North', parentId: null, project: 'game' });
    expect(await game()).toMatchObject({ resources: 1, files: 0, usedBytes: 0 });
    const a = Buffer.alloc(DRIVE_CHUNK_BYTES, 34);
    const b = Buffer.from('end');
    const bytes = a.length + b.length;
    const sha256 = digest(Buffer.concat([a, b]));
    const spec = { parentId: root.id, name: 'North.pack', bytes, sha256 };
    const policy = async (accountId: string | null, settings: DriveResponse['quotaRule']['effective'] | null) => {
      const target = { accountId, category: 'game' };
      const observed = await drive('quotaRule', target);
      return {
        ...target,
        expectedRevision: observed.revision,
        expectedDefaultRevision: observed.defaultRevision,
        settings,
      };
    };
    const limits = { limitBytes: bytes, limitFiles: 1, mode: 'enforce' } as const;
    const change = await policy(owner, limits);
    await drive('policy', change);
    await drive('policy', change, 409);
    const { id } = await drive('begin', spec);
    expect(await game()).toMatchObject({ files: 0, usedBytes: 0, reservedBytes: bytes, reservedFiles: 1 });
    await drive('begin', spec, 413);
    const part = (index: number, data: Buffer) => ({
      id,
      index,
      base64: data.toString('base64'),
      sha256: digest(data),
    });
    await drive('append', part(1, b), 409);
    const key = crypto.randomUUID();
    await drive('append', part(0, a), 200, false, key);
    await drive('append', part(0, a), 200, false, key);
    expect(await drive('status', { id })).toMatchObject({ nextIndex: 1 });
    await drive('append', part(1, Buffer.from('bad')), 409);
    await drive('append', part(1, b));
    const version = await drive('complete', { id });
    expect(await game()).toMatchObject({
      files: 1,
      resources: 1,
      usedBytes: bytes,
      physicalBytes: bytes,
      reservedBytes: 0,
    });
    const share = await drive('share', { versionId: id, recipientId: recipient });
    const point = { shareId: share.id, versionId: id, index: 1 };
    await drive('public/read', point, 404);
    expect(await drive('read', point, 200, true)).toMatchObject({ sha256: digest(b) });
    // Download access alone must never authorize server-side copying from a private version.
    const destination = { ...spec, parentId: null };
    const copy = await drive('begin', destination, 200, true);
    const source = { id: copy.id, sourceVersionId: version.id, index: 0 };
    await drive('append', source, 404, true);
    expect((await drive('status', { id: copy.id }, 200, true)).nextIndex).toBe(0);
    const release = await drive('publishAnonymous', {
      versionId: id,
      label: '1.0',
      credit: 'North team',
      license: 'CC0-1.0',
      dependencies: [],
      anonymous: true,
      rightsConfirmed: true,
    });
    const review = { id: release.id, sha256, approve: true };
    await drive('public/resolve', { id: release.id }, 404);
    await drive('review', review, 404);
    await drive('review', review, 200, true);
    expect(await drive('public/read', { ...point, shareId: release.id })).toMatchObject({ sha256: digest(b) });
    const offer = await drive('transfer', { id: root.id, revision: root.revision, recipientId: recipient });
    expect(offer).toMatchObject({ senderId: owner, transferBytes: bytes, transferFiles: 1 });
    await drive('begin', spec, 409);
    await drive('policy', await policy(recipient, { ...limits, limitBytes: 1 }));
    const accept = { id: offer.id, accept: true };
    await drive('decide', accept, 413, true);
    expect(await game()).toMatchObject({ resources: 1, usedBytes: bytes });
    const reset = await policy(recipient, null);
    await drive('policy', await policy(null, { ...limits, limitBytes: 1, mode: 'warn' }));
    await drive('policy', reset, 409);
    expect(await drive('quotaRule', { accountId: recipient, category: 'game' })).toMatchObject({
      overridden: true,
      effective: { mode: 'enforce' },
      inherited: { mode: 'warn' },
    });
    await drive('policy', await policy(recipient, null));
    await drive('decide', accept, 200, true);
    expect(await game()).toMatchObject({ files: 0, resources: 0, usedBytes: 0 });
    expect(await game(true)).toMatchObject({ warning: true, files: 1, resources: 1, usedBytes: bytes });
    await drive('get', { id: version.fileId }, 404);
    await drive('public/resolve', { id: release.id }, 404);
    await drive('resolve', { id: share.id }, 404, true);
    const received = await drive('get', { id: version.fileId }, 200, true);
    await drive('append', source, 200, true);
    // Explicitly reprice the recipient's project once. Later defaults affect only new projects.
    const setDefault = async (percent: number) => {
      const scope = { category: 'game', accountId: null, resourceId: null };
      const rule = await drive('chargeRule', scope);
      await drive('chargePolicy', {
        ...scope,
        expectedRevision: rule.revision,
        expectedEffectiveRevision: rule.effectiveRevision,
        expectedInheritedRevision: rule.inheritedRevision,
        settings: {
          currentPercent: percent,
          historyPercent: percent,
          allowanceBytes: 0,
          releaseTarget: 'owner',
          historyTarget: 'owner',
        },
      });
    };
    const target = { category: 'game', accountId: recipient, resourceId: root.id };
    const batchId = crypto.randomUUID();
    const reviewCharge = async (mode: 'apply' | 'undo') =>
      (await drive('chargeReview', { ...target, batchId, mode })).items[0];
    await setDefault(50);
    const applied = await reviewCharge('apply');
    await drive('reprice', { ...target, basis: applied.basis, quote: applied.quote });
    await setDefault(0);
    await drive('trash', { id: received.id, revision: received.revision }, 200, true);
    expect(await game(true)).toMatchObject({
      files: 0,
      resources: 1,
      usedBytes: 0,
      physicalBytes: bytes,
      reservedBytes: 0,
    });
    await drive('append', { ...source, index: 1 }, 404, true);
    const { items } = await drive('list', { parentId: root.id, trash: true }, 200, true);
    const restore = { id: received.id, revision: items[0].revision };
    await drive('policy', await policy(recipient, { ...limits, limitBytes: 1 }));
    await drive('restore', restore, 413, true);
    await drive('policy', await policy(recipient, null));
    await drive('restore', restore, 200, true);
    expect(await game(true)).toMatchObject({
      files: 1,
      resources: 1,
      usedBytes: bytes,
      chargedBytes: Math.ceil(bytes / 2),
      reservedBytes: 0,
    });
    const undo = await reviewCharge('undo');
    expect(undo).toMatchObject({ current: applied.proposed, proposed: applied.current });
    await drive('reprice', { ...target, basis: undo.basis, quote: undo.quote });
    expect((await game(true))?.chargedBytes).toBe(bytes);
    await drive('append', { ...source, index: 1 }, 200, true);
    const copied = await drive('complete', { id: copy.id }, 200, true);
    expect(copied.fileId).not.toBe(version.fileId);
    expect(copied).toMatchObject({ bytes, sha256 });
    const bySize = await drive('list', { sort: 'size', direction: 'desc' }, 200, true);
    expect(bySize.items[0].id).toBe(copied.fileId);
    expect((await drive('list', { sort: 'name', direction: 'asc' }, 200, true)).items[0].id).toBe(root.id);
    const recovered = await drive('get', { id: received.id }, 200, true);
    const replacement = await drive(
      'begin',
      { ...spec, bytes: b.length, sha256: digest(b), replace: { id: received.id, revision: recovered.revision } },
      200,
      true,
    );
    await drive('append', { ...part(0, b), id: replacement.id }, 200, true);
    await drive('complete', { id: replacement.id }, 200, true);
    const prior = await drive('share', { versionId: id, recipientId: owner }, 200, true);
    await drive('removeVersion', { versionId: id }, 200, true);
    await drive('read', { versionId: id, index: 1 }, 404, true);
    expect(await game(true)).toMatchObject({ usedBytes: b.length, physicalBytes: bytes + b.length, reservedBytes: 0 });
    await maintainDrive(
      { pool: system.database.pool, clock: () => new Date(Date.now() + 31 * 86400000) },
      { first_home: 0, last_home: 1 },
    );
    const base = '/v1/accounts/' + recipient + '/trash';
    const trash = await native.call('GET', base, undefined, { other: true });
    expect(trash.status).toBe(200);
    const ticket = trash.value.items.find((row: { kind: string }) => row.kind === 'drive_version').ticket;
    const preview = await native.call('GET', base + '/' + ticket, undefined, { other: true });
    expect(preview.status).toBe(200);
    expect(preview.value).toMatchObject({ title: spec.name, text: sha256 });
    expect((await native.call('POST', base + '/' + ticket + '/restore', undefined, { other: true })).status).toBe(200);
    expect((await drive('get', { id: received.id }, 200, true)).version.id).toBe(replacement.id);
    expect(await drive('read', { versionId: id, index: 1 }, 200, true)).toMatchObject({ sha256: digest(b) });
    await drive('resolve', { id: prior.id }, 404);
    expect((await drive('changes', { since: '0' }, 200, true)).items).toContainEqual(
      expect.objectContaining({ change: 'reset' }),
    );
  } finally {
    await native.close();
  }
});
