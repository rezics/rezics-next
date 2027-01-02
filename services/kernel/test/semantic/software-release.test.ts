import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { HttpResponse, StatementInput, Subject } from '../../../../specs/semantic-driver.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  createReleasedDiscoveryFixture,
  discoveryKey,
  discoveryStatement,
  type CreatedSubject,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';

const applicationType = 'schema:SoftwareApplication';
const releaseType = 'rezics:SoftwareRelease';
const member = 'rezics:releaseOfSoftware';
const current = 'rezics:currentSoftwareRelease';
const version = 'schema:softwareVersion';
const license = 'rezics:softwareLicense';
const origin = 'https://drift-ledger.example';
let fixture: ReleasedDiscoveryFixture;

beforeAll(async () => {
  fixture = await createReleasedDiscoveryFixture({ version: 1 });
}, 180_000);
afterAll(async () => {
  await fixture?.close();
}, 180_000);

function body(response: HttpResponse, status: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body;
}

const snak = (id: string, content: StatementInput['value']['content']) => ({
  property: { id },
  value: { type: 'value' as const, content },
});
function cited(property: string, content: StatementInput['value']['content'], path: string): StatementInput {
  return {
    ...discoveryStatement(property, content),
    references: [{ parts: [snak('schema:url', `${origin}${path}`), snak('schema:version', `record:${path}`)] }],
  };
}

async function exact(subject: CreatedSubject) {
  return body(await fixture.read(subject, 'anonymous'), 200).subject as Subject;
}

async function incoming(target: CreatedSubject, property: string, type: string) {
  const params = new URLSearchParams({ property, type, language: 'en' });
  const page = body(await fixture.request('anonymous', 'GET', `/v1/subjects/${target.id}/links?${params}`), 200);
  return (page.links as { subject: string }[]).map((link) => link.subject);
}

test('normal candidate adoption publishes independent software licenses and re-designates the exact current release', async () => {
  const app = await fixture.createSubject(applicationType, 'Drift Ledger');
  const old = await fixture.createSubject(releaseType, 'Drift Ledger first release');
  const next = await fixture.createSubject(releaseType, 'Drift Ledger second release');
  await fixture.adopt(app, cited(license, 'Apache-2.0', '/license'));
  await fixture.adopt(old, cited(member, app.id, '/releases/one'));
  await fixture.adopt(old, cited(version, '2025.11-stable', '/releases/one'));
  const oldLicense = await fixture.adopt(old, cited(license, 'MIT', '/releases/one/license'));
  await fixture.adopt(next, cited(member, app.id, '/releases/two'));
  await fixture.adopt(next, cited(version, '2026.02+ledger.4', '/releases/two'));
  await fixture.adopt(next, cited(license, 'MPL-2.0', '/releases/two/license'));
  const designation = await fixture.adopt(app, cited(current, old.id, '/downloads/selected'));
  const proposal = body(
    await fixture.request(
      'editor',
      'POST',
      `/v1/subjects/${app.id}/candidates`,
      { statement: cited(current, next.id, '/downloads/selected-v2') },
      discoveryKey(),
    ),
    201,
  );
  const choice = proposal.candidate as string;
  body(
    await fixture.request(
      'acceptor',
      'POST',
      `/v1/subjects/${app.id}/candidates/${choice}:accept`,
      { context: GLOBAL_CONTEXT, expected_head: null },
      discoveryKey(),
    ),
    200,
  );
  expect((await exact(app)).statements[current]?.map((fact) => fact.value.content)).toEqual([old.id]);
  body(
    await fixture.request(
      'acceptor',
      'POST',
      `/v1/subjects/${app.id}:adopt`,
      {
        context: GLOBAL_CONTEXT,
        property: current,
        mode: 'replace',
        selection: [{ candidate: choice, rank: 'preferred' }],
        expected_head: designation.adoptionHead,
      },
      discoveryKey(),
    ),
    200,
  );
  const application = await exact(app);
  expect(application.statements[current]?.map((fact) => fact.value.content)).toEqual([next.id]);
  expect(application.statements[version]).toBeUndefined();

  const older = await exact(old);
  const newer = await exact(next);
  expect(older.statements[license]).toMatchObject([
    {
      id: oldLicense.candidate,
      value: { content: 'MIT' },
      references: [
        {
          parts: [
            snak('schema:url', `${origin}/releases/one/license`),
            snak('schema:version', 'record:/releases/one/license'),
          ],
        },
      ],
    },
  ]);
  expect(older.statements[license]?.[0]?.references[0]?.hash).toBeTruthy();
  expect(newer.statements[version]?.map((fact) => fact.value.content)).toEqual(['2026.02+ledger.4']);
  expect(newer.statements[license]?.map((fact) => fact.value.content)).toEqual(['MPL-2.0']);
  expect(application.statements[license]?.map((fact) => fact.value.content)).toEqual(['Apache-2.0']);

  await fixture.catchUp([app, old, next]);
  const query = new URLSearchParams({ property: member, type: releaseType, limit: '1', language: 'en' });
  const path = `/v1/subjects/${app.id}/links`;
  const page = body(await fixture.request('anonymous', 'GET', `${path}?${query}`), 200);
  expect(typeof page.next).toBe('string');
  query.set('cursor', page.next as string);
  const continuation = body(await fixture.request('anonymous', 'GET', `${path}?${query}`), 200);
  expect(continuation.next).toBeNull();
  type Link = { subject: string; assertion: { value: { content: string } } };
  const links = [...(page.links as Link[]), ...(continuation.links as Link[])];
  expect(links.map((link) => link.subject).sort()).toEqual([old.id, next.id].sort());
  expect(links.map((link) => link.assertion.value.content)).toEqual([app.id, app.id]);

  const sparse = await fixture.createSubject(releaseType, 'Separate sparse release');
  expect((await exact(sparse)).statements[license]).toBeUndefined();
  const wrongType = await fixture.createSubject('wd:Q20631656', 'Game release');
  const invalid = await fixture.request(
    'editor',
    'POST',
    `/v1/subjects/${app.id}/candidates`,
    { statement: cited(current, wrongType.id, '/wrong-type') },
    discoveryKey(),
  );
  expect(body(invalid, 400).errors).toContainEqual({ pointer: '/statement/value/content', code: 'out_of_range' });
  const noCitation = await fixture.request(
    'editor',
    'POST',
    `/v1/subjects/${sparse.id}/candidates`,
    { statement: snak(license, 'MIT') },
    discoveryKey(),
  );
  expect(body(noCitation, 400).errors).toContainEqual({ pointer: '/statement/references', code: 'required' });
}, 180_000);

