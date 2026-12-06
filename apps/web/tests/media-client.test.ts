import { expect, spyOn, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { validVariant } from '../src/media/download.ts';
import { reserve } from '../src/media/reservation.ts';

const media = join(import.meta.dir, '..', 'src', 'media');

test('download syntax admits native small widths and the fixed ladder without granting a slot', () => {
  expect(validVariant('original')).toBe(true);
  for (const format of ['webp', 'avif']) {
    for (const width of [1, 9, 10, 99, 100, 160, 319, 320, 640, 960, 1280, 1920, 2560])
      expect(validVariant(`${format}-${width}`)).toBe(true);
    for (const width of [
      '0',
      '01',
      '0160',
      '-1',
      '+1',
      '1.5',
      '1e2',
      ' 160',
      '160 ',
      '160\n',
      '321',
      '639',
      '2561',
      '9999',
      '10000',
    ])
      expect(validVariant(`${format}-${width}`), `${format}-${width}`).toBe(false);
  }
  for (const variant of [
    'png-160',
    'WEBP-160',
    'original ',
    'original\n',
    'webp-%31',
    'webp-160%20',
    'webp-160%2f..',
    'webp-160/../original',
  ])
    expect(validVariant(variant), variant).toBe(false);
});

// The kernel client is the one authority for the media wire contract: the site keeps no copy of its paths or calls.
test('the media routes call the kernel only through its client', async () => {
  const sources = await Promise.all(
    readdirSync(media)
      .filter((name) => name.endsWith('.ts'))
      .map(async (name) => [name, await Bun.file(join(media, name)).text()] as const),
  );
  expect(sources.some(([, text]) => /from '@rezics\/client'/.test(text))).toBe(true);
  for (const [name, text] of sources) {
    expect(text, name).not.toMatch(/\bfetch\s*\(/);
    expect(text, name).not.toMatch(/\/v1\//);
  }
});

test('opening media sends the exact place and Subject through the same-origin reservation boundary', async () => {
  const origin = 'https://kernel.test';
  const key = '66666666-6666-4666-8666-666666666666';
  const scope = {
    placeId: '00000000-0000-8000-8000-000000000000',
    subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
    idempotencyKey: '77777777-7777-4777-8777-777777777777',
  };
  const media = {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000022',
    state: 'reserved',
    mediaType: 'image/png',
    byteCount: 4,
    containerId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
    sha256: null,
  };
  const forwarded: Request[] = [];
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    forwarded.push(new Request(input, init));
    return Response.json({ media }, { status: 201 });
  });
  const payload = { newThread: scope, purpose: 'post-image', mediaType: 'image/png', byteCount: 4 };
  const submit = (body: unknown) =>
    reserve(
      new Request('https://site.test/media', {
        method: 'POST',
        headers: {
          authorization: 'Bearer reader',
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(key),
        },
        body: JSON.stringify(body),
      }),
      { KERNEL_ORIGIN: origin } as Parameters<typeof reserve>[1],
    );
  try {
    const result = await submit(payload);
    expect(result.status).toBe(201);
    expect(await result.json()).toEqual({ media });
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]?.url).toBe(`${origin}/v1/media`);
    expect(forwarded[0]?.headers.get('authorization')).toBe('Bearer reader');
    expect(forwarded[0]?.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await forwarded[0]?.json()).toEqual(payload);
    const audienceId = '0192f3a0-6c1e-7b2a-9d4e-000000000024';
    const exact = { ...payload, newThread: { ...scope, audienceId } };
    expect((await submit(exact)).status).toBe(201);
    expect(await forwarded[1]?.json()).toEqual(exact);
    await expect(submit({ ...payload, newThread: { ...scope, audienceId: 'unknown' } })).rejects.toMatchObject({
      problem: { status: 400 },
    });
    await expect(
      submit({ ...payload, newThread: { audienceId, idempotencyKey: scope.idempotencyKey } }),
    ).rejects.toMatchObject({
      problem: { status: 400 },
    });
    await expect(submit({ ...payload, newThread: { ...scope, boardId: scope.subjectId } })).rejects.toMatchObject({
      problem: { status: 400 },
    });
    await expect(submit({ ...payload, containerId: media.containerId })).rejects.toMatchObject({
      problem: { status: 400 },
    });
    expect(forwarded).toHaveLength(2);
  } finally {
    fetch.mockRestore();
  }
});
