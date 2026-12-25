import { expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import type { ZoneImagePurpose } from '@rezics/composition';
import sharp from 'sharp';
import { createImageJob } from '../../src/content/image-job.ts';
import { routeOf } from '../../src/route/route.ts';
import { createMediaStorage } from '../content/support/storage.ts';
import { createBody, page, resourceFixture } from './resource-fixture.ts';

test('Zone artwork and avatar are optional, scoped media with current reader access', async () => {
  const fixture = await resourceFixture({
    scopes: ['media:create', 'media:read_reservation', 'media:complete', 'media:read'],
    clientId: 'rezics-website',
  });
  const { storage, close } = createMediaStorage();
  try {
    await fixture.available();
    const base = createBody();
    const configuration = {
      ...base.configuration,
      scope: [],
      pages: [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: page('An illustrated Zone') }],
    };
    const input = { ...base, configuration, visibility: 'public' };
    const zone = await fixture.create(input);
    const other = await fixture.create(input);
    const url = `/v1/zones/${zone.id}`;
    const bitmap = Buffer.alloc(96 * 48 * 4);
    for (let pixel = 0; pixel < bitmap.length; pixel += 4) {
      bitmap[pixel] = 16;
      bitmap[pixel + 1] = 102;
      bitmap[pixel + 2] = 114;
      bitmap[pixel + 3] = pixel % 384 < 192 ? 255 : 0;
    }
    const bytes = await sharp(bitmap, { raw: { width: 96, height: 48, channels: 4 } })
      .png()
      .toBuffer();
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const upload = async (purpose: ZoneImagePurpose) => {
      const body = { purpose, sha256, byteCount: bytes.byteLength, mediaType: 'image/png' };
      const reservationRequestId = randomUUID();
      const result = await fixture.call('owner', 'POST', `${url}/media`, body, {
        'idempotency-key': JSON.stringify(reservationRequestId),
      });
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      const id = result.body.media.id as string;
      expect(routeOf(id)).toBe(routeOf(zone.id));
      await storage.put(`m/${id}/original`, bytes, { mediaType: 'image/png' });
      const completed = await fixture.call('owner', 'POST', `/v1/media/${id}:complete`, {
        containerId: zone.id,
        reservationRequestId,
        sha256,
        byteCount: bytes.byteLength,
      });
      expect(completed.status, JSON.stringify(completed.body)).toBe(200);
      const published = await createImageJob(fixture.db.pool, storage).process(id);
      expect(published.state).toBe('available');
      const variant = published.variants.find((item) => item.format === 'webp')!;
      const encoded = await storage.get(variant.key);
      expect(encoded).not.toBeNull();
      expect((await sharp(encoded!).metadata()).hasAlpha).toBe(true);
      return { id, variant: `webp-${variant.width}` };
    };
    const artwork = await upload('zone-header-artwork');
    const avatar = await upload('zone-avatar');
    const save = (id: string, revision: string, value: object) =>
      fixture.call(
        'owner',
        'PUT',
        `/v1/zones/${id}/configuration`,
        {
          configuration: { ...configuration, ...value },
          mounts: [],
        },
        fixture.conditional(revision),
      );
    const download = (id: string, variant: string) =>
      fixture.call('anonymous', 'GET', `/v1/media/${id}:authorizeDownload?variant=${variant}`);

    expect((await download(artwork.id, artwork.variant)).status).toBe(404);
    expect((await save(other.id, '1', { headerArtworkMediaId: artwork.id })).status).toBe(409);
    expect((await save(zone.id, '1', { avatarMediaId: artwork.id })).status).toBe(409);
    const saved = await save(zone.id, '1', { avatarMediaId: avatar.id, headerArtworkMediaId: artwork.id });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const exposed = await fixture.call('anonymous', 'GET', url);
    expect(exposed.status).toBe(200);
    expect(exposed.body.zone.avatar.id).toBe(avatar.id);
    expect(exposed.body.zone.headerArtwork.id).toBe(artwork.id);
    expect(exposed.body.zone).not.toHaveProperty('avatarMediaId');
    const reader = await fixture.read(zone.id, 'anonymous', { route: '' }, ['en']);
    expect(reader.status).toBe(200);
    expect(reader.body.zone).toEqual(exposed.body.zone);
    expect((await download(artwork.id, artwork.variant)).body.allowed).toBe(true);
    expect((await download(artwork.id, 'original')).status).toBe(404);

    const cleared = await save(zone.id, '2', { avatarMediaId: avatar.id });
    expect(cleared.status).toBe(200);
    expect(cleared.body.zone.avatar.id).toBe(avatar.id);
    expect(cleared.body.zone).not.toHaveProperty('headerArtwork');
    expect((await download(artwork.id, artwork.variant)).status).toBe(404);
    expect((await download(avatar.id, avatar.variant)).body.allowed).toBe(true);
    const hidden = await fixture.call(
      'owner',
      'POST',
      `${url}:publish`,
      { visibility: 'private' },
      fixture.conditional('3'),
    );
    expect(hidden.status).toBe(200);
    expect((await download(avatar.id, avatar.variant)).status).toBe(404);
  } finally {
    close();
    await fixture.close();
  }
}, 180_000);