test('correcting an application release replaces its parent while a compilation keeps both games', async () => {
  const wrong = await fixture.createSubject(applicationType, 'Harbour Tools');
  const app = await fixture.createSubject(applicationType, 'Harbour Tools Studio');
  const build = await fixture.createSubject(releaseType, 'Harbour Tools 1.2');
  const original = await fixture.adopt(build, cited(member, wrong.id, '/archive/1.2'));
  await fixture.catchUp([wrong, app, build]);
  expect(await incoming(wrong, member, releaseType)).toEqual([build.id]);

  await fixture.adopt(build, cited(member, app.id, '/studio/1.2'), original.adoptionHead);
  await fixture.catchUp([build]);
  expect((await exact(build)).statements[member]?.map((fact) => fact.value.content)).toEqual([app.id]);
  expect(await incoming(wrong, member, releaseType)).toEqual([]);
  expect(await incoming(app, member, releaseType)).toEqual([build.id]);

  const game = await fixture.createSubject('schema:VideoGame', 'Harbour One');
  const sequel = await fixture.createSubject('schema:VideoGame', 'Harbour Two');
  const compilation = await fixture.createSubject('wd:Q20631656', 'Harbour Collection');
  const work = 'schema:exampleOfWork';
  await fixture.adopt(compilation, cited(work, game.id, '/collection/one'));
  await fixture.adopt(compilation, cited(work, sequel.id, '/collection/two'));
  expect((await exact(compilation)).statements[work]?.map((fact) => fact.value.content).sort()).toEqual(
    [game.id, sequel.id].sort(),
  );
}, 180_000);

test('competing edition corrections share the compact parent head and publish only the winner', async () => {
  const property = 'schema:exampleOfWork';
  const old = await fixture.createSubject('schema:Book', 'First attributed work');
  const edition = await fixture.createSubject('bf:Instance', 'Corrected edition', {
    [property]: [cited(property, old.id, '/edition/first')],
  });
  const choices = [];
  for (const name of ['second', 'third']) {
    const work = await fixture.createSubject('schema:Book', name);
    const proposed = body(
      await fixture.request(
        'editor', 'POST', `/v1/subjects/${edition.id}/candidates`,
        { statement: cited(property, work.id, `/edition/${name}`) }, discoveryKey(),
      ),
      201,
    );
    const candidate = proposed.candidate as string;
    body(
      await fixture.request(
        'acceptor', 'POST', `/v1/subjects/${edition.id}/candidates/${candidate}:accept`,
        { context: GLOBAL_CONTEXT, expected_head: null }, discoveryKey(),
      ),
      200,
    );
    choices.push({ work, candidate });
  }
  const path = `/v1/subjects/${edition.id}/candidates?property=schema%3AexampleOfWork`;
  const listing = body(await fixture.request('editor', 'GET', path), 200);
  expect(listing.adoption).toMatchObject({ head: 1 });
  expect(listing.candidates).toHaveLength(3);
  body(await fixture.request('editor', 'GET', `${path}&target=${old.id}`), 400);
  await fixture.catchUp([old, edition, ...choices.map((choice) => choice.work)]);
  expect(await incoming(old, property, 'bf:Instance')).toEqual([edition.id]);
  const results = await Promise.all(
    choices.map(({ candidate }) =>
      fixture.request(
        'acceptor', 'POST', `/v1/subjects/${edition.id}:adopt`,
        {
          context: GLOBAL_CONTEXT, property, mode: 'replace',
          selection: [{ candidate, rank: 'normal' }], expected_head: 1,
        },
        discoveryKey(),
      ),
    ),
  );
  expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  const winner = results.findIndex((result) => result.status === 200);
  expect(results[1 - winner]!.body.code).toBe('stale_editorial_head');
  await fixture.catchUp([edition]);
  expect((await exact(edition)).statements[property]?.map((fact) => fact.value.content)).toEqual([
    choices[winner]!.work.id,
  ]);
  expect(await incoming(old, property, 'bf:Instance')).toEqual([]);
  expect(await incoming(choices[1 - winner]!.work, property, 'bf:Instance')).toEqual([]);
  expect(await incoming(choices[winner]!.work, property, 'bf:Instance')).toEqual([edition.id]);
}, 180_000);

