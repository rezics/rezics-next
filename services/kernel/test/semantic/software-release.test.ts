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
  for (const [target, property, type, expected] of [
    [family.id, familyLink, 'rezics:AIModel', model.id],
    [model.id, releaseLink, 'rezics:AIModelRelease', snapshot.id],
  ] as const) {
    const params = new URLSearchParams({ property, type, language: 'en' });
    const page = body(await fixture.request('anonymous', 'GET', `/v1/subjects/${target}/links?${params}`), 200);
    expect((page.links as { subject: string }[]).map((link) => link.subject)).toEqual([expected]);
  }

  const wrong = await fixture.request(
    'editor',
    'POST',
    `/v1/subjects/${snapshot.id}/candidates`,
    { statement: cited(releaseLink, app.id, '/apps/drift-2') },
    discoveryKey(),
  );
  expect(body(wrong, 400).errors).toContainEqual({ pointer: '/statement/value/content', code: 'out_of_range' });
}, 180_000);
