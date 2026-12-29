import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import {
  gameDefinitions,
  gameId,
  gameSnak,
  gameStatement,
  gameSubjectMap,
  lanternVersion,
} from '../src/kernel/fixtures/game-showcase';
import { compareAssetVersions, readVersionComparison } from '../src/features/pages/asset-version-comparison-read';

const parent = gameId(400);
const older = gameSubjectMap.get(gameId(414))!;
const compare = (left = lanternVersion, right = older) =>
  compareAssetVersions(left, right, parent, gameDefinitions, 'en');

test('a selected version can compare a sibling without inheriting rights or displaying a file as a format', () => {
  const rows = compare()!;
  const row = (key: string) => rows.find((item) => item.property === key);
  expect(row('rezics:versionLabel')).toMatchObject({
    different: true,
    left: [{ text: '1.2' }],
    right: [{ text: '1.1' }],
  });
  expect(row('schema:encodingFormat')).toMatchObject({
    different: true,
    left: [{ text: 'glTF' }],
    right: [{ text: 'OBJ' }],
  });
  expect(row('rezics:meshCount')?.different).toBe(false);
  expect(row('rezics:triangleCount')).toMatchObject({
    different: true,
    left: [{ text: '30048', unit: '1' }],
    right: [{ text: '46080', unit: '1' }],
  });
  expect(row('schema:license')).toMatchObject({
    different: true,
    left: [{ href: 'https://creativecommons.org/licenses/by/4.0/' }],
    right: [],
  });
  expect(row('schema:contentUrl')).toBeUndefined();
  expect(JSON.stringify(rows)).not.toContain('lantern.gltf');
});

test('equal magnitudes keep exact decimals, bounds and units without floating-point rounding', () => {
  const a = structuredClone(lanternVersion);
  const b = structuredClone(older);
  const key = 'rezics:clipDuration';
  const unit = 'http://www.wikidata.org/entity/Q11574';
  const duration = (amount: string, extras: Record<string, string> = {}) =>
    gameStatement(key, { amount, unit, ...extras });
  a.statements[key] = [duration('+1.00000000000000001')];
  b.statements[key] = [duration('+1.000000000000000010')];
  const row = () => compare(a, b)!.find((item) => item.property === key)!;
  expect(row().different).toBe(false);
  expect(row().left).toEqual([{ text: '1.00000000000000001 s', unit }]);
  b.statements[key] = [duration('+1.00000000000000002')];
  expect(row().different).toBe(true);
  b.statements[key] = [duration('+1.00000000000000001', { lowerBound: '+1' })];
  expect(row().different).toBe(true);
  b.statements[key] = [duration('+1.00000000000000001', { unit: '1' })];
  expect(row().right).toEqual([]);
});

test('unrelated, withdrawn, hidden and stale evidence cannot populate a comparison', () => {
  const other = structuredClone(older);
  const a = structuredClone(lanternVersion);
  expect(compare(a, a)).toBeUndefined();
  expect(compare(a, { ...other, context: gameId(55) })).toBeUndefined();
  expect(compare(a, { ...other, release: 'old' })).toBeUndefined();
  other.statements['rezics:versionOfAsset']![0]!.value = { type: 'value', content: gameId(403) };
  expect(compare(a, other)).toBeUndefined();
  a.statements['schema:license']![0]!.references = [];
  a.statements['rezics:licenseName']![0]!.qualifiers = [gameSnak('rezics:spoilerLevel', { amount: '+1', unit: '1' })];
  a.statements['rezics:meshCount']![0]!.rank = 'deprecated';
  a.statements['rezics:triangleCount']![0]!.rezics.release = 'old';
  const rows = compare(a)!;
  expect(rows.map((row) => row.property)).not.toContain('schema:license');
  expect(rows.map((row) => row.property)).not.toContain('rezics:licenseName');
  expect(rows.find((row) => row.property === 'rezics:triangleCount')?.left).toEqual([]);
  expect(rows.find((row) => row.property === 'rezics:meshCount')?.left).toEqual([]);
});

test('the native comparison reader starts from either identity and refuses a changed source or a foreign selection', async () => {
  const recorded = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', { fetch: recorded });
  const { id, revision, release, context } = lanternVersion;
  const input = { id, revision, release, context, locale: 'en' };
  const fromVersion = await readVersionComparison(client, input);
  expect(fromVersion?.selection.map((row) => row.id)).toEqual([id, older.id]);
  const fromParent = await readVersionComparison(client, { ...input, id: parent, selection: [older.id, id] });
  expect(fromParent?.selection.map((row) => row.id)).toEqual([older.id, id]);
  expect(await readVersionComparison(client, { ...input, revision: revision + 1 })).toBeNull();
  expect(await readVersionComparison(client, { ...input, selection: [id, gameId(403)] })).toBeNull();

  for (const changeAt of [1, 2]) {
    let checks = 0;
    let bundles = 0;
    const changed = createKernelClient('https://kernel.invalid', {
      fetch: (async (request: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(request instanceof Request ? request.url : String(request)).pathname;
        if (path === '/v1/definitions/active') {
          checks++;
          if (checks === changeAt) return Response.json({ digest: 'sha256:' + 'f'.repeat(64) });
        }
        if (path.startsWith('/v1/definitions/releases/')) bundles++;
        return recorded(request, init);
      }) as typeof fetch,
    });
    expect(await readVersionComparison(changed, input)).toBeNull();
    expect(checks).toBe(changeAt);
    expect(bundles).toBe(changeAt - 1);
  }
});
