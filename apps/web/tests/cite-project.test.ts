import { expect, test } from 'bun:test';
import { checkRows, openProject, projectFile, type Row } from '../src/features/catalogue/cite/project';
import type { Source } from '../src/features/catalogue/cite/source';

const id = '0193b000-0000-7000-8000-000000000102';
const source: Source = {
  id,
  title: 'First printing',
  type: 'Edition',
  subjectType: 'bf:Instance',
  revision: 4,
  path: `/en/subjects/${id}`,
  sourcesHref: `/en/subjects/${id}/first-printing/sources`,
  details: 'Translator — Previous credit',
  missing: [],
  evidence: [],
};
const locations: Row[] = ['p. 10', 'p. 45'].map((location) => ({ id, revision: source.revision, location, source }));

test('two locations share one current disclosure, including same-revision withdrawal and identity mismatch', async () => {
  const reads: string[] = [];
  const fresh = await checkRows(
    locations,
    async (expected) => {
      reads.push(expected);
      return { ...source, details: '' };
    },
    new AbortController().signal,
  );
  expect(reads).toEqual([id]);
  expect(fresh.map((row) => [row.location, row.review, row.source?.details])).toEqual([
    ['p. 10', true, ''],
    ['p. 45', true, ''],
  ]);
  const reopened = await openProject(new File([projectFile(fresh, false)], 'review.json'));
  const rechecked = await checkRows(reopened.citations, async () => source, new AbortController().signal);
  expect(rechecked.map((row) => row.review)).toEqual([true, true]);
  const missing = await checkRows(
    fresh,
    async () => ({ ...source, id: '0193b000-0000-7000-8000-000000000103' }),
    new AbortController().signal,
  );
  expect(missing).toEqual(locations.map(({ location }) => ({ id, revision: 4, location, review: true })));
});

test('a project can carry locators but cannot supply bibliography text or introduce duplicate positions', async () => {
  const file = (data: string) => new File([data], 'references.json');
  const saved = await openProject(file(projectFile(locations, true)));
  expect(saved.citations).toEqual([
    { id, revision: 4, location: 'p. 10' },
    { id, revision: 4, location: 'p. 45' },
  ]);
  const injected = { ...saved, citations: [{ ...saved.citations[0], source }] };
  await expect(openProject(file(JSON.stringify(injected)))).rejects.toThrow();
  await expect(openProject(file(projectFile([locations[0]!, locations[0]!], false)))).rejects.toThrow();
});
