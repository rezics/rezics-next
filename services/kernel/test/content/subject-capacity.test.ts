import { expect, test } from 'bun:test';
import type { DriveRequest, DriveResponse } from '@rezics/operations/drive';
import { newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('display purposes compete for one game balance across genre corrections and policy changes', async () => {
  const native = await postPublicationFixture();
  try {
    const { pool, system, author } = native;
    const grant = (...actions: string[]) =>
      grantAccountActions(
        system.kernel,
        nativeOperator(system),
        { id: GLOBAL_CONTEXT, route: 0 },
        author.actor.accountId,
        actions,
      );
    async function call<K extends keyof DriveRequest>(op: K, body: DriveRequest[K], status = 200) {
      const reply = await native.call('POST', '/v1/drive/' + op, body);
      expect(reply.status, op + ' ' + JSON.stringify(reply.value)).toBe(status);
      return reply.value as DriveResponse[K];
    }
    const subjectType = 'schema:VideoGame';
    async function create(type: string, name: string, genres: string[] = []) {
      const { subject } = await native.command('/v1/subjects', {
        type,
        labels: { en: name },
        statements: genres.length
          ? {
              'schema:genre': genres.map((content) => ({
                property: { id: 'schema:genre' },
                value: { type: 'value', content },
              })),
            }
          : {},
      });
      return subject.id as string;
    }
    const novel = await create('skos:Concept', 'Visual novel');
    const rpg = await create('skos:Concept', 'Tactical RPG');
    const subjectId = await create(subjectType, 'North', [novel, rpg]);
    const other = await create(subjectType, 'South');
    const video = await create('rezics:VideoWork', 'North trailer');
    const software = await create('schema:SoftwareApplication', 'North editor');
    const gameRelease = await create('wd:Q20631656', 'North release');
    const appRelease = await create('rezics:SoftwareRelease', 'North editor release');
    const scope = { ownerKind: 'subject', ownerId: subjectId } as const;
    await grant('drive:read', 'gate:drive_read');
    for (const id of [novel, video, software, gameRelease, appRelease])
      expect(await call('subjectCapacity', { subjectId: id })).toEqual({ subject: null });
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
    await grant('drive:admin', 'gate:drive_admin', 'context:adopt');
    // Use the same settlement command as the two media triggers. No mock files or video encodes are needed.
    const route = routeOf(subjectId)!;
    function settle(purpose: 'screenshot' | 'trailer' | 'gameplay', bytes: number, id = newId(route)) {
      const image = purpose === 'screenshot';
      return pool.query(
        `SELECT content.set_file_usage($1,$2,$3,'subject',$4,$5,$3,$6,$7,$7,0,1,
           p_subject_type=>$8,p_purpose=>$9)`,
        [
          route,
          image ? 'image' : 'video',
          id,
          subjectId,
          image ? 'wiki' : 'video',
          author.actor.accountId,
          bytes,
          subjectType,
          purpose,
        ],
      );
    }
    for (let i = 0; i < 6; i++) await settle('screenshot', 20_000_000);
    const trailer = newId(route);
    await settle('trailer', 600_000_000, trailer);
    await settle('trailer', 600_000_000, trailer);
    // The next trailer fits the 900 MB trailer ceiling but would take the game to 1,020 MB.
    await expect(settle('trailer', 300_000_000)).rejects.toMatchObject({ code: 'RZ413' });
    expect((await call('subjectCapacity', { subjectId })).subject).toMatchObject({ usedBytes: 720_000_000 });
    const competing = await Promise.allSettled([settle('trailer', 200_000_000), settle('gameplay', 200_000_000)]);
    expect(competing.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(competing.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'RZ413' } });
    const charged = (await call('subjectCapacity', { subjectId })).subject!;
    expect(charged.usedBytes).toBe(920_000_000);
    expect(charged.purposes.reduce((sum, p) => sum + p.usedBytes, 0)).toBe(charged.usedBytes);
    expect(charged.purposes.reduce((sum, p) => sum + p.files, 0)).toBe(8);

    const { revision, ...settings } = await call('subjectRules', { subjectType });
    const write = {
      subjectId,
      subjectType,
      expectedRevision: revision,
      expectedDefaultRevision: revision,
      settings: { ...settings, limitBytes: 0 },
    } as const;
    await call('subjectPolicy', { ...write, subjectId: video }, 404);
    await call('subjectPolicy', { ...write, subjectId: software }, 404);
    await call(
      'subjectPolicy',
      { ...write, settings: { ...settings, purposes: Array(4).fill(settings.purposes[0]) } },
      400,
    );
    await call('subjectPolicy', write);
    await call('subjectPolicy', write, 409);
    const pinned = (await call('usage', { scope })).subject!;
    expect(pinned).toMatchObject({
      subjectId,
      overridden: true,
      limitBytes: 0,
      defaultRevision: revision,
      usedBytes: charged.usedBytes,
    });
    // A classification correction cannot transfer storage or reset this work's override.
    await native.command(
      `/v1/subjects/${subjectId}:adopt`,
      {
        context: GLOBAL_CONTEXT,
        property: 'schema:genre',
        target: novel,
        mode: 'replace',
        selection: [],
        expected_head: 1,
      },
      200,
    );
    expect((await call('subjectCapacity', { subjectId })).subject).toEqual(pinned);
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
      usedBytes: charged.usedBytes,
    });
    expect((await call('subjectCapacity', { subjectId: other })).subject).toMatchObject({
      subjectType,
      overridden: false,
      limitBytes: 42,
      revision: current.defaultRevision,
    });
    // Policy edits and reads should allocate no balance for an empty catalogue entry.
    const empty = await pool.query('SELECT 1 FROM content.file_subject_balance WHERE subject_id=$1', [other]);
    expect(empty.rowCount).toBe(0);
  } finally {
    await native.close();
  }
}, 180_000);
