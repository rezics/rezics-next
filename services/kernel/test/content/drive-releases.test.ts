import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { DRIVE_ACTIONS, type DriveRequest, type DriveResponse, type DriveVersion } from '@rezics/operations/drive';
import { maintainDrive } from '../../src/content/files/cleanup.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('Drive measures released versions once and fences the whole project when the same owner returns', async () => {
  const native = await postPublicationFixture();
  try {
    const { system, pool } = native;
    const owner = system.actors.author.actor.accountId;
    const partner = system.actors.other.actor.accountId;
    for (const account of [owner, partner]) {
      await grantAccountActions(
        system.kernel,
        nativeOperator(system),
        { id: GLOBAL_CONTEXT, route: 0 },
        account,
        DRIVE_ACTIONS.flatMap((action) => ['drive:' + action, 'gate:drive_' + action]),
      );
    }
    async function drive<K extends keyof DriveRequest>(op: K, input: DriveRequest[K], other = false) {
      const result = await native.call('POST', '/v1/drive/' + op, input, { other });
      expect(result.status, op + ' ' + JSON.stringify(result.value)).toBe(200);
      return result.value as DriveResponse[K];
    }
    for (const accountId of [owner, partner]) {
      const scope = { accountId, category: 'game', resourceId: null } as const;
      const rule = await drive('chargeRule', scope);
      await drive('chargePolicy', {
        ...scope,
        expectedRevision: rule.revision,
        expectedEffectiveRevision: rule.effectiveRevision,
        expectedInheritedRevision: rule.inheritedRevision,
        settings: {
          currentPercent: 100,
          historyPercent: accountId === owner ? 0 : 100,
          allowanceBytes: 0,
          releaseTarget: 'distribution',
          historyTarget: 'archive',
        },
      });
    }
    const project = await drive('folder', { name: 'Station', parentId: null, project: 'game' });
    const route = routeOf(project.id)!;
    const usage = async (other = false) =>
      (await drive('usage', {}, other)).items.find((item) => item.category === 'game');
    const pools = async () =>
      (
        await drive('usage', {
          scope: { ownerKind: 'platform', ownerId: '00000000-0000-0000-0000-000000000000' },
        })
      ).platformPools;
    async function limit(accountId: string, limitBytes: number) {
      const target = { accountId, category: 'game' } as const;
      const { revision, defaultRevision } = await drive('quotaRule', target);
      return drive('policy', {
        ...target,
        expectedRevision: revision,
        expectedDefaultRevision: defaultRevision,
        settings: { mode: 'enforce', limitBytes, limitFiles: null },
      });
    }
    async function upload(name: string, content: string, fileId?: string) {
      const data = Buffer.from(content);
      const sha256 = createHash('sha256').update(data).digest('hex');
      const existing = fileId ? await drive('get', { id: fileId }) : null;
      const { id } = await drive('begin', {
        name,
        parentId: project.id,
        bytes: data.length,
        sha256,
        ...(existing ? { replace: { id: existing.id, revision: existing.revision } } : {}),
      });
      await drive('append', { id, index: 0, sha256, base64: data.toString('base64') });
      return drive('complete', { id });
    }
    async function release(version: DriveVersion, label: string, other = false) {
      const { id } = await drive(
        'publish',
        {
          versionId: version.id,
          label,
          credit: 'Station',
          license: 'CC0-1.0',
          dependencies: [],
          anonymous: false,
          rightsConfirmed: true,
        },
        other,
      );
      await drive('review', { id, approve: true, sha256: version.sha256 }, !other);
      return id;
    }
    async function transfer(other: boolean) {
      const { id, revision } = await drive('get', { id: project.id }, other);
      const offer = await drive('transfer', { id, revision, recipientId: other ? owner : partner }, other);
      const accept = { id: offer.id, accept: true };
      if (!other) {
        // The recipient pays for private history and inherits no approved releases.
        await limit(partner, 13);
        expect((await native.call('POST', '/v1/drive/decide', accept, { other: true })).status).toBe(413);
        expect(await usage()).toMatchObject({ chargedBytes: 0, distributionBytes: 7 });
        await limit(partner, 14);
      }
      await drive('decide', accept, !other);
    }

    const a = await upload('station.pack', '12345');
    const b = await upload('extra.pack', '67');
    const first = await release(a, 'First');
    const mirror = await release(a, 'Mirror');
    expect(await usage()).toMatchObject({ usedBytes: 7, chargedBytes: 2, distributionBytes: 5, archiveBytes: 0 });
    expect(await pools()).toEqual({ distributionBytes: '5', archiveBytes: '0' });
    await drive('revoke', { id: first });
    expect(await usage()).toMatchObject({ chargedBytes: 2, distributionBytes: 5 });
    await limit(owner, 2);
    await drive('revoke', { id: mirror });
    expect(await usage()).toMatchObject({ chargedBytes: 7, distributionBytes: 0, warning: true });
    await limit(owner, 100);

    const retired = await release(a, 'Original');
    await upload('station.pack', '1234567', a.fileId);
    expect(await usage()).toMatchObject({ usedBytes: 14, chargedBytes: 9, distributionBytes: 0, archiveBytes: 5 });
    expect(await pools()).toEqual({ distributionBytes: '0', archiveBytes: '5' });
    await drive('removeVersion', { versionId: a.id });
    expect(await usage()).toMatchObject({ usedBytes: 9, chargedBytes: 9, archiveBytes: 0 });
    const path = '/v1/accounts/' + owner + '/trash';
    const trash = await native.call('GET', path);
    const ticket = trash.value.items.find((item: { kind: string }) => item.kind === 'drive_version').ticket;
    expect((await native.call('POST', path + '/' + ticket + '/restore', undefined)).status).toBe(200);
    expect(await usage()).toMatchObject({ usedBytes: 14, chargedBytes: 9, archiveBytes: 0 });
    const outgoing = await release(a, 'Restored');
    await drive('revoke', { id: retired });
    expect((await upload('station.pack', '12345', a.fileId)).id).toBe(a.id);
    expect(await usage()).toMatchObject({
      usedBytes: 14,
      chargedBytes: 2,
      distributionBytes: 5,
      archiveBytes: 0,
      reservedBytes: 0,
      physicalBytes: 19,
    });
    await maintainDrive(
      { pool, clock: () => new Date(Date.now() + 60_000) },
      { first_home: partitionOf(route), last_home: partitionOf(route) + 1 },
    );
    await release(b, 'Supplement');
    expect(await usage()).toMatchObject({ chargedBytes: 0, distributionBytes: 7, physicalBytes: 14 });
    await transfer(false);
    expect(await pools()).toEqual({ distributionBytes: '0', archiveBytes: '0' });
    expect(await usage(true)).toMatchObject({ usedBytes: 14, chargedBytes: 14, distributionBytes: 0, archiveBytes: 0 });
    await release(b, 'Partner', true);
    expect(await usage(true)).toMatchObject({ chargedBytes: 12, distributionBytes: 2 });
    await transfer(true);
    await release(a, 'Returned');
    await drive('revoke', { id: outgoing });
    expect(await usage()).toMatchObject({ chargedBytes: 2, distributionBytes: 5 });

    // Removing an untouched child must not deduct its stale releases from the new generation.
    const node = await drive('get', { id: b.fileId });
    await drive('trash', { id: node.id, revision: node.revision });
    expect(await usage()).toMatchObject({ usedBytes: 12, chargedBytes: 0, distributionBytes: 5 });
    const [trashed] = (await drive('list', { parentId: project.id, trash: true })).items;
    await drive('restore', { id: node.id, revision: trashed!.revision });
    expect(await usage()).toMatchObject({ usedBytes: 14, chargedBytes: 2, distributionBytes: 5, archiveBytes: 0 });
  } finally {
    await native.close();
  }
});
