import { expect, test } from 'bun:test';
import subjects from '../../db/search/indices/subjects.json';
import image from '../../db/search/opensearch/image.json';
import {
  collectionTitleFormat,
  collectionTitleInstallation,
  observeTitleAnalyzer,
} from '../../src/search/collection-title-installation.ts';
import { collectionTitleKey, verifyCollectionTitleKey } from '../../src/search/collection-title-key.ts';
import { SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';

const build = '11111111-1111-4111-8111-111111111111';
const terminal = '22222222-2222-7222-8222-222222222222';
const release = { head: 1, digest: 'sha256:' + 'a'.repeat(64) };
const prefix = 'proof-';
const format = collectionTitleFormat(prefix, release);
const visible = (title: string | null, name: string | null) =>
  collectionTitleKey(format, build, terminal, { kind: 'visible', title }, name);

test('a normalization tie cannot substitute an input, key, terminal, build or publication', () => {
  const full = visible('Ｚ', 'z');
  expect(verifyCollectionTitleKey(format, build, full, 'Ｚ')).toBe('z');
  expect(() => verifyCollectionTitleKey(format, build, full, 'z')).toThrow(SearchUnavailableError);
  const swapped = { ...full, key: Buffer.from('sy') };
  expect(() => verifyCollectionTitleKey(format, build, swapped, 'Ｚ')).toThrow(SearchUnavailableError);
  const other = { ...full, terminal: terminal.slice(0, -1) + '3' };
  expect(() => verifyCollectionTitleKey(format, build, other, 'Ｚ')).toThrow(SearchUnavailableError);
  expect(() => verifyCollectionTitleKey(format, terminal, full, 'Ｚ')).toThrow(SearchUnavailableError);
  const next = collectionTitleFormat(prefix, { ...release, head: 2 });
  expect(() => verifyCollectionTitleKey(next, build, full, 'Ｚ')).toThrow(SearchUnavailableError);
  const installation = (indexUuid: string) => collectionTitleInstallation(prefix, { generation: 1, indexUuid }, release);
  expect(installation('first')).not.toBe(installation('replaced'));
});

test('missing-last keys distinguish visible absence, normalized overflow and withheld inputs', () => {
  const large = 'a'.repeat(513);
  const absent = visible(null, null);
  const overflow = visible(large, null);
  const withheld = collectionTitleKey(format, build, terminal, { kind: 'withheld' }, null);
  expect(absent.key).toEqual(overflow.key);
  expect(absent.key).toEqual(withheld.key);
  expect(verifyCollectionTitleKey(format, build, absent, null)).toBeNull();
  expect(verifyCollectionTitleKey(format, build, overflow, large)).toBeNull();
  expect(() => verifyCollectionTitleKey(format, build, overflow, null)).toThrow(SearchUnavailableError);
  expect(() => verifyCollectionTitleKey(format, build, withheld, null)).toThrow(SearchUnavailableError);
  expect(verifyCollectionTitleKey(format, build, visible('', ''), '')).toBe('');
  const zeroWidth = '\u200b';
  expect(verifyCollectionTitleKey(format, build, visible(zeroWidth, ''), zeroWidth)).toBe('');
  expect(() => verifyCollectionTitleKey(format, build, absent, '')).toThrow(SearchUnavailableError);
});

test('an unchanged UUID cannot admit a modified normalizer or a partial or mixed plugin inventory', async () => {
  const settings = { uuid: 'one', analysis: structuredClone(subjects.settings.analysis) };
  const entry = { settings: { index: settings }, mappings: subjects.mappings };
  const { version } = image;
  const first = { version, build_hash: 'ab68dd2', plugins: [{ name: 'analysis-icu', version }] };
  const second = structuredClone(first);
  const counts = { total: 2, successful: 2, failed: 0 };
  const inventory = { _nodes: counts, nodes: { first, second } };
  const search: OpenSearch = {
    async request<T>(_method: string, path: string) {
      const body = path === '/_nodes/plugins' ? inventory : { titles: entry };
      return { status: 200, body: body as T };
    },
    async bulk() {
      throw new Error('Unexpected bulk');
    },
  };
  const observe = () => observeTitleAnalyzer(search, 'titles', 'one');
  expect(await observe()).toMatch(/^[0-9a-f]{64}$/);
  counts.total++;
  await expect(observe()).rejects.toThrow(SearchUnavailableError);
  counts.total--;
  second.plugins[0]!.version = '3.10.0';
  await expect(observe()).rejects.toThrow(SearchUnavailableError);
  second.plugins[0]!.version = version;
  Object.assign(settings.analysis.normalizer.name_key, { filter: ['lowercase'] });
  await expect(observe()).rejects.toThrow(SearchUnavailableError);
});
