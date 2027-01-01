import { storyImages } from '../.storybook/images.ts';
import { variantUrl } from '../../../fixtures/storybook/images.ts';
import { afterEach, expect, test } from 'bun:test';
import { createKernelClient, type SubjectLinksResponse } from '@rezics/client';
import { readPackagePlan } from '@rezics/distribution/catalogue';
import { kernelCatalogue } from '@rezics/client/distribution';
import { distributionManifest } from '@rezics/distribution/manifest';
import { planReads, platformRegistry, type CompositionDocument, type View } from '@rezics/composition';
import {
  game,
  gameSparse,
  gamePackages,
  gameAddOns,
  gameDefinitions,
  gameDigest,
  gameId,
  gameStatement,
  gameGallery,
  gameReleases,
  gameSubjects,
  gameSubjectMap,
  gameSubjectRead,
  gameSummary,
  lanternVersion,
  quayPackRelease,
  gameSynopsisDocument,
  gameSynopsisId,
} from '../src/kernel/fixtures/game-showcase';
import { readGameProduct } from '../src/features/catalogue/game-reader/product';
import { compareListings, pricedReleases } from '../src/features/catalogue/game-reader/product-pricing';
import { readGameContent } from '../src/features/catalogue/game-reader/contents';
import { readPackageChoice } from '../src/features/catalogue/game-reader/package-choice';
import { gameEntryState, gameShowcasePage, selectGameShowcase } from '../src/kernel/fake/game-showcase';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { gameOverviewInitial } from '../src/features/pages/game-overview';
import {
  gameReaderEditionPage,
  readGameReader,
  type GameReaderReady,
} from '../src/features/catalogue/game-reader/model';
import { gameDateLabel, gameDatePresentation } from '../src/features/catalogue/game-reader/date';
import { subjectPresentation } from '../src/features/pages/subject-presentation';
import { subjectPageJsonLd } from '../src/features/pages/subject-page-summary';
import { subjectTabs } from '../src/features/pages/views';
import { GLOBAL, QUESTION } from '../src/kernel/fake/ratings';
import { readGameReleaseRequirements } from '../src/features/catalogue/game-requirements/read';
import { dependencyLevels } from '../src/features/pages/package-dependency-levels';
import { assetTechnicalFields, measurementFilter, previewSettings } from '../src/features/pages/asset-technical';
import { sheetComparison, previewSettings as imageGrid } from '../src/features/asset-tools/image/sheet';
import { modelReference, spriteReference } from '../src/features/pages/asset-inspection';
import { assetFields } from '../src/features/pages/asset-publication';
import { defaultReader } from '../src/subject/reader';
import { acceptsFile } from '../src/features/asset-tools/catalogue';
import { selectedTool, suggestedTool } from '../src/features/asset-tools/selection';
import { orderAssetFilters } from '../src/features/catalogue/asset-specifications';
import { refinementProperties } from '../src/search/refinement/model';

const kernel = () => createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
const headers = { authorization: 'Bearer story-viewer' };
const guide = { ...gameDefinitions, digest: gameDigest };
afterEach(() => selectGameShowcase());
const views: View[] = [
  'overview',
  'editions',
  'gallery',
  'requirements',
  'contents',
  'characters',
  'credits',
  'relations',
  'reviews',
  'discussion',
  'lists',
  'details',
];
function leaf(page: ReturnType<typeof gameShowcasePage>, name: string) {
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject,
    context: page.context,
    ...(page.continuation ? { continuation: page.continuation } : {}),
  });
  return page.reads[plan.nodes[name]!]!;
}
async function ready(): Promise<GameReaderReady> {
  const result = await readGameReader(
    kernel(),
    guide,
    {
      id: game.id,
      context: gameSubjectRead(game.id).subject.context,
      type: 'schema:VideoGame',
    },
    'en',
  );
  if (!result.ok) throw new Error(`Expected a native Game reading, received ${result.reason}`);
  return result;
}

test('A playable trailer stays watch-first unless the current form selects a single standalone work', () => {
  const trailer = gameSubjectRead(gameId(930)).subject;
  const property = 'rezics:videoForm';
  const standalone = gameStatement(property, 'standalone');
  const video = gameStatement(property, 'video');
  const selected = {
    ...trailer,
    statements: { ...trailer.statements, [property]: [video, { ...standalone, rank: 'preferred' as const }] },
  };
  const regular = subjectPresentation(trailer);
  expect(regular).toEqual({ layout: 'watch', rating: 'menu', library: 'inline' });
  expect(subjectPresentation(selected)).toEqual({ layout: 'work', rating: 'primary', library: 'primary' });
  expect(subjectPresentation({ ...selected, resolution: { [property]: 'unresolved' } })).toEqual(regular);
  expect(subjectPresentation({ ...selected, release: 'withdrawn' })).toEqual(regular);
  expect(subjectPresentation({ ...trailer, statements: { [property]: [video, standalone] } })).toEqual(regular);
  expect(
    subjectPresentation({ ...trailer, statements: { [property]: [{ ...standalone, rank: 'deprecated' }] } }),
  ).toEqual(regular);
});

