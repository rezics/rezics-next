import { expireTransferPage } from '../../src/content/files/object-worker.ts';
import { PARTITIONS, partitionOf, routeOf } from '../../src/route/route.ts';
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { MUSIC_CHUNK_BYTES, type MusicRequest } from '@rezics/operations/music';
import { inspectAudio } from '../../src/content/music/audio.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function silence(frames: number) {
  const wave = Buffer.alloc(44 + 2 * frames);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(48000, 24);
  wave.writeUInt32LE(96000, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(frames * 2, 40);
  return wave;
}

test('verification consumes split MPEG frames and rejects truncation, disguised formats and changed PCM samples', async () => {
  const frames = Buffer.alloc(417 + 418);
  frames.set([0xff, 0xfb, 0x90, 0], 0);
  frames.set([0xff, 0xfb, 0x92, 0], 417);
  const inspect = (bytes: Buffer, mediaType: 'audio/mpeg' | 'audio/wav', sha256 = hash(bytes)) =>
    inspectAudio(
      (async function* () {
        for (let offset = 0; offset < bytes.length; offset += 19) yield bytes.subarray(offset, offset + 19);
      })(),
      { byteCount: bytes.length, sha256, mediaType },
    );
  expect(await inspect(frames, 'audio/mpeg')).toEqual({ channels: 2, sampleRate: 44100, duration: 2304 / 44100 });
  await expect(inspect(frames.subarray(0, -1), 'audio/mpeg')).rejects.toThrow();
  await expect(inspect(frames, 'audio/wav')).rejects.toThrow();
  const wave = silence(500);
  const sha256 = hash(wave);
  wave[wave.length - 1] = 1;
  await expect(inspect(wave, 'audio/wav', sha256)).rejects.toThrow();
});

