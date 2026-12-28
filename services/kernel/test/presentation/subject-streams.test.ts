import { expect, test } from 'bun:test';
import {
  selectSubjectStream,
  projectCreditDirectory,
  projectSubjectStreams,
  subjectStreams,
  planReads,
  platformRegistry,
  resolveCatalogueSubjectView,
  type CompositionDocument,
} from '@rezics/composition';
import { bundledRelease } from '@rezics/definitions/bundled';
import { platformProfile } from '../../src/presentation/setup';

const subject = '018f0000-0000-7000-8000-00a000000001';
const profile = platformProfile();
function document(type: string, view: 'credits' | 'works' | 'contents') {
  return resolveCatalogueSubjectView(profile, bundledRelease, type, view)!.resolved.document;
}

test('shipped work and inverse credit views retain every released role and select one bounded native stream', () => {
  const roles = Object.entries(bundledRelease.properties)
    .filter(([, property]) => property.relation?.group === 'credit')
    .map(([id]) => id)
    .sort();
  for (const [type, view, direction] of [
    ['schema:Book', 'credits', 'forward'],
    ['schema:Person', 'works', 'inverse'],
    ['schema:Organization', 'works', 'inverse'],
    ['wd:Q20631656', 'credits', 'forward'],
  ] as const) {
    const doc = document(type, view);
    const entries = subjectStreams(doc, { subject });
    const expectedRoles =
      direction === 'forward' ? roles : roles.filter((id) => bundledRelease.properties[id]?.targets?.includes(type));
    expect(entries.map(({ property }) => property).sort()).toEqual(expectedRoles);
    expect(entries.every((entry) => entry.direction === direction)).toBe(true);
    const defaultSelection = selectSubjectStream(entries, undefined, undefined)!;
    expect(defaultSelection.selected).toBe(entries[0]!.node);
    for (const entry of entries) {
      const selection = selectSubjectStream(entries, entry.node, undefined)!;
      expect(selection.selected).toBe(entry.node);
      const plan = planReads(platformRegistry, doc, { subject, stream: selection.selected });
      expect(Object.keys(plan.reads)).toHaveLength(1);
      expect(plan.reads[plan.nodes[selection.selected!]!]).toMatchObject({
        kind: direction === 'inverse' ? 'links' : 'relations',
        id: subject,
        property: entry.property,
        limit: direction === 'forward' && entry.property === 'schema:contributor' ? 12 : 8,
      });
    }
    expect(selectSubjectStream(entries, undefined, entries.at(-1)!.node)?.selected).toBe(entries.at(-1)!.node);
    const last = entries.at(-1)!;
    expect(selectSubjectStream(entries, undefined, undefined, { [last.property]: 3 })?.selected).toBe(
      direction === 'forward' ? last.node : entries[0]!.node,
    );
  }
});

test('projected credits keep disclosed roles, sparse continuations and positive counts without spending a read per empty job', () => {
  const original = document('schema:Book', 'credits');
  const current = {
    statements: { 'schema:author': [{}], 'schema:director': [] },
    relationCounts: { 'schema:editor': 2 },
  };
  expect(projectCreditDirectory(original, undefined)).toBe(original);
  expect(projectCreditDirectory(original, { statements: {} }).content).toEqual([]);
  const projected = projectCreditDirectory(original, current, 'credit-schema-contributor');
  expect(projected.content.map(({ props }) => props.property)).toEqual([
    'schema:author',
    'schema:editor',
    'schema:contributor',
  ]);
  expect(Object.keys(planReads(platformRegistry, projected, { subject }).reads)).toHaveLength(3);
  const preview = { statements: { 'schema:contributor': [] } };
  const properties = ['schema:contributor'];
  const offered = projectSubjectStreams(original, { subject }, preview, properties);
  const role = { node: 'credit-schema-contributor', property: 'schema:contributor', direction: 'forward' };
  expect(offered.streams).toEqual({ entries: [role] });
  expect(planReads(platformRegistry, offered.document, { subject }).reads).toEqual({});
  // Twelve undisclosed slots can leave a visible thirteenth credit for a later page.
  for (const address of [{ stream: role.node }, { continuation: { node: role.node, cursor: 'after-twelve' } }]) {
    const context = { subject, ...address };
    const selected = projectSubjectStreams(original, context, preview, properties);
    expect(selected.streams?.selected).toBe(role.node);
    const reads = planReads(platformRegistry, selected.document, { ...context, stream: selected.streams?.selected });
    expect(Object.values(reads.reads)).toEqual([
      {
        kind: 'relations',
        id: subject,
        property: role.property,
        limit: 12,
        ...(address.continuation ? { cursor: address.continuation.cursor } : {}),
      },
    ]);
  }
  const inverse = document('schema:Person', 'works');
  expect(projectCreditDirectory(inverse, current)).toBe(inverse);
  for (const type of ['schema:SoftwareApplication', 'rezics:SoftwareRelease']) {
    const software = document(type, 'credits');
    const expected = bundledRelease.types[type]!.properties.filter(
      (key) => bundledRelease.properties[key]?.relation?.group === 'credit',
    );
    expect(
      subjectStreams(software, { subject })
        .map(({ property }) => property)
        .sort(),
    ).toEqual(expected.sort());
  }
});