test('every installed Game tab is served by its released composition and has its planned responses', async () => {
  const client = kernel();
  expect(
    subjectTabs(gameShowcasePage())
      .map((tab) => tab.view)
      .sort(),
  ).toEqual([...views].sort());
  for (const view of views) {
    const response = await client.pages.$read.post({ target: { subject: game.id, view }, languages: ['en'] });
    expect(response.status).toBe(200);
    const page = response.data as ReturnType<typeof gameShowcasePage>;
    const plan = planReads(platformRegistry, page.document as CompositionDocument, {
      subject: page.subject,
      context: page.context,
    });
    expect(Object.keys(page.reads).sort()).toEqual(Object.keys(plan.reads).sort());
    expect(Object.values(page.reads).every((read) => read.status === 200)).toBe(true);
  }
});

test('each disclosed release has an exact destination, comparison, native date and association back to the work', async () => {
  const reading = await ready();
  expect(reading.editions.map((row) => row.subject)).toEqual(gameReleases.map((item) => item.id));
  expect(reading.workReleaseCards?.state).toBe('available');
  for (const row of reading.editions) {
    const response = await kernel().subjects({ id: row.subject }).get();
    expect(response.status).toBe(200);
    expect(response.data?.subject.statements['schema:exampleOfWork']![0]).toEqual(row.assertion!);
    expect(row.assertion?.value).toEqual({ type: 'value', content: game.id });
    expect(row.assertion?.qualifiers).toHaveLength(1);
    expect(row.assertion?.references).toHaveLength(1);
    expect(gameShowcasePage(row.subject).subject).toBe(row.subject);
  }
  const dates = gameReleases.map((item) => item.statements['schema:datePublished']![0]!);
  expect(gameDatePresentation(dates[0]!, gameDigest, 'en').kind).toBe('exact');
  expect(gameDatePresentation(dates[2]!, gameDigest, 'en').kind).toBe('partial');
  expect(gameDateLabel(gameDatePresentation(dates[0]!, gameDigest, 'en'), 'en')).toBe('October 12, 2023');
  expect(gameDateLabel(gameDatePresentation(dates[2]!, gameDigest, 'en'), 'en')).toBe('August 2024');
  expect(gameDatePresentation(dates[4]!, gameDigest, 'en').kind).toBe('tba');
  const initial = gameOverviewInitial(gameShowcasePage(), { ...reading, editions: [], editionsAdmitted: false });
  expect(initial?.ok && initial.editions).toEqual(reading.editions);
});

test('game add-ons come from their own parent statements, while bundle inclusions and editions stay independent', async () => {
  const client = kernel();
  const work = gameSubjectRead(game.id).subject;
  expect(work.statements['rezics:expansionCounterpart']).toBeUndefined();
  const { id, context } = work;
  const read = (group: 'addon' | 'edition' | 'bundle') => readGameContent(client, { id, context, group }, 'en');
  const additions = await read('addon');
  if (!additions.ok || !additions.next) throw new Error('Expected a second page');
  expect(additions.count).toEqual({ value: 58, exact: true });
  const continuation = await readGameContent(client, { id, context, group: 'addon', cursor: additions.next }, 'en');
  expect(continuation.ok && continuation.rows[0]?.summary?.id).toBe(gameAddOns[20]!.id);
  const editions = await read('edition');
  expect(editions.ok && editions.rows.map((row) => row.summary?.id)).toEqual(
    gamePackages.slice(0, 2).map((row) => row.id),
  );
  const bundle = await read('bundle');
  expect(bundle.ok && bundle.rows.map((row) => row.summary?.id)).toEqual([gamePackages[2]!.id]);
  const included = await readGameContent(client, { id: gamePackages[2]!.id, context, group: 'included' }, 'en');
  expect(included.ok && included.rows.map((row) => row.summary?.id)).toEqual([
    id,
    gameAddOns[0]!.id,
    gameAddOns[1]!.id,
  ]);
});

