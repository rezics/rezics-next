import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

// Credits, characters, series membership, genres and keywords used to browse launch works.
const reverseLookupFacets = [
  'schema:author',
  'schema:illustrator',
  'schema:director',
  'schema:musicBy',
  'schema:producer',
  'schema:productionCompany',
  'wdt:P58',
  'wdt:P178',
  'wdt:P725',
  'schema:publisher',
  'schema:translator',
  'schema:contributor',
  'schema:character',
  'wdt:P179',
  'schema:genre',
  'schema:keywords',
];

// Exact releases prioritize version and parent over the series and genre of their parent work.
const relatedRecordFacets: Record<string, string[]> = {
  'rezics:AssetVersion': [
    'schema:encodingFormat',
    'rezics:versionLabel',
    'rezics:assetKind',
    'rezics:licenseName',
    'rezics:versionOfAsset',
    'schema:keywords',
    'schema:author',
    'schema:contributor',
    'rezics:assetUsedIn',
    'rezics:depicts',
    'rezics:realizes',
    'rezics:usesAsset',
    'rezics:variantOf',
    'schema:isBasedOn',
    'rezics:compatibleWith',
    'schema:datePublished',
    'schema:inLanguage',
    'rezics:distributedOn',
    'rezics:assetSubtype',
    'rezics:creationTool',
    'rezics:triangleCount',
    'rezics:vertexCount',
    'rezics:meshCount',
    'rezics:materialCount',
    'rezics:boneCount',
    'rezics:morphTargetCount',
    'rezics:lodLevel',
    'rezics:uvSetCount',
    'rezics:skinningMethod',
    'rezics:pixelWidth',
    'rezics:pixelHeight',
    'rezics:colorSpace',
    'rezics:bitDepth',
    'rezics:textureChannel',
    'rezics:alphaMode',
    'rezics:textureCompression',
    'rezics:shaderLanguage',
    'rezics:renderPipeline',
    'rezics:shadingModel',
    'rezics:frameRate',
    'rezics:frameCount',
    'rezics:clipDuration',
    'rezics:loopMode',
    'rezics:spriteColumns',
    'rezics:spriteRows',
    'rezics:maxParticles',
    'rezics:particleLifetime',
    'rezics:emissionRate',
    'rezics:simulationSpace',
    'rezics:blendMode',
    'rezics:sampleRate',
    'rezics:audioChannels',
    'rezics:audioCodec',
    'rezics:uiFramework',
    'rezics:fontFamily',
    'rezics:fontWeight',
    'rezics:scriptLanguage',
    'rezics:projectionMode',
    'rezics:usesRig',
    'rezics:usesTexture',
    'rezics:usesMaterial',
    'rezics:usesShader',
    'rezics:animatedBy',
    'rezics:replacesAsset',
    'rezics:hasFile',
  ],
  'rezics:PackageRelease': [
    'rezics:versionLabel',
    'rezics:releaseOfPackage',
    'rezics:packageKind',
    'schema:keywords',
    'rezics:packagesWork',
    'rezics:includesAsset',
    'rezics:includesPackage',
    'rezics:requires',
    'rezics:compatibleWith',
    'rezics:provides',
    'rezics:conflictsWith',
    'rezics:licenseName',
    'schema:encodingFormat',
    'schema:author',
    'schema:contributor',
    'schema:datePublished',
    'schema:inLanguage',
    'rezics:distributedOn',
    'rezics:replacesAsset',
    'rezics:hasFile',
    'rezics:recommends',
    'rezics:suggests',
    'rezics:replacesPackage',
  ],
  'schema:MediaObject': ['schema:encodingFormat', 'wdt:P3575', 'wdt:P4092'],
  'schema:MusicRelease': [
    'schema:releaseOf',
    'schema:byArtist',
    'schema:datePublished',
    'wdt:P437',
    'schema:recordLabel',
    'schema:inLanguage',
    'rezics:distributedOn',
  ],
  'schema:MusicRecording': [
    'schema:byArtist',
    'schema:recordingOf',
    'schema:datePublished',
    'schema:duration',
    'schema:inLanguage',
    'rezics:distributedOn',
  ],
};

// A release, edition or episode points at its work with one of these properties.
const workLinks = ['schema:exampleOfWork', 'schema:isPartOf', 'schema:partOfSeason'];

test('every launch work type registers its credits, characters, series, genres and keywords as facets', () => {
  const omissions: string[] = [];
  for (const [key, type] of Object.entries(bundledRelease.types)) {
    if (!type.bases.includes('schema:CreativeWork')) continue;
    if (relatedRecordFacets[key]) {
      expect(type.facets, key).toEqual(relatedRecordFacets[key]!);
      continue;
    }
    const missing = reverseLookupFacets.filter((property) => {
      // An edition's genre, keywords and series belong to its work. Readers reach the edition through exampleOfWork.
      if (
        key === 'bf:Instance' &&
        (property === 'schema:genre' || property === 'schema:keywords' || property === 'wdt:P179')
      )
        return false;
      return type.properties.includes(property) && !type.facets.includes(property);
    });
    if (missing.length === 0) continue;
    // Retain all sixteen original browse facets alongside comparisons and distribution.
    const browseFacets = type.facets.filter(
      (facet) => facet !== 'rezics:stylisticallyComparableTo' && facet !== 'rezics:distributedOn',
    );
    if (browseFacets.length !== 16) omissions.push(`${key} (${type.facets.length}): ${missing.join(', ')}`);
  }
  expect(omissions).toEqual([]);
});

test('release, edition and episode types register the link to their work as a facet', () => {
  const releaseTypes = ['bf:Instance', 'schema:Episode', 'wd:Q20631656'];
  for (const key of releaseTypes) expect(bundledRelease.types[key]).toBeDefined();

  const omissions: string[] = [];
  for (const [key, type] of Object.entries(bundledRelease.types)) {
    const links = workLinks.filter((property) => type.properties.includes(property));
    if (releaseTypes.includes(key)) expect(links.length).toBeGreaterThan(0);
    const missing = links.filter((property) => !type.facets.includes(property));
    if (missing.length > 0) omissions.push(`${key}: ${missing.join(', ')}`);
  }
  expect(omissions).toEqual([]);
});
