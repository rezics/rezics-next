import { expect, test } from 'bun:test';
import { AgentError, rezicsAgent } from '@rezics/client/agent';
import * as v from 'valibot';
import { comparisonHref } from '../src/features/catalogue/subject-comparison/address';
import { sourceObservationSelection } from '../src/features/catalogue/source-observation/contract';
import { parseGraphPublicVisit } from '../src/features/pages/graph-browser/public-address';
import { knowledgeExactHref } from '../src/knowledge/public-address';
import { planFile, planLimit } from '../src/library/collections/plan/contract';
import { publicCollectionDirectoryHref } from '../src/search/contracts/collection-directory';
import { searchUrlIntake } from '../src/search/search-input/intake';
import { catalogueCharacterBands } from '../src/search/search-request';

const left = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const right = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const locale = 'zh-Hans';
const webOrigin = 'https://web.test';
const agent = rezicsAgent({ topics: ['api'], webOrigin });
async function view(target: unknown) {
  return (await agent.call('rezics_view', { locale, target })) as { path: string; url: string; file?: unknown };
}

test('ordered comparison uses the configured Website even offline and cannot inherit a Kernel origin', async () => {
  const pair = { left, right, view: 'different' } as const;
  const target = { kind: 'compare', ...pair };
  const path = comparisonHref(locale, pair);
  expect(await view(target)).toMatchObject({ path, url: webOrigin + path });
  await expect(view({ ...target, right: left })).rejects.toThrow(AgentError);
  const unconfigured = rezicsAgent({ topics: ['api'], origin: 'https://kernel.test' });
  const local = await unconfigured.call('rezics_view', { locale, target });
  expect(local).toMatchObject({ path });
  expect(local).not.toHaveProperty('url');
  for (const webOrigin of ['http://remote.test', 'https://x@y.test', 'https://web.test/?token=value', 'file:///app'])
    expect(() => rezicsAgent({ topics: ['api'], webOrigin })).toThrow(AgentError);
});

test('the Web reader recovers the approved search scope, label order and resource languages separately', async () => {
  const languages = ['ja', 'en'];
  const resourceLanguages = ['fr', 'zh-Hant'];
  const typeId = 'bf:Instance';
  const url = new URL((await view({ kind: 'search', typeId, languages, resourceLanguages, sort: 'rating' })).url);
  expect(url.pathname).toBe('/zh-Hans/search');
  expect(searchUrlIntake(Object.fromEntries(url.searchParams), url.search)).toMatchObject({
    kind: 'ready',
    request: { type: typeId, languages, facets: { 'schema:inLanguage': resourceLanguages }, sort: 'rating' },
  });
});

test('exact evidence and collection addresses stay bound to the selected public identities', async () => {
  const digest = 'a'.repeat(64);
  const publication = { documentId: left, revisionId: right, publicationId: other, sourceSha256: digest };
  expect((await view({ kind: 'publication', ...publication })).path).toBe(
    knowledgeExactHref(locale, left, right, { sha256: digest, publicationId: other }),
  );
  const observation = { provider: 'vndb', digest };
  const sources = new URL((await view({ kind: 'sources', subjectId: left, observation })).url);
  expect(sourceObservationSelection(Object.fromEntries(sources.searchParams))).toEqual({ source: 'vndb', digest });
  const graph = new URL((await view({ kind: 'graph', subjectId: left, node: right, depth: 2 })).url);
  expect(parseGraphPublicVisit(graph.search, graph.hash, left, locale, graph.pathname)).toBeUndefined();
  expect(graph.searchParams.get('node')).toBe(right);
  expect((await view({ kind: 'lists', subjectId: left, order: 'popular' })).path).toBe(
    publicCollectionDirectoryHref(locale, { subject: left, order: 'popular' }),
  );
});

test('the public Book length search retains disjoint bands and rejects a change of eligibility', async () => {
  const target = { kind: 'search', typeId: 'schema:Book', characterBands: ['under-100k', '1m-plus'] };
  const url = new URL((await view(target)).url);
  const visit = searchUrlIntake(Object.fromEntries(url.searchParams), url.search);
  expect(visit.kind === 'ready' && catalogueCharacterBands(visit.request)).toEqual(target.characterBands);
  await expect(view({ ...target, typeId: 'bf:Instance' })).rejects.toThrow(AgentError);
  await expect(view({ ...target, sort: 'rating' })).rejects.toThrow(AgentError);
});

test('private entries accept no records, commands, transport, visits or arbitrary text', async () => {
  expect(await view({ kind: 'library_operation' })).toMatchObject({ path: '/zh-Hans/library' });
  for (const target of [
    { kind: 'library_operation', operationId: left },
    { kind: 'journal', memoId: left },
    { kind: 'read_next', confirm: true },
    { kind: 'studio', url: 'https://other.test' },
    { kind: 'collection', collectionId: left, cursor: 'opaque' },
    { kind: 'graph', subjectId: left, origin: 'https://other.test' },
    { kind: 'subject', subjectId: left + '/edit' },
    { kind: 'search', typeId: 'schema:Book', q: 'private title' },
    { kind: 'search', typeId: 'schema:Book', filter: 'private rule' },
    { kind: 'publication', documentId: left, revisionId: right, publicationId: other },
  ])
    await expect(view(target)).rejects.toThrow(AgentError);
});

test('Lists imports all ordered placements from a separate bounded file, including a repeat', async () => {
  const destination = { context: other, holderId: left, statement: right };
  const stop = { subjectId: left, destination };
  const alternate = { subjectId: left, destination: { ...destination, holderId: right, statement: other } };
  const plan = [stop, alternate, stop];
  const result = await view({ kind: 'reading_plan', plan });
  expect(result.url).toBe(webOrigin + '/zh-Hans/collections?view=plan');
  expect(v.parse(planFile, result.file).plan).toEqual(plan);
  for (const plan of [
    Array(planLimit + 1).fill(stop),
    [{ ...stop, note: 'private' }],
    [{ ...stop, destination: { ...destination, language: 'ja' } }],
  ])
    await expect(view({ kind: 'reading_plan', plan })).rejects.toThrow(AgentError);
});