test('only a licensed exact Windows release overlaps the deluxe package and the standalone DLC base', async () => {
  const client = kernel();
  const { id, context } = gameSubjectRead(game.id).subject;
  const select = async (group: 'edition' | 'addon' | 'bundle', index: number, releaseStatement?: string) => {
    const page = await readGameContent(client, { id, context, group }, 'en');
    const entry = page.ok && page.rows[index];
    if (!entry || !entry.summary) throw new Error('Missing game content');
    const row = await readGameProduct(
      client,
      {
        id,
        context,
        group,
        holder: entry.summary.id,
        statement: entry.statement,
        ...(releaseStatement && { releaseStatement }),
      },
      'en',
    );
    if (!row) throw new Error('Missing comparison');
    return row;
  };
  const base = await select('edition', 0);
  const deluxe = await select('edition', 1);
  const bundle = await select('bundle', 0);
  const choices = await select('addon', 0);
  expect(choices.release).toBeNull();
  const standalone = choices.choices.find(({ id }) => id === gameId(8050));
  if (!standalone) throw new Error('No standalone DLC release');
  const dlc = await select('addon', 0, standalone.statement);
  const day = '2027-01-01';
  const products = pricedReleases([base, deluxe, bundle, dlc], day);
  const listing = {
    targetId: gameId(100),
    version: '1.0',
    owned: true,
    license: 'Personal use',
    price: '1000',
    reduced: null,
  };
  const rows = compareListings(products, [
    listing,
    { ...listing, targetId: gameId(103), version: '2.0', owned: false, price: '2500', reduced: '2000' },
    { ...listing, targetId: standalone.id, owned: false },
  ]);
  expect(rows[1]!.overlap.map(({ id }) => id)).toEqual([listing.targetId]);
  expect(rows[1]!.gap.map(({ id }) => id)).toEqual([standalone.id]);
  expect(rows[3]!.difference?.amount).toBe(-1000n);
  expect(rows[3]!.overlap.map(({ id }) => id)).toEqual([listing.targetId]);
  const other = compareListings(products, [
    { ...listing, targetId: gameId(101), version: '1.2' },
    { ...listing, version: '1.1' },
  ]);
  expect(other[3]!.overlap).toEqual([]);
  expect(other[3]!.unknown.map(({ id }) => id)).toEqual([listing.targetId]);
  const trial = {
    ...base,
    release: { ...base.release!, access: { ...base.release!.access!, stage: 'demo' as const } },
  };
  expect(pricedReleases([trial], day).size).toBe(0);
});

test('the rich catalogue publishes the Gallery and work/exact Requirements views with genuine fixture media', async () => {
  const client = kernel();
  const gallery = gameShowcasePage(game.id, 'gallery');
  const mounted = leaf(gallery, 'catalogue-gallery-subject').body as ReturnType<typeof gameSubjectRead>;
  expect(mounted.subject.statements['rezics:galleryImage']).toHaveLength(11);
  const art = await client.media.presentations.post({ ids: gameGallery.map(({ id }) => id) });
  expect(art.status).toBe(200);
  expect(art.data?.images.map(({ id }) => id)).toEqual(gameGallery.map(({ id }) => id));
  const requirements = gameShowcasePage(game.id, 'requirements');
  expect(leaf(requirements, 'requirements-releases').status).toBe(200);
  const [original, sparse] = gameReleases;
  expect(gameShowcasePage(original!.id, 'requirements').views).toContain('requirements');
  const windows = readGameReleaseRequirements(gameSubjectRead(original!.id), gameDefinitions, 'en');
  expect(windows[0]?.tiers.map(({ statements }) => statements[0]!.qualifiers.length)).toEqual([6, 6]);
  expect(readGameReleaseRequirements(gameSubjectRead(sparse!.id), gameDefinitions, 'en')).toEqual([]);
});

test('Game reviews preserve publication advice and paginate independently of the rating population', async () => {
  const client = kernel();
  const endpoint = client.subjects({ id: game.id });
  const request = { kind: 'review' as const, place: GLOBAL, limit: 12 };
  const first = await endpoint.threads.get({ query: request, headers });
  expect(first.data?.entry).toMatchObject({ state: 'current', actions: { createThread: 'allowed' } });
  expect(first.data?.threads).toHaveLength(12);
  expect(first.data?.next).toBe('game:review:12');
  const last = await endpoint.threads.get({ query: { ...request, cursor: 'game:review:120' } });
  expect(last.data?.threads).toHaveLength(8);
  expect(last.data?.next).toBeNull();
  const exact = last.data?.threads[0]!;
  expect((await client.threads({ id: exact.id }).get()).data?.thread.id).toBe(exact.id);
  const ratings = await endpoint.ratings.get({ query: { question: QUESTION } });
  const figure = ratings.data?.figures.find(({ population }) => population === GLOBAL);
  expect(figure?.count).toBe(4257);
  expect(figure?.histogram?.reduce((sum, count) => sum + count, 0)).toBe(4257);
  expect((await endpoint.figure.get()).data?.figure.count).toBe(4257);
});

