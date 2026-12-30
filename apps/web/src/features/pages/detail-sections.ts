import type { View } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';

// These are display choices. Admission, rank, language and evidence stay with the statement reader.
const topics = {
  basic: [
    'schema:name',
    'schema:alternateName',
    'schema:alternateHeadline',
    'schema:inLanguage',
    'wdt:P7937',
    'schema:wordCount',
    'schema:numberOfPages',
    'schema:duration',
    'rezics:videoForm',
    'schema:creativeWorkStatus',
    'schema:episodeNumber',
    'schema:numberOfEpisodes',
    'wdt:P2635',
    'schema:abstract',
    'schema:text',
  ],
  biography: [
    'schema:birthDate',
    'schema:deathDate',
    'schema:gender',
    'wdt:P106',
    'schema:knowsLanguage',
    'schema:affiliation',
    'rezics:characterAge',
    'rezics:characterBirthday',
    'wdt:P1853',
  ],
  creation: [
    'schema:author',
    'schema:creator',
    'schema:illustrator',
    'schema:editor',
    'schema:translator',
    'schema:director',
    'wdt:P58',
    'schema:producer',
    'schema:productionCompany',
    'wdt:P178',
    'schema:maintainer',
    'schema:byArtist',
    'schema:musicBy',
    'schema:lyricist',
    'wdt:P6942',
    'rezics:creationTool',
    'schema:dateCreated',
    'rezics:background',
  ],
  history: [
    'schema:startDate',
    'schema:datePublished',
    'schema:endDate',
    'schema:dateModified',
    'schema:publisher',
    'schema:recordLabel',
    'wdt:P1433',
    'wdt:P449',
    'wdt:P437',
    'rezics:distributedOn',
    'schema:version',
    'schema:softwareVersion',
    'rezics:versionLabel',
    'rezics:history',
  ],
  preparation: [
    'schema:recipeYield',
    'schema:cookTime',
    'schema:suitableForDiet',
    'schema:recipeIngredient',
    'schema:recipeInstructions',
  ],
  gameplay: ['schema:numberOfPlayers', 'schema:gamePlatform', 'wdt:P408', 'wdt:P2899'],
  setting: ['wdt:P840', 'schema:contentLocation', 'schema:location', 'schema:containedInPlace'],
  characters: ['schema:character', 'wdt:P453', 'schema:spokenByCharacter'],
  credits: ['schema:actor', 'wdt:P161', 'wdt:P725', 'schema:performer', 'wdt:P1303', 'schema:contributor'],
  impact: ['wdt:P166', 'schema:award', 'rezics:culturalImpact'],
  classification: [
    'schema:genre',
    'schema:keywords',
    'wdt:P31',
    'skos:broader',
    'skos:inScheme',
    'skos:closeMatch',
    'foaf:focus',
  ],
  contents: ['bf:hasPart', 'schema:track', 'rezics:chapter', 'rezics:firstPart', 'rezics:lastPart'],
  editions: [
    'schema:exampleOfWork',
    'schema:releaseOf',
    'rezics:representativeEdition',
    'rezics:releaseGroup',
    'rezics:editionCounterpart',
    'rezics:releaseOfSoftware',
    'rezics:releaseOfPackage',
    'rezics:releaseOfAIModel',
    'rezics:currentSoftwareRelease',
    'rezics:releaseSupersedes',
    'rezics:versionOfAsset',
  ],
  relations: ['schema:isPartOf', 'wdt:P179', 'schema:isBasedOn', 'wdt:P144', 'schema:about'],
  requirements: [
    'rezics:gameMinimumSystemRequirements',
    'rezics:gameRecommendedSystemRequirements',
    'rezics:compatibleWith',
    'rezics:requires',
    'rezics:conflictsWith',
    'rezics:provides',
    'rezics:recommends',
    'rezics:suggests',
  ],
  technical: [
    'schema:encodingFormat',
    'schema:width',
    'schema:height',
    'schema:weight',
    'wdt:P186',
    'wdt:P3575',
    'schema:sha256',
    'wdt:P4092',
    'rezics:codec',
    'rezics:fileQuality',
  ],
  rights: [
    'schema:license',
    'rezics:licenseName',
    'rezics:softwareLicense',
    'schema:copyrightNotice',
    'schema:acquireLicensePage',
  ],
  gallery: [
    'schema:image',
    'rezics:galleryImage',
    'rezics:galleryVideo',
    'rezics:galleryArtwork',
    'schema:associatedMedia',
  ],
  other: [],
  identifiers: ['schema:isbn', 'schema:gtin', 'schema:catalogNumber', 'schema:identifier', 'schema:sameAs'],
  links: [
    'schema:url',
    'rezics:watchUrl',
    'wdt:P973',
    'schema:citation',
    'rezics:furtherReading',
    'rezics:furtherReadingUrl',
    'rezics:editorialNote',
  ],
};

export type DetailTopic = keyof typeof topics;
const order = Object.keys(topics) as DetailTopic[];
const fields = new Map<string, DetailTopic>();
for (const topic of order) for (const property of topics[topic]) fields.set(property, topic);