test('the same Contents template plans parts for books and editions and also episodes for a TV season', () => {
  for (const type of ['schema:Book', 'bf:Instance']) {
    const book = document(type, 'contents');
    expect(subjectStreams(book, { subject }).map(({ property }) => property)).toEqual(['wdt:P361']);
    const { reads } = planReads(platformRegistry, book, { subject });
    expect(Object.values(reads).flatMap((read) => (read.kind === 'links' ? [read.property] : []))).toEqual([
      'wdt:P361',
    ]);
  }
  const doc = document('schema:TVSeason', 'contents');
  const entries = subjectStreams(doc, { subject });
  expect(entries.map(({ property }) => property)).toEqual(['wdt:P361', 'schema:isPartOf']);
  expect(selectSubjectStream(entries, undefined, undefined)?.selected).toBeUndefined();
  expect(selectSubjectStream(entries, 'episodes', undefined)?.selected).toBe('episodes');
  const before = structuredClone(doc);
  subjectStreams(doc, { subject });
  expect(doc).toEqual(before);
});

test('a nested native full stream is discovered once while a preview remains a shared subject read', () => {
  const doc: CompositionDocument = {
    root: { props: {} },
    content: [
      {
        type: 'Stack',
        props: {
          id: 'body',
          children: [
            { type: 'Credits', props: { id: 'preview', direction: 'forward', property: 'schema:director', limit: 4 } },
            {
              type: 'Credits',
              props: { id: 'directors', direction: 'forward', property: 'schema:director', limit: 8, paged: true },
            },
          ],
        },
      },
    ],
  };
  const entries = subjectStreams(doc, { subject });
  expect(entries).toEqual([{ node: 'directors', property: 'schema:director', direction: 'forward' }]);
  const plan = planReads(platformRegistry, doc, { subject });
  expect(plan.reads[plan.nodes.preview!]).toEqual({ kind: 'subject', id: subject });
  expect(selectSubjectStream([], undefined, undefined)).toBeUndefined();
});