test('the mounted game embeds the original synopsis and a withheld comparison leaves other release facts available', async () => {
  const document = gameSynopsisDocument();
  const subjectRead = leaf(gameShowcasePage(), 'summary').body as ReturnType<typeof gameSubjectRead> & {
    documents: Record<string, typeof document>;
  };
  expect(subjectRead.subject.statements['schema:abstract']![0]!.value).toEqual({
    type: 'value',
    content: { language: 'en', document: gameSynopsisId, digest: document.digest },
  });
  expect(subjectRead.documents[document.candidateId]).toEqual(document);
  expect((await kernel().documents({ id: gameSynopsisId }).get()).data?.document).toEqual(document);
  selectGameShowcase('release-withheld');
  const reading = await ready();
  if (reading.workReleaseCards?.state !== 'available') throw new Error('Expected disclosed release comparison');
  const card = reading.workReleaseCards.cards.find(({ subject }) => subject === gameReleases[4]!.id)!;
  expect(card.fields['schema:publisher']).toEqual({ state: 'withheld' });
  expect(card.fields['wdt:P178']).toEqual({ state: 'missing' });
  expect(card.fields['schema:datePublished'].state).toBe('available');
});

test('a dependency outside an uncounted holder preview keeps its exact choice without citing the inverse copy', async () => {
  const holder = gameId(546);
  const read = structuredClone(gameSubjectRead(holder));
  const property = 'rezics:requires';
  const [fact, other] = read.subject.statements[property]!;
  const id = String(fact!.value.content);
  const address = { id, context: read.subject.context, holder, statement: fact!.id };
  const native = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      return url.pathname === '/v1/subjects/' + holder ? Response.json(read) : native(input, init);
    }) as typeof fetch,
  });
  expect((await readPackageChoice(client, address, 'en'))?.requirement.fact?.statement).toBe(fact!.id);
  read.subject.statements[property] = [other!];
  delete read.subject.relationCounts[property];
  expect((await readPackageChoice(client, address, 'en'))?.requirement).toMatchObject({
    versions: ['>=1.1'],
    fact: null,
  });
  read.subject.relationCounts[property] = 1;
  expect(await readPackageChoice(client, address, 'en')).toBeNull();
});

test('a kit constraint belongs to its direct assertion, never a replacement edge or a nested prerequisite', async () => {
  const id = quayPackRelease.id;
  const property = 'rezics:requires';
  const { data } = await kernel()
    .subjects({ id })
    .graph.get({
      query: { property: [property], direction: 'out', depth: 2, limit: 25 },
    });
  if (!data) throw new Error('Expected the outgoing lighting kit graph');
  const assertion = quayPackRelease.statements[property]![0]!;
  const runtime = String(assertion.value.content);
  const direct = { id: runtime, label: 'Quay lighting runtime', statement: assertion.id, version: '>=1.4' };
  const levels = dependencyLevels(id, data, [direct]);
  expect(levels.get(id)).toEqual([direct]);
  expect(levels.get(runtime)?.map(({ id, version }) => [id, version])).toEqual([[game.id, undefined]]);
  expect(dependencyLevels(id, data, [{ ...direct, statement: 'superseded' }]).get(id)?.[0]?.version).toBeUndefined();
});

test('the current Mod can resolve a compatible runtime and optional DLC without treating shipped files as dependencies', async () => {
  const source = kernelCatalogue(kernel(), { optional: 'recommended', release: gameDigest });
  const plan = await readPackagePlan(source, {
    ids: [gameId(417)],
    optional: 'recommended',
    external: [{ packageId: game.id }],
  });
  expect(plan.result.lock?.releases.map((row) => row.releaseId)).toEqual([412, 419, 405, 417].map(gameId));
  const manifest = await distributionManifest(source, plan);
  expect(manifest.partial).toBe(false);
  expect(manifest.nodes.find((row) => row.id === gameId(419))?.rights.listings[0]?.platformId).toBe(gameId(423));
  const file = manifest.nodes.find((row) => row.id === gameId(415))!;
  expect(file.artifacts[0]?.mirrors).toHaveLength(1);
  expect(file.rights.licenses).toEqual([]);
  expect(manifest.nodes.find((row) => row.id === lanternVersion.id)?.rights.licenses).toHaveLength(1);
});

