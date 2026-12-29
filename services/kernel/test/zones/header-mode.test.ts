import { expect, test } from 'bun:test';
import { createBody, page, resourceFixture } from './resource-fixture.ts';

test('saved navigation travels with each Zone through its public page reads', async () => {
  const fixture = await resourceFixture();
  try {
    await fixture.available();
    const base = createBody();
    const input = {
      ...base,
      configuration: {
        ...base.configuration,
        scope: [],
        pages: [
          { id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: page('A static home') },
          { id: '3e8fd36e-aad3-4049-9892-d22ba065c026', route: 'guide', document: page('A static guide') },
        ],
      },
      visibility: 'public',
    };
    const first = await fixture.call('owner', 'POST', '/v1/zones', input);
    const second = await fixture.call('owner', 'POST', '/v1/zones', input);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const id = first.body.zone.id;
    const path = `/v1/zones/${id}`;
    const configuration = { ...input.configuration, headerMode: 'auto-hide', sidebar: true };
    const saved = await fixture.call(
      'owner',
      'PUT',
      `${path}/configuration`,
      { configuration, mounts: [] },
      fixture.conditional('1'),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.zone.headerMode).toBe('auto-hide');
    expect((await fixture.configuration(id)).body.configuration).toEqual(configuration);

    const metadata = await fixture.call('anonymous', 'GET', path);
    expect(metadata.status).toBe(200);
    expect(metadata.body.zone.sidebar).toBe(true);
    expect(metadata.body.zone.headerMode).toBe('auto-hide');
    for (const route of ['', 'guide']) {
      const read = await fixture.read(id, 'anonymous', { route }, ['en']);
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(read.body.zone).toEqual(metadata.body.zone);
    }
    const other = await fixture.read(second.body.zone.id, 'anonymous', { route: 'guide' }, ['en']);
    expect(other.status).toBe(200);
    expect(other.body.zone).not.toHaveProperty('headerMode');
    expect(other.body.zone).not.toHaveProperty('sidebar');

    const invalid = await fixture.call(
      'owner',
      'PUT',
      `${path}/configuration`,
      { configuration: { ...configuration, headerMode: 'unknown' }, mounts: [] },
      fixture.conditional('2'),
    );
    expect(invalid.status).toBe(400);
    expect((await fixture.configuration(id)).body.configuration.headerMode).toBe('auto-hide');
  } finally {
    await fixture.close();
  }
}, 120_000);