test('native HTTP selection returns the exact qualified relation window and rejects foreign stream input', async () => {
  const { createSemanticDriver } = await import('../semantic/outcome-driver');
  const driver = await createSemanticDriver(undefined, { strictCleanup: true });
  const key = () => ({ 'Idempotency-Key': JSON.stringify(crypto.randomUUID()) });
  try {
    const context = await driver.request('editor', 'POST', '/v1/contexts', { labels: { en: 'Stream review' } }, key());
    expect(context.status, JSON.stringify(context.body)).toBe(201);
    const operator = await driver.fixtures.person('stream-operator');
    const automated = await driver.fixtures.verifiedAutomated('stream-reader', operator);
    const actor = await driver.fixtures.authenticatedAccount(automated);
    expect(actor.accountId).toBe(automated.accountId);
    expect(actor.accountId).not.toBe(operator.accountId);
    expect(await driver.fixtures.verifiedAutomated('stream-reader', operator)).toBe(automated);
    const person = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Person', labels: { en: 'Mira Quill' } },
      key(),
    );
    expect(person.status, JSON.stringify(person.body)).toBe(201);
    const personId = (person.body.subject as { id: string }).id;
    const statement = {
      property: { id: 'schema:director' },
      value: { type: 'value', content: personId },
      qualifiers: [
        { property: { id: 'wdt:P1932' }, value: { type: 'value', content: 'M. Lantern' } },
        { property: { id: 'schema:position' }, value: { type: 'value', content: '7' } },
      ],
      references: [
        {
          parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/credits' } }],
        },
      ],
    };
    const work = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:VideoGame', labels: { en: 'Lantern Voyage' }, statements: { 'schema:director': [statement] } },
      key(),
    );
    expect(work.status, JSON.stringify(work.body)).toBe(201);
    const id = (work.body.subject as { id: string }).id;
    const target = { subject: id, view: 'credits' };
    const initial = await driver.request('anonymous', 'POST', '/v1/pages:read', { target });
    expect(initial.status, JSON.stringify(initial.body)).toBe(200);
    const supported = new Set(bundledRelease.types['schema:VideoGame']!.properties);
    const entries = subjectStreams(document('schema:VideoGame', 'credits'), { subject: id }).filter(({ property }) =>
      supported.has(property),
    );
    expect(initial.body.streams).toEqual({ entries });
    expect((initial.body.document as CompositionDocument).content.map(({ props }) => props.id)).toEqual([
      'credit-schema-director',
    ]);
    const selected = await driver.request('editor', 'POST', '/v1/pages:read', {
      target,
      stream: 'credit-schema-director',
      languages: ['en'],
    });
    expect(selected.status, JSON.stringify(selected.body)).toBe(200);
    const agentPage = await driver.fixtures.send(automated, 'POST', '/v1/pages:read', {
      target,
      stream: 'credit-schema-director',
      languages: ['en'],
    });
    expect(agentPage.status, JSON.stringify(agentPage.body)).toBe(200);
    expect(agentPage.body.viewer).toMatchObject({ state: 'account', account: automated.accountId });
    const body = selected.body as unknown as {
      streams: { selected: string };
      document: CompositionDocument;
      reads: Record<
        string,
        {
          status: number;
          body: { relations?: { target: string; statement: { qualifiers: unknown[]; references: unknown[] } }[] };
        }
      >;
    };
    expect(body.streams.selected).toBe('credit-schema-director');
    expect(body.document.content.map(({ props }) => props.id)).toEqual(['credit-schema-director']);
    const plan = planReads(platformRegistry, body.document, { subject: id });
    const result = body.reads[plan.nodes['credit-schema-director']!]!;
    const agentResult = (agentPage.body.reads as typeof body.reads)[plan.nodes['credit-schema-director']!]!;
    expect(agentResult.status).toBe(200);
    expect(agentResult.body.relations).toEqual(result.body.relations);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body.relations).toHaveLength(1);
    expect(result.body.relations![0]!.target).toBe(personId);
    expect(result.body.relations![0]!.statement.qualifiers).toEqual([
      expect.objectContaining({
        property: expect.objectContaining({ id: 'wdt:P1932' }),
        value: statement.qualifiers[0]!.value,
      }),
      expect.objectContaining({
        property: expect.objectContaining({ id: 'schema:position' }),
        value: statement.qualifiers[1]!.value,
      }),
    ]);
    expect(result.body.relations![0]!.statement.references).toHaveLength(1);
    for (const [name, descriptor] of Object.entries(plan.reads))
      if (descriptor.kind === 'relations' && name !== plan.nodes['credit-schema-director'])
        expect(body.reads[name]?.status).toBe(204);
    for (const request of [
      { target, stream: 'not-a-released-node' },
      { target: { subject: id }, stream: 'credit-schema-director' },
      { target, stream: 'credit-schema-director', continuation: { node: 'credit-schema-author', cursor: 'opaque' } },
    ]) {
      const rejected = await driver.request('anonymous', 'POST', '/v1/pages:read', request);
      expect(rejected.status, JSON.stringify(rejected.body)).toBe(400);
      expect(rejected.body.code).toBe('invalid_request');
    }
  } finally {
    await driver.close();
  }
}, 120_000);