test('a reusable model publishes terms only for its exact version and public previews', () => {
  const page = gameShowcasePage(lanternVersion.id);
  const metadata = subjectPageJsonLd(page, 'en')!;
  const model = JSON.parse(metadata)['@graph'][0];
  expect(model['@type']).toBe('CreativeWork');
  expect(model['https://rezics.com/vocab/assetKind']).toBe('model');
  expect(model.additionalProperty).toContainEqual(
    expect.objectContaining({
      '@type': 'PropertyValue',
      propertyID: 'https://rezics.com/vocab/triangleCount',
      value: '+30048',
    }),
  );
  expect(model['https://rezics.com/vocab/assetUsedIn'].name).toBe(game.label);
  expect(model.license).toBe('https://creativecommons.org/licenses/by/4.0/');
  expect(model.encoding).toEqual([
    {
      '@type': 'MediaObject',
      contentUrl: 'https://north-quay.example/models/lantern/1.2/lantern.gltf',
      encodingFormat: ['glTF'],
    },
  ]);
  expect(model.video).toEqual([
    {
      '@type': 'VideoObject',
      '@id': 'https://rezics.com/id/' + gameId(931),
      url: expect.stringContaining('/en/subjects/' + gameId(931) + '/lantern-turntable'),
      caption: 'Lantern turntable',
      name: 'Lantern turntable',
      creditText: 'North Quay Studio',
    },
  ]);
  expect(metadata).not.toContain(gameGallery[0]!.id);
  expect(metadata).not.toContain(gameId(932));
  expect(metadata).not.toContain('north-quay.example/previews');
  const identity = model['https://rezics.com/vocab/versionOfAsset']['@id'].split('/').at(-1);
  const parent = JSON.parse(subjectPageJsonLd(gameShowcasePage(identity), 'en')!)['@graph'][0];
  expect(parent.name).toBe('North Quay lantern');
  expect(parent).not.toHaveProperty('encoding');
  expect(JSON.stringify(parent)).not.toContain('https://rezics.com/vocab/triangleCount');
  expect(parent).not.toHaveProperty('license');
  const stale = { ...page, catalogue: { ...page.catalogue!, digest: 'retired' } };
  expect(subjectPageJsonLd(stale, 'en')).not.toContain('lantern.gltf');
  expect(subjectPageJsonLd(stale, 'en')).not.toContain('triangleCount');
  const pack = JSON.parse(subjectPageJsonLd(gameShowcasePage(quayPackRelease.id), 'en')!)['@graph'][0];
  expect(pack['https://rezics.com/vocab/includesAsset']).toHaveLength(3);
  expect(pack['https://rezics.com/vocab/requires']).toBeUndefined();
});

test('the Subject passes only unambiguous, visible settings and preserves exact Search bounds', () => {
  const effect = gameSubjectMap.get(gameId(403))!;
  const fields = assetTechnicalFields(effect, gameDefinitions, 'en');
  expect(previewSettings(fields)).toEqual({ emissionRate: 109, particleLifetime: 3.8, maxParticles: 1100 });
  expect(previewSettings(assetTechnicalFields(gameSubjectMap.get(gameId(411))!, gameDefinitions, 'en'))).toEqual({
    spriteColumns: 4,
    spriteRows: 2,
    frameRate: 10,
  });
  const key = 'rezics:particleLifetime';
  const field = fields.find((f) => f.property === key)!;
  const row = field.rows[0]!;
  expect(measurementFilter(key, row)?.ranges?.[key]).toEqual({
    type: 'quantity',
    unit: 'http://www.wikidata.org/entity/Q11574',
    gte: '3.8',
    lte: '3.8',
  });
  expect(measurementFilter(key, { ...row, bounded: true })).toBeUndefined();
  for (const rows of [[row, row], [{ ...row, unit: '1' }], [{ ...row, bounded: true }]]) {
    expect(previewSettings([{ ...field, rows }])).toEqual({});
  }
  const hidden = structuredClone(effect);
  hidden.statements[key]![0]!.rank = 'deprecated';
  expect(previewSettings(assetTechnicalFields(hidden, gameDefinitions, 'en'))).not.toHaveProperty('particleLifetime');
  const roster = refinementProperties(gameDefinitions, 'rezics:CreativeAsset');
  const sorted = orderAssetFilters(roster, ['vfx']);
  expect(sorted).toHaveLength(roster.length);
  expect(sorted.slice(0, 10)).toContainEqual(expect.objectContaining({ property: key, mode: 'range' }));
  expect(orderAssetFilters(roster, ['vfx', 'model'])).toBe(roster);
});

