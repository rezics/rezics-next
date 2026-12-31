import { expect, test } from 'bun:test';
import { rezicsAgent } from '@rezics/client/agent';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ABOUT_POST } from '@rezics/definitions/about-post';
import { RELEASE_FORMAT, releaseDigest, type Release } from '@rezics/definitions/contract';

const subjectId = Bun.randomUUIDv7();
const release = 'sha256:' + 'a'.repeat(64);
const revision = 11;
const subject = { id: subjectId, type: 'schema:Person', context: PAGE_GLOBAL_CONTEXT, release, revision };

function host(...responses: unknown[]) {
  const requests: URL[] = [];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['subjects'],
    fetch: (async (input) => {
      requests.push(new URL(input instanceof Request ? input.url : String(input)));
      return Response.json(responses.shift());
    }) as typeof fetch,
  });
  return { agent, requests };
}

test('history reaches an exact decision without a proposal receipt and keeps its later reading separate', async () => {
  const cursor = 'before/+?=';
  const item = { revision: 7, kind: 'accept' };
  const change = {
    kind: 'decision',
    candidate: Bun.randomUUIDv7(),
    property: 'schema:translator',
    context: PAGE_GLOBAL_CONTEXT,
    head: 1,
    verdict: 'accept',
    reading: { decision: { head: 2, revision: 9, verdict: 'reject' }, selected: false, rank: null },
  };
  const detail = { subject: subjectId, revision: { ...item, release }, change };
  const { agent, requests } = host(
    { revisions: [], next: cursor },
    { revisions: [{ ...item, source: { external_id: 'undisclosed' }, release }], next: null },
    detail,
    { ...detail, revision: { ...item, revision: 9, release } },
  );
  const query = { subjectId, limit: 2 };
  expect(await agent.call('subject_history', query)).toEqual({ subjectId, items: [], nextCursor: cursor });
  expect(await agent.call('subject_history', { ...query, cursor })).toEqual({
    subjectId,
    items: [item],
    nextCursor: null,
  });
  const selected = { subjectId, revision: item.revision };
  expect(await agent.call('subject_revision', selected)).toEqual({ subjectId, ...item, release, change });
  await expect(agent.call('subject_revision', selected)).rejects.toThrow('unavailable');
  expect(requests[1]!.searchParams.get('cursor')).toBe(cursor);
  expect(requests.slice(2).map(({ pathname }) => pathname)).toEqual(
    Array(2).fill('/v1/subjects/' + subjectId + '/revisions/7'),
  );
});

test('incoming translator credits survive an empty page and are discarded if the person changes mid-read', async () => {
  const propertyId = 'schema:translator';
  const typeId = 'bf:Instance';
  const holder = Bun.randomUUIDv7();
  const statement = Bun.randomUUIDv7();
  const context = Bun.randomUUIDv7();
  const label = { value: '夜行列車', language: 'ja' };
  const input = { subjectId, context, propertyId, typeId, language: 'ja' };
  const person = { subject: { ...subject, context } };
  const edition = {
    subject: { ...subject, context, type: typeId, id: holder, labels: { ja: label.value }, descriptions: {} },
  };
  const assertion = {
    id: statement,
    property: { id: propertyId, data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: subjectId },
    qualifiers: [],
    references: [],
    rezics: { revision: 7, release },
  };
  const row = {
    subject: holder,
    statement,
    property: propertyId,
    type: typeId,
    summary: { id: holder, type: typeId, label },
    assertion,
  };
  const freshness = { consistency: 'eventual', target_seconds: 10, caught_up: true };
  const page = { links: [row], freshness, next: null };
  const cursor = 'raw/+?=';
  const { agent, requests } = host(
    person,
    { links: [], next: cursor, freshness: { ...freshness, caught_up: false } },
    person,
    person,
    page,
    person,
    edition,
    { relations: [{ statement: assertion }], next: null, freshness },
    edition,
    person,
    page,
    { subject: { ...subject, context, revision: revision + 1 } },
  );
  const first = await agent.call('subject_links', input);
  expect(first).toMatchObject({ revision, links: [], nextCursor: cursor, freshness: { caught_up: false } });
  const resume = { ...input, revision, cursor };
  expect(await agent.call('subject_links', resume)).toMatchObject({
    links: [{ subjectId: holder, propertyId, statementId: statement, label, evidence: { rezics: assertion.rezics } }],
    nextCursor: null,
    freshness,
  });
  const native = requests[4]!;
  expect(native.pathname).toBe(`/v1/subjects/${subjectId}/links`);
  expect(Object.fromEntries(native.searchParams)).toMatchObject({
    property: propertyId,
    type: typeId,
    language: 'ja',
    cursor,
    limit: '10',
  });
  expect(await agent.call('subject_inspect', { subjectId: holder, context, relation: propertyId })).toMatchObject({
    context,
    statements: [{ id: statement, rezics: assertion.rezics }],
  });
  expect(requests.every((url) => url.searchParams.get('context') === context)).toBe(true);
  await expect(agent.call('subject_links', resume)).rejects.toThrow('revision');
});

