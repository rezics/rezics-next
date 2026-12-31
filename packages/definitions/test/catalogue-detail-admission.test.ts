import { expect, test } from 'bun:test';
import { createFilterConstruction } from '@rezics/filter';
import { bundledRelease } from '../src/bundled.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';

const video = 'rezics:galleryVideo';
const license = 'rezics:softwareLicense';
const value = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const references = [{ parts: [value('schema:url', 'https://observatory.example/license')] }];

function input(type: string, property: string, content: string, sources = references) {
  return {
    type,
    labels: { en: 'Synthetic subject' },
    statements: { [property]: [{ ...value(property, content), references: sources }] },
  };
}

test('each file URL binds one SHA-256 and an exact positive number of bytes', () => {
  const hash = value('schema:sha256', 'Ab'.repeat(32));
  const bytes = (amount: string) => ({
    property: { id: 'wdt:P3575' },
    value: { type: 'value', content: { amount, unit: 'http://www.wikidata.org/entity/Q8799' } },
  });
  const location = (host: string, qualifiers: unknown[]) => ({
    ...value('schema:contentUrl', 'https://' + host + '.example/file'),
    qualifiers,
    references,
  });
  const check = (...qualifiers: unknown[]) =>
    checkStatementInput(location('main', qualifiers), bundledRelease).violations;
  const valid = [hash, bytes('+128')];
  expect(
    checkSubjectInput(
      {
        type: 'schema:MediaObject',
        labels: { en: 'File' },
        statements: { 'schema:contentUrl': [location('main', valid), location('mirror', valid)] },
      },
      bundledRelease,
    ).violations,
  ).toEqual([]);
  for (const other of valid)
    expect(check(...valid, other)).toContainEqual({
      pointer: '/statement/qualifiers/2/property/id',
      code: 'out_of_range',
    });
  for (const amount of ['+0', '+1.5', '+9007199254740992'])
    expect(check(hash, bytes(amount)).length).toBeGreaterThan(0);
  expect(check(value('schema:sha256', 'g'.repeat(64))).length).toBeGreaterThan(0);
});

test('a recommended article and its archived source must both be navigable web addresses', () => {
  const property = 'rezics:furtherReadingUrl';
  const article = 'https://journal.example/essay';
  const unsafe = 'https://reader:key@journal.example/essay';
  const submit = (url: string, archive: string) =>
    checkStatementInput(
      {
        ...value(property, url),
        qualifiers: [
          { property: { id: 'schema:name' }, value: { type: 'value', content: { language: 'en', text: 'Essay' } } },
          value('schema:inLanguage', 'en'),
        ],
        references: [{ parts: [value('wdt:P1065', archive), value('schema:pagination', '35–38')] }],
      },
      bundledRelease,
    ).violations;
  expect(submit(article, 'https://archive.example/essay')).toEqual([]);
  expect(submit(unsafe, unsafe)).toEqual([
    { pointer: '/statement/value/content', code: 'invalid_format' },
    { pointer: '/statement/references/0/parts/0/value/content', code: 'invalid_format' },
  ]);
});

test('a video can change form without becoming a film or a programme', () => {
  const form = 'rezics:videoForm';
  const work = 'rezics:VideoWork';
  const regular = input(work, form, 'video', []);
  const independent = { ...value(form, 'standalone'), references };
  expect(checkSubjectInput(regular, bundledRelease).violations).toEqual([]);
  expect(checkStatementInput(independent, bundledRelease, { holderType: work }).violations).toEqual([]);
  expect(checkSubjectInput(input(work, form, 'season'), bundledRelease).violations.length).toBeGreaterThan(0);
  expect(checkSubjectInput(input('schema:Movie', form, 'standalone'), bundledRelease).violations).toContainEqual({
    pointer: '/statements/rezics:videoForm',
    code: 'unsupported',
  });
  const mixed = { ...regular, statements: { [form]: [value(form, 'video'), independent] } };
  expect(checkSubjectInput(mixed, bundledRelease).violations).toContainEqual({
    pointer: '/statements/rezics:videoForm/1',
    code: 'out_of_range',
  });
});