test('a reported sprite sequence only suggests a loop on its original grid', () => {
  const subject = structuredClone(gameSubjectMap.get(gameId(411))!);
  const size = { width: 192, height: 96 };
  const read = () =>
    spriteReference({
      subject,
      definitions: gameDefinitions,
      fields: assetFields(subject, {}, gameDefinitions, 'en', defaultReader),
      technical: assetTechnicalFields(subject, gameDefinitions, 'en'),
      locale: 'en',
    });
  const record = read();
  const original = imageGrid(size, undefined, record);
  expect(sheetComparison(size, original, record).suggestion).toBe(6);
  expect(sheetComparison(size, { columns: 8, rows: 1 }, record).suggestion).toBeUndefined();
  expect(sheetComparison({ width: 128, height: 64 }, original, record).suggestion).toBeUndefined();

  const property = 'rezics:frameCount';
  subject.statements[property] = [gameStatement(property, { amount: '+6', lowerBound: '+5', unit: '1' })];
  expect(read()?.frameCount).toBeUndefined();
  delete subject.statements[property];
  delete subject.statements['rezics:frameRate'];
  const untimed = read();
  expect(imageGrid(size, undefined, untimed)).toEqual({ columns: 4, rows: 2, fps: 12 });
  expect(sheetComparison(size, original, untimed).suggestion).toBeUndefined();
});

test('a local model comparison takes one exact count from the visible version', () => {
  const subject = structuredClone(lanternVersion);
  const key = 'rezics:triangleCount';
  const count = (amount: string) => gameStatement(key, { amount, unit: '1' });
  const reference = () =>
    modelReference({
      subject,
      definitions: gameDefinitions,
      fields: assetFields(subject, {}, gameDefinitions, 'en', defaultReader),
      technical: assetTechnicalFields(subject, gameDefinitions, 'en'),
      locale: 'en',
    });
  subject.statements[key] = [count('+0')];
  expect(reference()).toMatchObject({ version: '1.2', triangles: '0' });
  subject.statements[key] = [count('+9007199254740993')];
  expect(reference()?.triangles).toBe('9,007,199,254,740,993');
  for (const rows of [
    [],
    [count('+1'), count('+2')],
    [gameStatement(key, { amount: '+1', lowerBound: '+0', unit: '1' })],
    [count('+1.5')],
    [gameStatement(key, { amount: '+1', unit: 'px' })],
  ]) {
    subject.statements[key] = rows;
    expect(reference()).toBeUndefined();
  }
  subject.statements[key] = [count('+30048')];
  subject.statements[key]![0]!.rezics.release = 'old';
  expect(reference()).toBeUndefined();
  subject.statements[key] = [count('+30048')];
  subject.statements['rezics:versionLabel']![0]!.rank = 'deprecated';
  expect(reference()).toBeUndefined();
});

test('tool suggestions do not turn a download address into a preview input', () => {
  expect(suggestedTool(undefined, ['model/gltf-binary'])).toBe('model');
  expect(suggestedTool('vfx', [])).toBe('particles');
  expect(suggestedTool('sprite', [])).toBe('image');
  expect(suggestedTool('voice', [])).toBe('audio');
  expect(suggestedTool('script', ['https://studio.example/item.png'])).toBeUndefined();
  expect(selectedTool('constructor')).toBe('model');
  expect(acceptsFile('model', { name: 'scene.GLB', size: 32 * 1024 ** 2 })).toBe(true);
  expect(acceptsFile('model', { name: 'scene.GLB', size: 32 * 1024 ** 2 + 1 })).toBe(false);
  expect(acceptsFile('particles', { name: 'sample.json', size: 65537 })).toBe(false);
  expect(acceptsFile('image', { name: 'sample.json', size: 12 })).toBe(false);
});

test('game destinations and their published artwork belong to the same fixture family', () => {
  for (const item of gameSubjects) {
    for (const statement of Object.values(item.statements).flat()) {
      for (const snak of [statement, ...statement.qualifiers]) {
        if (snak.property.data_type === 'wikibase-item' && snak.value.type === 'value') {
          expect(gameSubjectMap.has(String(snak.value.content))).toBe(true);
        }
      }
    }
    const summary = gameSummary(item.id);
    for (const variant of summary.cover?.variants ?? []) {
      const path = `/media/${summary.cover!.media}/${variant.format}-${variant.width}`;
      expect(storyImages[path]).toBe(variantUrl(summary.cover!.media, variant.width));
    }
  }
});

