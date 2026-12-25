import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { createBody, resourceFixture, type ResourceFixture } from './resource-fixture.ts';

let f: ResourceFixture;
beforeAll(async () => {
  f = await resourceFixture();
  await f.available();
}, 120_000);
afterAll(async () => {
  await f?.close();
});

test('a Books editor saves choices once, reloads the retained revision and cannot authorize a visitor by publishing', async () => {
  const zone = await f.create();
  const path = `/v1/zones/${zone.id}`;
  const settings = `${path}/configuration`;
  const input = createBody();
  const configuration = input.configuration;
  const entry = {
    id: 'recommendation',
    workId: newId(0x7111),
    note: { en: 'A private rationale.', ja: '推薦の理由。' },
  };
  const daily = { ...entry, day: '2028-02-29' };
  configuration.pages = [
    {
      id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
      route: '',
      document: {
        root: { props: {} },
        content: [
          { type: 'BookEditorial', props: { id: 'picks', section: 'featured', entries: [entry] } },
          { type: 'BookEditorial', props: { id: 'calendar', section: 'daily', entries: [daily] } },
        ],
      },
    },
  ];
  const save = (revision: string) =>
    f.call('owner', 'PUT', settings, { configuration, mounts: [] }, f.conditional(revision));
  const saved = await save(zone.revision);
  expect(saved.status).toBe(200);
  const revision = saved.body.zone.revision;
  expect(revision).not.toBe(zone.revision);
  expect((await f.configuration(zone.id)).body).toMatchObject({
    configuration,
    zone: { revision, visibility: 'private' },
  });
  expect((await f.raw(zone.id))?.release_digest).toMatch(/^sha256:[0-9a-f]{64}$/u);
  expect((await f.read(zone.id)).status).toBe(404);

  // A concurrent editor cannot remove the retained choice or add a second pick on that day.
  const retained = structuredClone(configuration);
  configuration.pages[0]!.document.content[0]!.props.entries = [];
  expect((await save(zone.revision)).status).toBe(412);
  configuration.pages[0]!.document.content[1]!.props.entries = [daily, { ...daily, id: 'second' }];
  expect((await save(revision)).status).toBe(400);
  expect((await f.configuration(zone.id)).body).toMatchObject({ configuration: retained, zone: { revision } });

  const published = await f.call(
    'owner',
    'POST',
    `${path}:publish`,
    { visibility: 'unlisted' },
    f.conditional(revision),
  );
  expect(published.status).toBe(200);
  expect((await f.configuration(zone.id)).body).toMatchObject({
    configuration: retained,
    zone: { revision: published.body.zone.revision, visibility: 'unlisted' },
  });
  for (const visitor of ['owner', 'anonymous'] as const) {
    const result = await f.read(zone.id, visitor);
    expect(result.status).toBe(403);
    expect(result.body.code).toBe('platform_closed');
    expect(result.body).not.toHaveProperty('document');
    expect(JSON.stringify(result.body)).not.toContain(entry.workId);
    expect(JSON.stringify(result.body)).not.toContain(entry.note.en);
  }
}, 120_000);