test('the gallery names a work and only a video, film or episode can have a watch address', () => {
  const id = '0193d000-0000-7000-8000-000000000911';
  const url = 'https://youtu.be/M7lc1UVf-VE';
  const watch = 'rezics:watchUrl';
  for (const type of [
    'schema:VideoGame',
    'rezics:GameEdition',
    'wd:Q20631656',
    'rezics:GameBundle',
    'schema:Movie',
    'schema:SoftwareApplication',
    'rezics:SoftwareRelease',
  ]) {
    for (const property of [video, 'rezics:galleryArtwork']) {
      expect(checkSubjectInput(input(type, property, id), bundledRelease).violations).toEqual([]);
      expect(checkSubjectInput(input(type, property, url), bundledRelease).violations.length).toBeGreaterThan(0);
    }
  }
  for (const type of ['rezics:VideoWork', 'schema:Movie', 'schema:Episode']) {
    expect(checkSubjectInput(input(type, watch, url), bundledRelease).violations).toEqual([]);
  }
  for (const type of ['schema:TVSeries', 'schema:TVSeason']) {
    expect(checkSubjectInput(input(type, watch, url), bundledRelease).violations).toContainEqual({
      pointer: '/statements/rezics:watchUrl',
      code: 'unsupported',
    });
  }
  for (const invalid of [
    'http://video.example/v',
    'https://reader:key@video.example/v',
    'https://video.example:8888/v',
    'https://127.0.0.1/watch',
    'https://media.example/media/video/play/temporary/t1-1.bin',
    'https://watch.example/v?X-Amz-Signature=temporary',
    'https://video.example/v?next=https%3A%2F%2Fuser%3Apass%40video.example',
    'https://video.example/v?next=%2Fplay%3Ftoken%3Dtemporary',
  ]) {
    expect(checkStatementInput(value(watch, invalid), bundledRelease).violations).toContainEqual({
      pointer: '/statement/value/content',
      code: 'invalid_format',
    });
  }
});

test('each watch destination carries its own public evidence and optional details for one cut', () => {
  const property = 'rezics:watchUrl';
  const source = (host: string) => [{ parts: [value('schema:url', 'https://' + host + '.example/news')] }];
  const languages = [
    value('schema:inLanguage', 'ja'),
    value('schema:inLanguage', 'en'),
    value('schema:subtitleLanguage', 'en'),
  ];
  const studio = {
    ...value(property, 'https://studio.example/watch'),
    qualifiers: [
      ...languages,
      value('rezics:watchStatus', 'official'),
      value('schema:version', 'Festival cut'),
      value('rezics:watchTimeline', '0193d000-0000-7000-8000-000000000911'),
    ],
    references: source('studio'),
  };
  const festival = { ...value(property, 'https://festival.example/watch'), references: source('festival') };
  const submit = (...links: unknown[]) =>
    checkSubjectInput(
      {
        type: 'rezics:VideoWork',
        labels: { en: 'Harbour Lights' },
        statements: { [property]: links },
      },
      bundledRelease,
    ).violations;
  expect(submit(studio, festival)).toEqual([]);
  expect(submit(studio, { ...festival, ...value(property, 'https://STUDIO.example/watch') })).toContainEqual({
    pointer: '/statements/rezics:watchUrl/1/value/content',
    code: 'out_of_range',
  });
  expect(submit(studio, { ...festival, references: [] })).toContainEqual({
    pointer: '/statements/rezics:watchUrl/1/references',
    code: 'required',
  });
  const propose = (changes: object) =>
    checkStatementInput({ ...festival, ...changes }, bundledRelease, { holderType: 'rezics:VideoWork' }).violations;
  expect(propose({ references: [{ parts: [value('wdt:P1065', 'https://archive.example/item')] }] })).toContainEqual({
    pointer: '/statement/references',
    code: 'required',
  });
  expect(
    propose({
      references: [
        ...festival.references,
        { parts: [value('schema:url', 'https://studio.example/watch?sig=temporary')] },
      ],
    }),
  ).toContainEqual({
    pointer: '/statement/references/1/parts/0/value/content',
    code: 'invalid_format',
  });
  for (const qualifiers of [
    [...languages, languages[0]],
    [value('rezics:watchStatus', 'unofficial'), value('rezics:watchStatus', 'official')],
    [value('rezics:watchTimeline', 'same-length')],
    [value('schema:subtitleLanguage', 'en-us')],
  ])
    expect(propose({ qualifiers }).length).toBeGreaterThan(0);
});