test('only the reviewed digest of a disclosed music version plays, with an owner withdrawal path after hiding', async () => {
  const native = await postPublicationFixture();
  try {
    const { system, author } = native;
    const operator = nativeOperator(system);
    const global = { id: GLOBAL_CONTEXT, route: 0 };
    const grant = (id: string, actions: string[]) => grantAccountActions(system.kernel, operator, global, id, actions);
    const reviewer = author.actor.accountId;
    const owner = system.actors.other.actor.accountId;
    await grant(reviewer, ['music:review', 'gate:music_review', 'music:view', 'gate:music_view', 'moderation:hide']);
    await grant(owner, ['music:upload', 'gate:music_upload', 'music:review', 'gate:music_review']);
    const { subject: recording } = await native.command('/v1/subjects', {
      type: 'schema:MusicRecording',
      labels: { en: 'Silent scene' },
    });
    const facts: Record<string, unknown> = {
      'rezics:assetKind': 'audio',
      'rezics:assetSubtype': 'music',
      'rezics:licenseName': 'CC-BY-4.0',
      'rezics:sourceRecording': recording.id,
      'rezics:loopStartFrame': { amount: '+0', unit: '1' },
      'rezics:loopEndFrame': { amount: '+48000', unit: '1' },
    };
    const { subject: version } = await native.command('/v1/subjects', {
      type: 'rezics:AssetVersion',
      labels: { en: 'Silent scene version' },
      statements: Object.fromEntries(
        Object.entries(facts).map(([id, content]) => [id, [{ property: { id }, value: { type: 'value', content } }]]),
      ),
    });
    async function music<K extends keyof MusicRequest>(
      op: K,
      body: MusicRequest[K],
      status = 200,
      other = false,
      key?: string,
    ) {
      const result = await native.call('POST', '/v1/music/' + op, body, { other, ...(key ? { key } : {}) });
      expect(result.status, JSON.stringify(result.value)).toBe(status);
      return result.value;
    }

    const wave = silence(200_000);
    const sha256 = hash(wave);
    const request: MusicRequest['create'] = {
      recordingId: recording.id,
      versionId: version.id,
      title: 'Silent scene',
      source: 'Original silent PCM',
      attribution: 'Test studio',
      license: 'CC-BY-4.0',
      byteCount: wave.length,
      mediaType: 'audio/wav',
      rightsConfirmed: true,
      sha256,
    };
    await music('create', { ...request, license: 'CC0-1.0' }, 404, true);
    await native.pool.query(
      "INSERT INTO content.file_policy_rule(account_id,category,mode,limit_files) VALUES ($1,'music','enforce',1)",
      [owner],
    );
    const usage = async () =>
      (
        await native.pool.query(
          `SELECT used_bytes::integer,reserved_bytes::integer,physical_bytes::integer,files::integer,reserved_files::integer
       FROM content.file_usage WHERE owner_kind='account' AND owner_id=$1 AND category='music'`,
          [owner],
        )
      ).rows[0];
    const { id } = await music('create', request, 200, true);
    await music('create', request, 413, true);
    expect(await usage()).toEqual({
      used_bytes: 0,
      reserved_bytes: wave.length,
      physical_bytes: 0,
      files: 0,
      reserved_files: 1,
    });
    const part = { id, index: 0, base64: wave.subarray(0, MUSIC_CHUNK_BYTES).toString('base64') };
    const key = crypto.randomUUID();
    await music('upload', part, 200, true, key);
    expect(await music('upload', part, 200, true, key)).toMatchObject({ nextIndex: 1 });
    expect((await usage()).physical_bytes).toBe(MUSIC_CHUNK_BYTES);
    await native.pool.query("UPDATE content.music_submission SET created_at=now()-interval '8 days' WHERE id=$1", [id]);
    const window = Math.floor(partitionOf(routeOf(owner)!) / (PARTITIONS / 32));
    const expire = () => expireTransferPage(native.pool, () => new Date(), window);
    await expire();
    await expire();
    expect(await usage()).toMatchObject({ physical_bytes: MUSIC_CHUNK_BYTES, reserved_files: 0, reserved_bytes: 0 });
    const path = '/v1/accounts/' + owner + '/trash';
    const pending = (await native.call('GET', path, undefined, { other: true })).value.items.filter(
      (item: { kind: string }) => item.kind === 'music_submission',
    );
    expect(pending).toHaveLength(1);
    const restore = () => native.call('POST', path + '/' + pending[0].ticket + '/restore', undefined, { other: true });
    await native.pool.query(
      "UPDATE content.file_policy_rule SET limit_files=0 WHERE category='music' AND account_id=$1",
      [owner],
    );
    expect((await restore()).status).toBe(413);
    await native.pool.query(
      "UPDATE content.file_policy_rule SET limit_files=1 WHERE category='music' AND account_id=$1",
      [owner],
    );
    expect((await restore()).status).toBe(200);
    await expire();
    expect(await usage()).toMatchObject({
      physical_bytes: MUSIC_CHUNK_BYTES,
      reserved_files: 1,
      reserved_bytes: wave.length,
    });
    await music('submit', { id }, 409, true);
    const last = { id, index: 1, base64: wave.subarray(MUSIC_CHUNK_BYTES).toString('base64') };
    await music('upload', last, 200, true);
    expect(await music('submit', { id }, 200, true)).toMatchObject({
      state: 'pending',
      sampleRate: 48000,
      channels: 1,
      loopMode: 'loop',
      loopEndFrame: 48000,
    });
    expect(await usage()).toEqual({
      used_bytes: wave.length,
      reserved_bytes: 0,
      physical_bytes: wave.length,
      files: 1,
      reserved_files: 0,
    });
    const point = { id, index: 1 };
    await music('read', point, 404);
    expect(await music('read', { ...point, preview: true })).toEqual({ index: 1, sha256, base64: last.base64 });
    const decision = { id, sha256, approve: true };
    await music('review', decision, 403, true);
    await music('review', { ...decision, sha256: '0'.repeat(64) }, 412);
    expect(await music('review', decision)).toMatchObject({ state: 'published' });
    await music('read', { ...point, preview: true }, 404);
    expect(await music('read', point)).toEqual({ index: 1, sha256, base64: last.base64 });
    const requestIds = { recordingIds: [recording.id], versionIds: [version.id] };
    expect(await music('resolve', requestIds)).toMatchObject({ items: [{ id, sha256 }] });

    const candidate = version.statements['rezics:sourceRecording'][0].id;
    await native.command(
      `/v1/subjects/${version.id}/candidates/${candidate}:hide`,
      { reason: 'Incorrect recording' },
      200,
    );
    expect(await music('resolve', requestIds)).toEqual({ items: [] });
    await music('read', point, 404);
    const withdrawal = crypto.randomUUID();
    for (let retry = 0; retry < 2; retry++)
      expect(await music('withdraw', { id }, 200, true, withdrawal)).toEqual({ id, state: 'trashed' });
    const remnants = await native.pool.query('SELECT 1 FROM content.music_chunk WHERE submission_id=$1 LIMIT 1', [id]);
    expect(remnants.rowCount).toBe(1);
    expect(await usage()).toEqual({
      used_bytes: 0,
      reserved_bytes: 0,
      physical_bytes: wave.length,
      files: 0,
      reserved_files: 0,
    });
    await music('read', point, 404);
    const item = (await native.call('GET', path, undefined, { other: true })).value.items.find(
      (row: { kind: string }) => row.kind === 'music_submission',
    );
    expect((await native.call('POST', path + '/' + item.ticket + '/restore', undefined, { other: true })).status).toBe(
      200,
    );
    expect(
      (await native.pool.query('SELECT state FROM content.music_submission WHERE id=$1', [id])).rows[0].state,
    ).toBe('pending');
    await music('read', point, 404);
    expect((await usage()).used_bytes).toBe(wave.length);
    expect(
      (await native.pool.query("SELECT 1 FROM content.file_object WHERE owner_id=$1 AND state='held'", [owner]))
        .rowCount,
    ).toBe(2);
    const traffic = (
      await native.pool.query(
        "SELECT sum(bytes)::integer AS n FROM content.file_traffic WHERE category='music' AND operation='download'",
      )
    ).rows[0]!;
    expect(traffic.n).toBe(2 * (wave.length - MUSIC_CHUNK_BYTES));
  } finally {
    await native.close();
  }
}, 180_000);