test('About continues inside the selected code block, excludes spoilers and checks placement again on every page', async () => {
  const postId = Bun.randomUUIDv7();
  const revisionId = Bun.randomUUIDv7();
  const threadId = Bun.randomUUIDv7();
  const candidate = Bun.randomUUIDv7();
  const source = `/posts/${postId}/revisions/${revisionId}`;
  const article = {
    id: candidate,
    property: { id: ABOUT_POST, data_type: 'monolingualtext' },
    rank: 'normal',
    value: { type: 'value', content: { language: 'ja', text: source } },
  };
  const english = {
    ...article,
    id: Bun.randomUUIDv7(),
    rank: 'preferred',
    value: { type: 'value', content: { language: 'en', text: `/posts/${postId}/revisions/${Bun.randomUUIDv7()}` } },
  };
  const placement = { subject: { ...subject, statements: { [ABOUT_POST]: [english, article] } } };
  const definitions = {
    digest: release,
    release: {
      types: { [subject.type]: { properties: [ABOUT_POST] } },
      properties: { [ABOUT_POST]: { datatype: 'monolingualtext', multivalued: true } },
    },
  };
  const start = 'a'.repeat(8191);
  const end = '🧭\n  return map';
  const body = {
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        { type: 'codeBlock', attrs: { id: 'sample', language: 'ts' }, content: [{ type: 'text', text: start + end }] },
        {
          type: 'paragraph',
          attrs: { id: 'note' },
          content: [
            { type: 'text', text: 'Visible' },
            { type: 'text', marks: [{ type: 'spoiler' }], text: 'hidden answer' },
          ],
        },
      ],
    },
  };
  const post = {
    id: postId,
    revisionId,
    threadId,
    availability: 'available',
    visibility: 'published',
    subjectIds: [subjectId],
    licence: 'CC-BY-4.0',
    sha256: 'b'.repeat(64),
    body,
    translation: { body: 'different translation' },
  };
  const thread = {
    id: threadId,
    availability: 'available',
    firstPost: { revisionId: Bun.randomUUIDv7(), body: 'new head' },
  };
  const read = [placement, definitions, { post }, { thread }];
  const { agent, requests } = host(
    ...read,
    placement,
    ...read,
    placement,
    ...read,
    { subject: { ...subject, statements: {} } },
    placement,
    definitions,
    { post: { ...post, availability: 'withheld', body: null } },
  );
  const first = (await agent.call('subject_about', { subjectId, locale: 'ja-JP' })) as { next: object };
  expect(first).toMatchObject({
    state: 'available',
    postId,
    revisionId,
    revision,
    release,
    source,
    candidate,
    language: 'ja',
    languages: ['en', 'ja'],
    blocks: [{ id: 'sample', type: 'codeBlock', language: 'ts', text: start }],
  });
  const last = await agent.call('subject_about', first.next);
  expect(last).toMatchObject({
    blocks: [
      { id: 'sample', offset: start.length, text: end },
      { id: 'note', text: 'Visible ' },
    ],
    next: null,
  });
  expect(JSON.stringify([first, last])).not.toMatch(/hidden answer|different translation|new head/);
  await expect(agent.call('subject_about', first.next)).rejects.toThrow('revision');
  expect(await agent.call('subject_about', first.next)).toMatchObject({ state: 'unavailable', next: null });
  const exact = requests.filter((url) => url.pathname.startsWith('/v1/posts/'));
  expect(exact.map((url) => url.pathname)).toEqual(Array(4).fill('/v1' + source));
});