test('a native Software license declaration keeps a citation to its source', () => {
  for (const type of [
    'schema:SoftwareApplication',
    'rezics:SoftwareRelease',
    'wd:Q20631656',
    'rezics:AIModel',
    'rezics:AIModelRelease',
  ]) {
    expect(checkSubjectInput(input(type, license, 'MIT'), bundledRelease).violations).toEqual([]);
    expect(checkSubjectInput(input(type, license, 'MIT', []), bundledRelease).violations).toContainEqual({
      pointer: '/statements/rezics:softwareLicense/0/references',
      code: 'required',
    });
  }
});

test('game links use typed HTTPS facts in subject creation and candidate corrections', () => {
  for (const id of ['rezics:gamePlayUrl', 'schema:downloadUrl', 'rezics:gameStoreUrl']) {
    const url = 'https://games.example/edition?platform=pc#v1';
    expect(checkStatementInput({ ...value(id, url), references }, bundledRelease).violations).toEqual([]);
    for (const type of ['schema:VideoGame', 'wd:Q20631656'])
      expect(checkSubjectInput(input(type, id, url), bundledRelease).violations).toEqual([]);
    expect(checkSubjectInput(input('wd:Q209163', id, url), bundledRelease).violations).toContainEqual({
      pointer: `/statements/${id}`,
      code: 'unsupported',
    });
    for (const unsafe of [
      'http://games.example/x',
      'https://user@games.example',
      'https:///invalid',
      'https://games.example\\bad',
    ]) {
      expect(checkStatementInput(value(id, unsafe), bundledRelease).violations).toContainEqual({
        pointer: '/statement/value/content',
        code: 'invalid_format',
      });
    }
  }
});

test('an asset version can be found by format and cited terms without granting reuse of a preview', () => {
  const version = 'rezics:AssetVersion';
  for (const type of ['rezics:CreativeAsset', version, 'rezics:Package', 'rezics:PackageRelease']) {
    for (const [property, content] of [
      ['rezics:licenseName', 'CC-BY-4.0'],
      ['schema:license', 'https://studio.example/terms'],
    ] as const) {
      expect(checkSubjectInput(input(type, property, content), bundledRelease).violations).toEqual([]);
      expect(checkSubjectInput(input(type, property, content, []), bundledRelease).violations).toContainEqual({
        pointer: `/statements/${property}/0/references`,
        code: 'required',
      });
    }
    for (const field of ['schema:license', 'schema:contentUrl', 'schema:acquireLicensePage']) {
      expect(
        checkStatementInput({ ...value(field, 'http://studio.example/file'), references }, bundledRelease).violations,
      ).toContainEqual({
        pointer: '/statement/value/content',
        code: 'invalid_format',
      });
    }
  }
  const result = checkSubjectInput(
    {
      type: version,
      labels: { en: 'Lantern 1.2' },
      statements: {
        'rezics:assetKind': [value('rezics:assetKind', 'model')],
        'schema:encodingFormat': [value('schema:encodingFormat', 'glTF')],
        'schema:contentUrl': [
          {
            ...value('schema:contentUrl', 'https://studio.example/lantern.gltf'),
            qualifiers: [value('schema:encodingFormat', 'glTF')],
          },
        ],
        [video]: [value(video, 'https://studio.example/turntable')],
      },
    },
    bundledRelease,
  );
  expect(result.violations).toEqual([]);
  expect(bundledRelease.types[version]?.facets).toEqual(
    expect.arrayContaining(['rezics:assetKind', 'schema:encodingFormat', 'rezics:licenseName']),
  );
  expect(
    checkSubjectInput(input('rezics:GameElement', 'schema:contentUrl', 'https://studio.example/file'), bundledRelease)
      .violations,
  ).toContainEqual({
    pointer: '/statements/schema:contentUrl',
    code: 'unsupported',
  });
});