const media = [
  'schema:Movie',
  'rezics:VideoWork',
  'schema:TVSeries',
  'schema:TVSeason',
  'schema:Episode',
  'rezics:AnimeRelease',
];
const literary = [
  'schema:Book',
  'schema:Chapter',
  'bf:Instance',
  'schema:BookSeries',
  'schema:ComicSeries',
  'schema:PublicationVolume',
];
const interactive = [
  'schema:VideoGame',
  'rezics:GameEdition',
  'rezics:GameBundle',
  'schema:SoftwareApplication',
  'rezics:SoftwareRelease',
  'wd:Q20631656',
  'wd:Q209163',
];
const people = ['schema:Person', 'schema:Organization', 'wd:Q95074'];
const music = ['schema:MusicRecording', 'schema:MusicComposition', 'schema:MusicAlbum', 'schema:MusicRelease'];
const assets = ['rezics:AssetVersion', 'rezics:CreativeAsset', 'rezics:PackageRelease', 'rezics:Package'];

function topicFor(type: string, property: string, datatype: string): DetailTopic {
  if (property === 'schema:abstract' && people.includes(type)) return 'biography';
  if (property === 'schema:inLanguage' && type === 'bf:Instance') return 'history';
  if (property === 'schema:translator' && type === 'bf:Instance') return 'history';
  if (property === 'schema:performer' && music.includes(type)) return 'creation';
  const known = fields.get(property);
  if (known) return known;
  if (datatype === 'external-id') return 'identifiers';
  if (datatype === 'media') return 'gallery';
  if (datatype === 'url') return 'links';
  if (datatype === 'wikibase-item') return 'relations';
  if (datatype === 'time') return 'history';
  if (assets.includes(type) || property.startsWith('rezics:gameRequirement')) return 'technical';
  return 'other';
}

export function detailSections<T>(type: string, rows: ReadonlyMap<string, T>, datatype: (property: string) => string) {
  const sections = new Map<DetailTopic, T[]>();
  // Use topic order for named properties and preserve native order for extensions and repeated values.
  const add = (property: string, row: T) => {
    const topic = topicFor(type, property, datatype(property));
    const section = sections.get(topic);
    if (section) section.push(row);
    else sections.set(topic, [row]);
  };
  for (const property of fields.keys()) if (rows.has(property)) add(property, rows.get(property)!);
  for (const [property, row] of rows) if (!fields.has(property)) add(property, row);
  return order.flatMap((topic) => {
    const content = sections.get(topic);
    return content ? [{ topic, content }] : [];
  });
}

export const detailDestinations: Partial<Record<DetailTopic, readonly View[]>> = {
  creation: ['credits'],
  credits: ['credits'],
  contents: ['contents'],
  characters: ['characters'],
  relations: ['relations'],
  editions: ['editions', 'releases'],
  requirements: ['requirements'],
  gallery: ['gallery'],
};

export function editionView(type: string) {
  return literary.includes(type) ? 'editions' : 'releases';
}

export function detailTitle(topic: DetailTopic, type: string, locale: string): string {
  const o = { locale: locale as never };
  switch (topic) {
    case 'basic':
      return m.subject_detail_basic({}, o);
    case 'biography':
      return type === 'schema:Organization' ? m.subject_about({}, o) : m.people_biography_title({}, o);
    case 'creation':
      if (media.includes(type)) return m.subject_detail_production({}, o);
      if (interactive.includes(type)) return m.subject_detail_development({}, o);
      if (music.includes(type)) return m.subject_detail_recording({}, o);
      if (literary.includes(type)) return m.subject_detail_creation({}, o);
      return m.subject_detail_background({}, o);
    case 'history':
      if (literary.includes(type)) return m.subject_detail_publication({}, o);
      if (media.includes(type) || music.includes(type) || interactive.includes(type))
        return m.subject_detail_release({}, o);
      return m.subject_detail_history({}, o);
    case 'preparation':
      return m.subject_detail_preparation({}, o);
    case 'gameplay':
      return m.subject_detail_gameplay({}, o);
    case 'setting':
      return literary.includes(type) || media.includes(type) || type === 'schema:VideoGame'
        ? m.subject_detail_setting({}, o)
        : m.subject_detail_location({}, o);
    case 'characters':
      return m.subject_characters({}, o);
    case 'credits':
      return media.includes(type) ? m.subject_detail_cast({}, o) : m.subject_credits({}, o);
    case 'impact':
      return m.subject_detail_impact({}, o);
    case 'classification':
      return m.subject_classification({}, o);
    case 'contents':
      return m.subject_contents({}, o);
    case 'editions':
      return editionView(type) === 'editions' ? m.subject_editions({}, o) : m.subject_releases({}, o);
    case 'relations':
      return m.subject_relations({}, o);
    case 'requirements':
      return m.subject_requirements({}, o);
    case 'technical':
      return m.catalogue_technical_details({}, o);
    case 'rights':
      return m.subject_detail_rights({}, o);
    case 'gallery':
      return m.subject_gallery({}, o);
    case 'identifiers':
      return m.catalogue_file_identifiers({}, o);
    case 'links':
      return m.sources_external_links({}, o);
    case 'other':
      return m.subject_detail_other({}, o);
  }
}