test('a sparse graph hands off only its truncated branch with the original language, holder and revision', async () => {
  const anchor = { subject };
  const property = 'schema:translator';
  const cursor = 'in/+?=';
  const { agent, requests } = host(
    anchor,
    {
      nodes: [{ id: subjectId, type: subject.type, summary: { id: subjectId, type: subject.type, label: null } }],
      edges: [],
      truncated: [{ node: subjectId, direction: 'in', property, cursor }],
    },
    anchor,
    anchor,
    { links: [], next: null, freshness: { caught_up: false } },
    anchor,
  );
  const graph = (await agent.call('subject_graph', {
    subjectId,
    properties: [property],
    direction: 'both',
    language: 'ja',
  })) as { branches: { tool: string; input: object }[] };
  expect(graph.branches).toEqual([
    {
      tool: 'subject_links',
      input: { subjectId, language: 'ja', context: PAGE_GLOBAL_CONTEXT, revision, propertyId: property, cursor },
    },
  ]);
  const branch = graph.branches[0]!;
  expect(await agent.call(branch.tool, branch.input)).toMatchObject({
    links: [],
    next: null,
    freshness: { caught_up: false },
  });
  expect(Object.fromEntries(requests[4]!.searchParams)).toMatchObject({
    property,
    cursor,
    language: 'ja',
    context: PAGE_GLOBAL_CONTEXT,
  });
});

test('an inverse name is usable only at the exact release that defines it and only on the reading end', async () => {
  const property = 'schema:exampleOfWork';
  const inverse = 'schema:workExample';
  const holder = { iri: '', labels: {}, mappings: [], bases: [], facets: [] };
  const definitions: Release = {
    format: RELEASE_FORMAT,
    catalogue: { id: 'example', version: '1' },
    generator: { name: 'example', version: '1' },
    prefixes: {},
    types: {
      'bf:Instance': { ...holder, properties: [property] },
      'schema:Book': { ...holder, properties: [] },
    },
    properties: {
      [property]: {
        iri: '',
        labels: { en: 'Work' },
        mappings: [],
        targets: ['schema:Book'],
        qualifiers: [],
        datatype: 'wikibase-item',
        value: {},
        multivalued: false,
        relation: { group: 'derivation', inverse, inverseLabels: { en: 'Editions' } },
      },
    },
  };
  const digest = releaseDigest(definitions);
  const matching = { release: definitions, digest };
  const { agent } = host(matching, matching, {
    digest,
    release: { ...definitions, prefixes: { changed: 'urn:example:' } },
  });
  const query = { release: digest, typeId: 'schema:Book', propertyId: inverse, direction: 'inverse' };
  expect(await agent.call('subject_relation_meaning', query)).toMatchObject({
    state: 'admitted',
    property,
    inverse,
    sourceTypes: ['bf:Instance'],
    reader: { tool: 'subject_links', propertyId: property },
  });
  expect(await agent.call('subject_relation_meaning', { ...query, typeId: 'bf:Instance' })).toMatchObject({
    state: 'unsupported',
  });
  expect(await agent.call('subject_relation_meaning', query)).toMatchObject({
    state: 'unavailable',
    reason: 'stale-release',
  });
});

test('an incomplete ISBN match or a second possible Work cannot identify an Edition family', async () => {
  const work = Bun.randomUUIDv7();
  const property = 'schema:exampleOfWork';
  const entry = {
    id: Bun.randomUUIDv7(),
    property: { id: property, data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: work },
    qualifiers: [],
  };
  const { agent, requests } = host(
    { complete: false, editions: [{ id: subjectId, label: 'Winter' }] },
    {
      subject: {
        ...subject,
        type: 'bf:Instance',
        labels: { en: 'Winter' },
        resolution: {},
        relationCounts: {},
        statements: { [property]: [entry] },
      },
    },
    {
      freshness: { caught_up: true },
      next: 'another-work',
      relations: [{ target: work, statement: entry, summary: { id: work, type: 'schema:Book' } }],
    },
  );
  const lookup = (await agent.call('subject_isbn', { isbn: '9780000000002' })) as {
    items: { inspect: { tool: string; input: object } }[];
  };
  expect(lookup).toMatchObject({ state: 'incomplete' });
  const { tool, input } = lookup.items[0]!.inspect;
  expect(await agent.call(tool, input)).toMatchObject({
    selected: { subjectId, workState: 'unresolved', workId: null },
    items: [],
    next: null,
  });
  expect(requests).toHaveLength(3);
  expect(requests[2]!.searchParams.has('type')).toBeFalse();
});
