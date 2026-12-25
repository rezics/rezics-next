import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { SubjectLinksResponse, SubjectRead } from '@rezics/client';
import { subjectHref } from '../../src/subject/subject-href.ts';
import {
  currentSoftwareRelease,
  releaseOfSoftware,
  softwareApplicationType,
  softwareLicense,
  softwareReleaseType,
  softwareVersion,
} from '../../src/features/catalogue/software-releases/model.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';
import { preparePublicationWriters } from './web-publication-subjects.ts';

const context = '00000000-0000-8000-8000-000000000000';
const source = 'https://reed-census.example';
let stack: NativeWebStack;
let writer: string;

beforeAll(async () => {
  stack = await startNativeWebStack();
  ({ baseWriter: writer } = await preparePublicationWriters(stack.kernel, stack.authPersona, { subject: 'automated' }));
}, 800_000);
afterAll(async () => stack && stack.stop(), 180_000);

async function json<T>(response: Response, status: number): Promise<T> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return JSON.parse(text) as T;
}

function post(path: string, data: unknown) {
  return stack.kernel(
    path,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify(data),
    },
    writer,
  );
}

const value = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const cited = (id: string, content: string, path: string) => ({
  ...value(id, content),
  references: [{ parts: [value('schema:url', `${source}${path}`)] }],
});

async function create(type: string, label: string, facts: ReturnType<typeof cited>[] = []) {
  const { subject } = await json<SubjectRead>(
    await post('/v1/subjects', {
      type,
      labels: { en: label },
      statements: Object.groupBy(facts, (fact) => fact.property.id),
    }),
    201,
  );
  const href = subjectHref({ id: subject.id, label }, 'en').href;
  return { id: subject.id, href };
}

async function readPage(href: string) {
  const response = await stack.request(`${stack.web}${href}`, 'anonymous');
  const html = await response.text();
  expect(response.status, html.slice(0, 600)).toBe(200);
  return html;
}

test('anonymous application, history and exact release visits read the normal native write and the correct license', async () => {
  const app = await create(softwareApplicationType, 'Reed Census', [cited(softwareLicense, 'Apache-2.0', '/license')]);
  const old = await create(softwareReleaseType, 'Reed Census Willow', [
    cited(releaseOfSoftware, app.id, '/willow'),
    cited(softwareVersion, '1.13-willow', '/willow'),
    cited(softwareLicense, 'MIT', '/willow/license'),
  ]);
  const current = await create(softwareReleaseType, 'Reed Census Fen', [
    cited(releaseOfSoftware, app.id, '/fen'),
    cited(softwareVersion, '2.04-fen', '/fen'),
    cited(softwareLicense, 'MPL-2.0', '/fen/license'),
  ]);
  const archived = await create(softwareReleaseType, 'Reed Census Archive', [
    cited(releaseOfSoftware, app.id, '/archive'),
  ]);
  const appApi = `/v1/subjects/${app.id}`;
  const { candidate } = await json<{ candidate: string }>(
    await post(`${appApi}/candidates`, { statement: cited(currentSoftwareRelease, current.id, '/current') }),
    201,
  );
  await json(await post(`${appApi}/candidates/${candidate}:accept`, { context, expected_head: null }), 200);
  await json(
    await post(`${appApi}:adopt`, {
      context,
      property: currentSoftwareRelease,
      expected_head: null,
      mode: 'replace',
      selection: [{ candidate, rank: 'preferred' }],
    }),
    200,
  );

  const read = await json<SubjectRead>(await stack.kernel(appApi), 200);
  expect(read.subject.statements[currentSoftwareRelease]).toMatchObject([
    { id: candidate, value: { content: current.id } },
  ]);
  expect(read.related[current.id]?.type).toBe(softwareReleaseType);
  const query = new URLSearchParams({ property: releaseOfSoftware, type: softwareReleaseType, limit: '12' });
  const deadline = performance.now() + 30_000;
  for (;;) {
    const window = await json<SubjectLinksResponse>(await stack.kernel(`${appApi}/links?${query}`), 200);
    if (window.freshness.caught_up && window.links.length === 3) break;
    if (performance.now() >= deadline) throw new Error('The three written release memberships did not become readable');
    await Bun.sleep(100);
  }

  const overview = await readPage(app.href);
  expect(overview).toContain('data-slot="software-application-facts"');
  expect(overview).toContain(`href="${current.href}?via=${encodeURIComponent(app.href + '#subject-heading')}"`);
  expect(overview).toContain(`href="${app.href}/releases"`);
  expect(overview).toContain(`href="${source}/license"`);
  expect(overview).toContain('Apache-2.0');
  const history = await readPage(`${app.href}/releases`);
  const historyReturn = encodeURIComponent(app.href + '/releases?node=software-releases#software-releases');
  for (const release of [old, current, archived])
    expect(history).toContain(`href="${release.href}?via=${historyReturn}"`);

  const older = await readPage(old.href);
  expect(older).toContain('data-slot="software-release-facts"');
  expect(older).toContain(`href="${app.href}?via=${encodeURIComponent(old.href + '#subject-heading')}"`);
  expect(older).toContain('1.13-willow');
  expect(older).toContain('MIT');
  expect(older).toContain(`href="${source}/willow/license"`);
  expect(older).not.toContain('MPL-2.0');
  expect(older).not.toContain('Apache-2.0');
  const newer = await readPage(current.href);
  expect(newer).toContain('2.04-fen');
  expect(newer).toContain('MPL-2.0');
  expect(newer).toContain(`href="${source}/fen/license"`);
  const sparse = await readPage(archived.href);
  expect(sparse).toContain(`href="${app.href}?via=${encodeURIComponent(archived.href + '#subject-heading')}"`);
  expect(sparse).not.toContain('Apache-2.0');
  expect(sparse).not.toContain('/willow/license');
}, 120_000);