test('independent release and review failures retain siblings and recover through their native addresses', async () => {
  const seed = await ready();
  const page = gameShowcasePage(game.id, 'overview', { failReleases: true });
  const failed = gameOverviewInitial(page, seed);
  expect(failed?.ok && failed.editionFailure).toEqual({ ok: false, reason: 'unavailable' });
  expect(failed?.ok && failed.public.subject.id).toBe(game.id);
  const broken = gameShowcasePage();
  const plan = planReads(platformRegistry, broken.document as CompositionDocument, {
    subject: game.id,
    context: broken.context,
  });
  const releaseKey = Object.entries(plan.reads).find(
    ([, read]) => read.kind === 'links' && read.property === 'schema:exampleOfWork',
  )![0];
  const releasePage = broken.reads[releaseKey]!.body as SubjectLinksResponse;
  const row = releasePage.links[0]!;
  for (const body of [
    {},
    { ...releasePage, links: [null] },
    { ...releasePage, links: [{ ...row, assertion: { id: row.statement, value: row.assertion!.value } }] },
    { ...releasePage, links: [{ ...row, assertion: { id: row.statement, property: row.assertion!.property } }] },
  ]) {
    broken.reads[releaseKey] = { status: 200, body };
    expect(gameOverviewInitial(broken, seed)).toMatchObject({
      ok: true,
      public: seed.public,
      groups: seed.groups,
      editionsAdmitted: true,
      editionFailure: { ok: false, reason: 'unavailable' },
    });
  }
  broken.reads[releaseKey] = { status: 403, body: { code: 'forbidden' } };
  expect(gameOverviewInitial(broken, seed)).toEqual({ ok: false, reason: 'withheld' });
  for (const state of ['release-failure', 'review-failure'] as const) {
    selectGameShowcase(state);
    const client = kernel();
    const first = await client.pages.$read.post({ target: { subject: game.id }, languages: ['en'] });
    expect(Object.values(first.data!.reads).filter((read) => read.status === 503)).toHaveLength(1);
    const retry = await client.pages.$read.post({ target: { subject: game.id }, languages: ['en'] });
    expect(Object.values(retry.data!.reads).every((read) => read.status === 200)).toBe(true);
  }
  const sparse = gameShowcasePage(gameSparse.id);
  expect((leaf(sparse, 'editions').body as SubjectLinksResponse).links).toEqual([]);
  expect(gameSummary(gameSparse.id).cover).toBeNull();
});

test('member library and score controls read back per Subject without changing another release', async () => {
  selectGameShowcase();
  const client = kernel();
  const entry = client.libraryEntries({ subjectId: game.id });
  expect((await entry.put({ state: gameEntryState(2) }, { headers })).status).toBe(200);
  expect((await entry.get({ headers })).data?.libraryEntry.state).toBe(gameEntryState(2));
  expect((await client.libraryEntries({ subjectId: gameReleases[0]!.id }).get({ headers })).status).toBe(404);
  const vote = client.subjects({ id: game.id }).ratings({ questionId: QUESTION }).vote;
  expect((await vote.put({ units: 19 }, { headers })).status).toBe(200);
  expect((await vote.get({ headers })).data?.units).toBe(19);
  expect((await vote.delete(undefined, { headers })).status).toBe(204);
  expect((await vote.get({ headers })).status).toBe(404);
  expect((await entry.get()).status).toBe(401);
});

