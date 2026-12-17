import { parseArgs } from 'node:util';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { fabDraft, readFabListing, searchFab, searchFabSellers } from '../../packages/distribution/src/fab.ts';

const string = { type: 'string' } as const;
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      query: string,
      id: string,
      count: string,
      cursor: string,
      draft: string,
      format: string,
      kind: string,
      seller: string,
      bundle: string,
      license: string,
      ue: string,
      rating: string,
      free: { type: 'boolean' },
      'exclude-ai': { type: 'boolean' },
    },
  });
  const [action] = positionals;
  function only(...allowed: string[]) {
    if (positionals.length !== 1 || Object.keys(values).some((key) => !allowed.includes(key)))
      throw new Error('Unexpected Fab arguments.');
  }
  const page = {
    ...(values.count !== undefined ? { count: Number(values.count) } : {}),
    ...(values.cursor ? { cursor: values.cursor } : {}),
  };
  if (action === 'sellers') {
    only('count', 'query', 'cursor');
    return searchFabSellers(values.query ?? '', page);
  }
  if (action === 'details') {
    only('id', 'draft');
    if (values.draft !== undefined && values.draft !== 'asset' && values.draft !== 'pack')
      throw new Error('Choose --draft asset or --draft pack.');
    const listing = await readFabListing(values.id ?? '');
    if (!values.draft) return listing;
    const item = fabDraft(listing, values.draft);
    const { violations } = checkSubjectInput(item, bundledRelease);
    if (violations.length) throw new Error('This listing needs manual catalogue review.');
    return { listing, release: bundledDigest, item };
  }
  if (action !== 'search') throw new Error('Choose search, details or sellers. See packages/distribution/FAB.md.');
  only(
    'query',
    'format',
    'kind',
    'seller',
    'bundle',
    'license',
    'ue',
    'rating',
    'free',
    'exclude-ai',
    'count',
    'cursor',
  );
  return searchFab({
    ...page,
    ...(values.query ? { query: values.query } : {}),
    ...(values.seller ? { seller: values.seller } : {}),
    ...(values.kind ? { kind: values.kind } : {}),
    ...(values.format ? { format: values.format } : {}),
    ...(values.free ? { free: true } : {}),
    ...(values['exclude-ai'] ? { aiGenerated: false } : {}),
    ...(values.bundle ? { withinBundle: values.bundle } : {}),
    ...(values.license ? { license: values.license } : {}),
    ...(values.ue ? { engineVersion: values.ue } : {}),
    ...(values.rating ? { minRating: Number(values.rating) } : {}),
  });
}
try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Fab request failed.');
  process.exitCode = 1;
}
