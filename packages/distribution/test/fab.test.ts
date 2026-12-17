import { expect, test } from 'bun:test';
import { fabDraft, readFabListing, searchFab } from '../src/fab.ts';

const uid = '17f4af61-5f14-45cf-a33c-3dc810997a21';
const row = {
  uid,
  fabUrl: 'https://www.fab.com/listings/' + uid,
  title: 'Sample',
  productType: '3d-model',
  user: { sellerId: 'example', sellerName: 'Example Studio' },
  isMature: false,
  isFree: true,
  licenses: [{ uid: 'standard', name: 'Standard', isFree: true }],
  assetFormats: [],
  ratings: { total: 4, averageRating: 4.25 },
};
test('a free Fab listing contributes an acquisition page without author, direct file or license assertions', async () => {
  const listing = await readFabListing(uid, { fetcher: async () => Response.json(row) });
  const draft = fabDraft(listing, 'asset');
  expect(draft.type).toBe('rezics:CreativeAsset');
  expect(Object.keys(draft.statements).sort()).toEqual(['rezics:assetKind', 'schema:acquireLicensePage']);
  expect(JSON.stringify(draft)).toContain(row.fabUrl);
  await expect(
    readFabListing(uid, { fetcher: async () => Response.json({ ...row, fabUrl: 'https://example.com/' }) }),
  ).rejects.toThrow();
  await expect(
    readFabListing(uid, { fetcher: async () => Response.json({ ...row, isMature: true }) }),
  ).rejects.toThrow();
});

test('untrusted cursors remain query values and anonymous results honor the exact rating threshold', async () => {
  const cursor = 'https://example.com/?other=true';
  const page = await searchFab(
    { query: 'lantern', cursor, minRating: 4.2 },
    {
      fetcher: async (url, init) => {
        const target = new URL(url);
        expect(target.origin).toBe('https://www.fab.com');
        expect(target.searchParams.get('cursor')).toBe(cursor);
        expect(init).toMatchObject({ redirect: 'error', credentials: 'omit', method: 'GET' });
        return Response.json({
          results: [{ ...row, isMature: true }, row, { ...row, ratings: { total: 10, averageRating: 4.1 } }],
          cursors: { next: null },
        });
      },
    },
  );
  expect(page.results.map((item) => item.id)).toEqual([uid]);
});