test('comparison HTTP admission preserves native facts and useful memberships independently', async () => {
  const seed = await ready();
  const page = gameShowcasePage();
  const response = leaf(page, 'editions');
  const body = response.body as SubjectLinksResponse;
  const address = { id: game.id, context: seed.public.subject.context, type: 'schema:VideoGame' };
  const admit = (workReleaseCards: unknown) => gameReaderEditionPage(seed, address, 200, { ...body, workReleaseCards });
  for (const comparison of [body.workReleaseCards, { state: 'available', cards: [] }, { state: 'unavailable' }]) {
    const result = admit(comparison);
    expect(result.ok && result.workReleaseCards).toBe(comparison);
    expect(result.ok && result.editions).toBe(body.links);
  }
  const invalid = [
    undefined,
    null,
    {},
    { state: 'available' },
    { state: 'available', cards: {} },
    { state: 'other' },
    { state: 'available', cards: [null] },
    { state: 'available', cards: [], extra: 'x'.repeat(2 * 1024 * 1024) },
  ];
  for (const comparison of invalid) {
    const result = admit(comparison);
    expect(result).toMatchObject({ ok: true, workReleaseCards: { state: 'unavailable' }, next: body.next });
    expect(result.ok && result.public).toBe(seed.public);
    expect(result.ok && result.editions).toBe(body.links);
    response.body = { ...body, workReleaseCards: comparison };
    expect(gameOverviewInitial(page, seed)).toMatchObject({
      ok: true,
      editions: body.links,
      workReleaseCards: { state: 'unavailable' },
    });
  }
  expect(gameReaderEditionPage(seed, address, 200, { ...body, links: [...body.links, body.links[0]] })).toEqual({
    ok: false,
    reason: 'unavailable',
  });
  expect(gameReaderEditionPage(seed, address, 200, { ...body, next: 'x'.repeat(4097) })).toEqual({
    ok: false,
    reason: 'unavailable',
  });
  expect(gameReaderEditionPage(seed, address, 200, { ...body, extra: 'x'.repeat(3 * 1024 * 1024) })).toEqual({
    ok: false,
    reason: 'unavailable',
  });
});

test('malformed native comparison identities, evidence and budgets never become rendered facts', async () => {
  const seed = await ready();
  const body = leaf(gameShowcasePage(), 'editions').body as SubjectLinksResponse;
  if (body.workReleaseCards?.state !== 'available') throw new Error('Expected native comparison cards');
  const card = body.workReleaseCards.cards[0]!;
  const property = 'schema:inLanguage';
  const field = card.fields[property];
  if (field.state !== 'available') throw new Error('Expected native language facts');
  const statement = field.statements[0]!;
  const replace = (value: unknown) => ({ ...card, fields: { ...card.fields, [property]: value } });
  const address = { id: game.id, context: seed.public.subject.context, type: 'schema:VideoGame' };
  const admit = (workReleaseCards: unknown) => gameReaderEditionPage(seed, address, 200, { ...body, workReleaseCards });
  for (const state of ['unsupported', 'missing', 'withheld', 'unavailable']) {
    const comparison = { state: 'available', cards: [replace({ state })] };
    const result = admit(comparison);
    expect(result.ok && result.workReleaseCards).toBe(comparison);
  }
  for (const type of ['somevalue', 'novalue']) {
    const comparison = {
      state: 'available',
      cards: [replace({ ...field, statements: [{ ...statement, value: { type } }] })],
    };
    const result = admit(comparison);
    expect(result.ok && result.workReleaseCards).toBe(comparison);
  }
  const invalid = [
    { ...card, subject: game.id },
    { ...card, type: 'schema:Person' },
    { ...card, summary: { ...card.summary, id: game.id } },
    { ...card, membership: { ...card.membership, id: statement.id } },
    { ...card, membership: { ...card.membership, value: { type: 'value', content: gameSparse.id } } },
    { ...card, related: { [game.id]: null } },
    { ...card, summary: { ...card.summary, cover: { ...card.summary.cover!, credit: null } } },
    { ...card, fields: {} },
    replace(null),
    replace({ state: 'other' }),
    replace({ state: 'available' }),
    replace({ ...field, related: [] }),
    replace({ ...field, statements: [null] }),
    replace({ ...field, statements: [{ ...statement, property: { ...statement.property, id: 'schema:publisher' } }] }),
    replace({ ...field, statements: [{ ...statement, value: { type: 'value' } }] }),
    replace({ ...field, statements: [{ ...statement, qualifiers: [null] }] }),
    replace({ ...field, statements: [{ ...statement, references: [{ hash: 'source', parts: [null] }] }] }),
    replace({ ...field, statements: [{ ...statement, rezics: null }] }),
    replace({ ...field, statements: Array(33).fill(statement) }),
    replace({ ...field, statements: [{ ...statement, qualifiers: Array(65).fill(statement) }] }),
    replace({ ...field, statements: [{ ...statement, references: Array(33).fill({ hash: 'source', parts: [] }) }] }),
    replace({
      ...field,
      statements: [{ ...statement, references: [{ hash: 'source', parts: Array(65).fill(statement) }] }],
    }),
    replace({ ...field, statements: [{ ...statement, value: { type: 'value', content: 'x'.repeat(64 * 1024) } }] }),
  ];
  for (const cards of [...invalid.map((value) => [value]), [card, card], Array(21).fill(card)]) {
    const result = admit({ state: 'available', cards });
    expect(result).toMatchObject({ ok: true, workReleaseCards: { state: 'unavailable' } });
    expect(result.ok && result.editions).toBe(body.links);
  }
});