test('tempo and exact sample frames belong to the selected audio version', () => {
  const check = (property: string, content: unknown) =>
    checkStatementInput({ property: { id: 'rezics:' + property }, value: { type: 'value', content } }, bundledRelease)
      .violations;
  const unit = 'https://rezics.com/vocab/beatsPerMinute';
  expect(check('bpm', { amount: '+78.5', unit })).toEqual([]);
  expect(check('bpm', { amount: '+0', unit })).not.toHaveLength(0);
  expect(check('bpm', { amount: '+78.5', unit: '1' })).not.toHaveLength(0);
  expect(check('loopStartFrame', { amount: '+0', unit: '1' })).toEqual([]);
  expect(check('loopEndFrame', { amount: '+0', unit: '1' })).not.toHaveLength(0);
  expect(check('loopStartFrame', { amount: '+0.5', unit: '1' })).not.toHaveLength(0);
  expect(check('loopEndFrame', { amount: '+48000', lowerBound: '+47000', unit: '1' })).not.toHaveLength(0);
  expect(bundledRelease.properties['rezics:sourceRecording']?.targets).toEqual(['schema:MusicRecording']);
  expect(bundledRelease.types['rezics:AssetVersion']?.facets).toEqual(
    expect.arrayContaining(['rezics:sourceRecording', 'rezics:bpm', 'rezics:loopStartFrame', 'rezics:loopEndFrame']),
  );
  expect(bundledRelease.types['rezics:CreativeAsset']?.properties).not.toContain('rezics:sourceRecording');
});

test('asset measurements share native quantity and code filters while keeping distinct units', () => {
  const violations = (property: string, content: unknown) =>
    checkStatementInput({ property: { id: 'rezics:' + property }, value: { type: 'value', content } }, bundledRelease)
      .violations;
  for (const type of ['rezics:CreativeAsset', 'rezics:AssetVersion']) {
    expect(bundledRelease.types[type]?.facets).toEqual(
      expect.arrayContaining([
        'rezics:triangleCount',
        'rezics:usesRig',
        'rezics:usesTexture',
        'rezics:particleLifetime',
        'rezics:frameRate',
        'rezics:sampleRate',
        'rezics:uiFramework',
        'rezics:fontFamily',
      ]),
    );
  }
  const seconds = 'http://www.wikidata.org/entity/Q11574';
  expect(violations('triangleCount', { amount: '+30048', unit: '1' })).toEqual([]);
  expect(violations('triangleCount', { amount: '+3.5', unit: '1' })).not.toHaveLength(0);
  expect(violations('particleLifetime', { amount: '+3.8', unit: seconds })).toEqual([]);
  expect(violations('particleLifetime', { amount: '+0', unit: seconds })).not.toHaveLength(0);
  expect(violations('particleLifetime', { amount: '+3.8', unit: '1' })).not.toHaveLength(0);
  expect(violations('uiFramework', 'UI Toolkit')).toEqual([]);
  expect(violations('uiFramework', '  ')).not.toHaveLength(0);
  expect(bundledRelease.properties['rezics:usesMaterial']?.targets).toEqual([
    'rezics:AssetVersion',
    'rezics:CreativeAsset',
  ]);
  expect(bundledRelease.types['rezics:PackageRelease']?.facets).toContain('rezics:replacesAsset');
  expect(bundledRelease.types['rezics:GameElement']?.facets).toContain('rezics:partOfElement');
});