test('Gallery links to the identified trailer whose own page offers playback', async () => {
  const watch = 'https://www.youtube.com/watch?v=M7lc1UVf-VE';
  const film = await create('rezics:VideoWork', 'The Observatory trailer', [cited('rezics:watchUrl', watch, '/film')]);
  const trailer = {
    ...cited('rezics:galleryVideo', film.id, '/observatory/trailer'),
    qualifiers: [
      value('rezics:galleryVideoPurpose', 'trailer'),
      value('rezics:galleryCredit', 'Observatory Demo Team'),
      {
        property: { id: 'rezics:galleryCaption' },
        value: { type: 'value', content: { language: 'en', text: 'Observatory Signal trailer' } },
      },
    ],
  };
  const game = await create('schema:VideoGame', 'Observatory Signal', [trailer]);
  const read = await json<SubjectRead>(await stack.kernel(`/v1/subjects/${game.id}`), 200);
  expect(read.subject.statements['rezics:galleryVideo']).toMatchObject([
    {
      value: { type: 'value', content: film.id },
      qualifiers: expect.arrayContaining([
        {
          property: expect.objectContaining({ id: 'rezics:galleryVideoPurpose' }),
          value: { type: 'value', content: 'trailer' },
        },
      ]),
    },
  ]);
  const overview = await readPage(game.href);
  expect(overview).toContain(`href="${game.href}/gallery"`);
  const gallery = await readPage(`${game.href}/gallery`);
  expect(gallery).toContain('data-slot="gallery"');
  expect(gallery).toContain('Observatory Signal trailer');
  expect(gallery).toContain('Observatory Demo Team');
  expect(gallery).toContain(film.href + '?via=');
  expect(gallery).not.toContain(watch);
  expect(await readPage(film.href)).toContain(`href="${watch}"`);
}, 120_000);

test('the work requirements tab opens the exact release requirements and retains their citation', async () => {
  const byte = 'http://www.wikidata.org/entity/Q8799';
  const linux = await create('skos:Concept', 'Linux');
  const work = await create('schema:VideoGame', 'City of Lenses');
  const minimum = {
    ...cited('rezics:gameMinimumSystemRequirements', linux.id, '/lenses/requirements'),
    qualifiers: [
      {
        property: { id: 'rezics:gameRequirementMemory' },
        value: { type: 'value', content: { amount: '+8589934592', unit: byte } },
      },
    ],
  };
  const exact = await create('wd:Q20631656', 'City of Lenses Linux release', [
    cited('schema:exampleOfWork', work.id, '/lenses/linux'),
    cited('schema:gamePlatform', linux.id, '/lenses/linux'),
    minimum,
  ]);
  const query = new URLSearchParams({ property: 'schema:exampleOfWork', type: 'wd:Q20631656', limit: '12' });
  const deadline = performance.now() + 30_000;
  for (;;) {
    const window = await json<SubjectLinksResponse>(await stack.kernel(`/v1/subjects/${work.id}/links?${query}`), 200);
    if (window.freshness.caught_up && window.links.some((row) => row.subject === exact.id)) break;
    if (performance.now() >= deadline) throw new Error('The exact Game release membership did not become readable');
    await Bun.sleep(100);
  }
  const overview = await readPage(work.href);
  expect(overview).toContain(`href="${work.href}/requirements"`);
  const editions = await readPage(`${work.href}/requirements`);
  expect(editions).toContain(`${exact.href}/requirements`);
  expect(editions).toContain('City of Lenses Linux release');
  const requirements = await readPage(`${exact.href}/requirements`);
  expect(requirements).toContain('data-slot="game-release-requirements"');
  expect(requirements).toContain('8 GiB');
  expect(requirements).toContain(`${source}/lenses/requirements`);
}, 120_000);