test('a model release links back to a model and family even when the app has the same name', async () => {
  const family = await fixture.createSubject('rezics:AIModelFamily', 'Drift');
  const model = await fixture.createSubject('rezics:AIModel', 'Drift 2');
  const snapshot = await fixture.createSubject('rezics:AIModelRelease', 'Drift 2 February');
  const app = await fixture.createSubject(applicationType, 'Drift 2');
  const familyLink = 'rezics:modelInFamily';
  const releaseLink = 'rezics:releaseOfAIModel';
  const snapshotVersion = 'rezics:versionLabel';
  await fixture.adopt(model, cited(familyLink, family.id, '/models/drift-2'));
  await fixture.adopt(snapshot, cited(releaseLink, model.id, '/models/drift-2/feb'));
  await fixture.adopt(snapshot, cited(snapshotVersion, 'drift-2-2026-02', '/models/drift-2/feb'));

  const release = await exact(snapshot);
  expect(release.statements[snapshotVersion]?.map((fact) => fact.value.content)).toEqual(['drift-2-2026-02']);
  expect(release.statements[releaseLink]?.map((fact) => fact.value.content)).toEqual([model.id]);
  expect((await exact(model)).statements[familyLink]?.map((fact) => fact.value.content)).toEqual([family.id]);

  await fixture.catchUp([family, model, snapshot, app]);
  expect(await incoming(family, familyLink, 'rezics:AIModel')).toEqual([model.id]);
  expect(await incoming(model, releaseLink, 'rezics:AIModelRelease')).toEqual([snapshot.id]);

  const wrong = await fixture.request(
    'editor',
    'POST',
    `/v1/subjects/${snapshot.id}/candidates`,
    { statement: cited(releaseLink, app.id, '/apps/drift-2') },
    discoveryKey(),
  );
  expect(body(wrong, 400).errors).toContainEqual({ pointer: '/statement/value/content', code: 'out_of_range' });
}, 180_000);

test('a suite identifies a benchmark edition separately from the software implementing it', async () => {
  const type = 'rezics:Benchmark';
  const protocol = await fixture.createSubject(type, 'Harbor latency');
  const edition = await fixture.createSubject(type, 'Harbor latency 2');
  const suite = await fixture.createSubject(type, 'Harbor storage suite');
  const tool = await fixture.createSubject(releaseType, 'Harbor latency 2');
  const versionOf = 'rezics:versionOfBenchmark';
  const includes = 'rezics:includesBenchmark';
  const method = { language: 'en', text: 'Read the same block after each cache reset.' };
  await fixture.adopt(edition, cited(versionOf, protocol.id, '/latency/2'));
  await fixture.adopt(edition, cited('rezics:benchmarkMethod', method, '/latency/2/method'));
  await fixture.adopt(suite, { ...cited(includes, edition.id, '/suite'), qualifiers: [snak('schema:position', '1')] });

  expect((await exact(suite)).statements[includes]).toMatchObject([
    { value: { content: edition.id }, qualifiers: [snak('schema:position', '1')] },
  ]);
  expect((await exact(edition)).statements['rezics:benchmarkMethod']?.[0]?.value.content).toEqual(method);
  await fixture.catchUp([protocol, edition, suite, tool]);
  expect(await incoming(protocol, versionOf, type)).toEqual([edition.id]);
  expect(await incoming(edition, includes, type)).toEqual([suite.id]);

  const wrong = await fixture.request(
    'editor',
    'POST',
    `/v1/subjects/${suite.id}/candidates`,
    { statement: cited(includes, tool.id, '/suite') },
    discoveryKey(),
  );
  expect(body(wrong, 400).errors).toContainEqual({ pointer: '/statement/value/content', code: 'out_of_range' });
}, 180_000);