test('a material assignment can filter a variant by its exact mesh and primitive', () => {
  const version = '0193cb00-0001-7000-8000-000000000001';
  const material = '0193cb00-0001-7000-8000-000000000002';
  const address = 'rezics:meshPrimitive';
  const assignments = [value(address, '0/1'), value(address, '1/0')];
  const check = (property: string, qualifiers: unknown[]) =>
    checkStatementInput({ ...value(property, material), qualifiers, references }, bundledRelease).violations;
  expect(check('rezics:usesMaterial', assignments)).toEqual([]);
  expect(check('rezics:usesTexture', assignments)).not.toHaveLength(0);
  const filters = createFilterConstruction(bundledRelease);
  const find = (pair: string) =>
    filters.validateFilter({
      and: [
        { type: { in: ['rezics:CreativeAsset'] } },
        {
          statement: {
            property: 'rezics:variantOf',
            in: [version],
            qualifiers: [{ property: 'schema:position', in: ['2'] }],
          },
        },
        {
          statement: {
            property: 'rezics:usesMaterial',
            in: [material],
            qualifiers: [{ property: address, in: [pair] }],
          },
        },
      ],
    });
  expect(find('0/1')).toEqual([]);
  for (const pair of ['01/2', '1', '0/-1', '0/1/2']) {
    expect(find(pair)).not.toHaveLength(0);
    expect(check('rezics:usesMaterial', [value(address, pair)])).not.toHaveLength(0);
  }
});

test('package requirements can constrain one exact dependency, independently of contents', () => {
  const target = '0193cb00-0001-7000-8000-000000000001';
  const qualifier = value('rezics:versionConstraint', '>=1.4 <2');
  const edge = { ...value('rezics:requires', target), qualifiers: [qualifier] };
  const read = checkSubjectInput(
    {
      type: 'rezics:PackageRelease',
      labels: { en: 'Harbour lighting kit' },
      statements: { 'rezics:requires': [edge] },
    },
    bundledRelease,
  );
  expect(read.violations).toEqual([]);
  expect(read.targets.map(({ id }) => id)).toEqual([target]);
  expect(bundledRelease.properties['rezics:requires']?.targets).toContain('rezics:PackageRelease');
  expect(bundledRelease.properties['rezics:requires']?.targets).not.toContain('rezics:CreativeAsset');
  expect(bundledRelease.properties['rezics:includesAsset']?.targets).toEqual([
    'rezics:AssetVersion',
    'rezics:CreativeAsset',
  ]);
  expect(
    checkStatementInput({ ...edge, qualifiers: [qualifier, qualifier] }, bundledRelease).violations,
  ).toContainEqual({
    pointer: '/statement/qualifiers/1/property/id',
    code: 'out_of_range',
  });
});

test('introductions require a cited exact revision proposal on an existing Subject', () => {
  const id = 'rezics:aboutPost';
  const path = '/posts/0193d000-0000-7000-8000-000000002120/revisions/0193d000-0000-7000-8000-000000002140';
  const proposal = (text: string, language = 'zh-Hant') => ({
    property: { id },
    value: { type: 'value', content: { text, language } },
    references,
  });
  const check = (text: string, language?: string) =>
    checkStatementInput(proposal(text, language), bundledRelease).violations;
  expect(check(path)).toEqual([]);
  for (const invalid of [path + '?head=true', path.split('/revisions')[0]!, '/en' + path, path.replace('0193', '-')])
    expect(check(invalid).length).toBeGreaterThan(0);
  expect(check(path, 'zh-hant').length).toBeGreaterThan(0);
  for (const type of Object.values(bundledRelease.types))
    expect(type.properties).toEqual(expect.arrayContaining(['schema:abstract', id]));
  expect(
    checkSubjectInput(
      { type: 'schema:Person', labels: { en: 'Alex' }, statements: { [id]: [proposal(path)] } },
      bundledRelease,
    ).violations,
  ).toContainEqual({ pointer: '/statements/rezics:aboutPost', code: 'unsupported' });
});
