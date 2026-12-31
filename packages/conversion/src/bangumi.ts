import { types as utilTypes } from 'node:util';
import {
  checkBatchWrite,
  type BatchCommand,
  type BatchReference,
  type BatchStatement,
  type FieldGroup,
} from '@rezics/definitions/bulk';
import { checkMediaImportRequest, type MediaImportRequest } from '@rezics/definitions/media-import';
import { ConversionError, type ConversionInput, type ConvertedRecord } from './index.ts';
import { bangumiEditionFactsWithheldOnWork, parseBangumiBookInfobox } from './bangumi-book-profile.ts';
import { bangumiPublicationTime, isAdmittedBangumiType, selectBangumiProfile } from './bangumi-subject-profile.ts';
import { extractBangumiGameNames } from './bangumi-game-names.ts';
import { bangumiDiagnosticLimit, extractBangumiTVAnimeEvidence } from './bangumi-subject-names.ts';
import { bangumiGamePublication } from './bangumi-game-publication.ts';
import { bangumiGamePlayerCount, scanBangumiGameInfobox } from './bangumi-game-player-count.ts';
import { bangumiGameSourceGenreKey, convertBangumiGameSourceGenres } from './bangumi-game-source-genres.ts';
import {
  projectBangumiGameWebDestinations,
  type BangumiGameDestinationEvidence,
} from './bangumi-game-web-destinations.ts';
import { bangumiTelevisionRun } from './bangumi-television-run.ts';
import { bangumiGameEnvironment } from './bangumi-game-environment.ts';
import {
  checkCoverIntent,
  bangumiPublicTagScheme,
  reviewedReferenceKey,
  commandKey,
  safeSourceUrl,
  sourceDigest,
  sourceEnvelope,
  textDocument,
  type ConversionContext,
} from './support.ts';

export const converter_revision = 'bangumi@18';

// Only these source fields are visited. Unknown/private subtrees are never traversed.
// Projection bytes <=64 KiB; tags <=64 x 200 characters; titles <=500 characters;
// summary <=32 KiB INCLUDING the Text snapshot; infobox <=64 KiB. No truncation.
// Thirteen projected top-level fields; at most 127 commands, 24 distinct Game
// names, 16 Game destinations, one cover intent, and one citation envelope per statement with at most two URL parts.
type IgnoredRecord = { id: number; type: 3 | 6 };
type NormalizedRecord = {
  id: number;
  type: 1 | 2 | 3 | 4 | 6;
  name: string;
  name_cn?: string;
  summary?: string;
  images?: { large: string };
  tags?: { name: string }[];
  meta_tags?: string[];
  platform?: string;
  series?: boolean;
  infobox?: string;
  nsfw?: boolean;
  date?: string;
};
type DeferredCover = Omit<MediaImportRequest, 'containerId'>;
export type BangumiConversion = ConvertedRecord<BatchCommand> & {
  outcome: 'converted' | 'ignored';
  record_revision: string;
  digest: string;
  /** Sanitized source payload, suitable for a later pure target-binding call. */
  normalizedRecord: NormalizedRecord | IgnoredRecord;
  /** Deferred assets have no container; only mediaImportIntents are executable. */
  coverAssets: DeferredCover[];
  mediaImportIntents: MediaImportRequest[];
  gameWebDestinationEvidence?: readonly BangumiGameDestinationEvidence[];
  sourceMetadata: {
    recordUrl: string;
    summary: { language: string; takedownEligible: true };
    cover: { role: 'cover'; creditLine: string; takedownEligible: true };
  };
};

function invalid(pointer: string, code = 'invalid_record'): never {
  throw new ConversionError(code, pointer);
}
function object(value: unknown, pointer: string): object {
  if (value === null || typeof value !== 'object' || utilTypes.isProxy(value) || Array.isArray(value)) invalid(pointer);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) invalid(pointer);
  return value;
}
// Data descriptors prevent source getters/toJSON from becoming conversion policy.
function own(value: object, key: string, pointer: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor) return undefined;
  if (!descriptor.enumerable || !('value' in descriptor)) invalid(pointer);
  return descriptor.value;
}
function string(value: unknown, pointer: string, max: number, empty = false): string {
  if (typeof value !== 'string' || value.length > max || !value.isWellFormed() || (!empty && !value.trim()))
    invalid(pointer);
  return value;
}
/** Archive dumps store platform ids; the public subject document stores type_cn/type/alias. */
function platformCode(value: unknown, pointer: string): string {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) invalid(pointer);
    return String(value);
  }
  return string(value, pointer, 500, true);
}
function normalize(input: ConversionInput): NormalizedRecord | IgnoredRecord {
  const raw = object(input.record, '');
  const get = (key: string) => own(raw, key, `/${key}`);
  const id = get('id');
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || String(id) !== input.external_id)
    invalid('/id', 'invalid_identifier');
  const type = get('type');
  if (typeof type !== 'number' || !isAdmittedBangumiType(type)) invalid('/type', 'unsupported_type');
  // Prior ignored 3/6 projections stored only identity. Missing name keeps that seam.
  if ((type === 3 || type === 6) && Object.getOwnPropertyDescriptor(raw, 'name') === undefined) return { id, type };
  const record: NormalizedRecord = { id, type, name: string(get('name'), '/name', 500) };
  const chinese = get('name_cn');
  if (chinese !== undefined) record.name_cn = string(chinese, '/name_cn', 500, true);
  const summary = get('summary');
  if (summary !== undefined) record.summary = string(summary, '/summary', 32_768, true);
  const images = get('images');
  if (images !== undefined) {
    const large = own(object(images, '/images'), 'large', '/images/large');
    if (large !== undefined) {
      try {
        record.images = { large: safeSourceUrl(large, ['lain.bgm.tv']) };
      } catch {
        invalid('/images/large', 'invalid_cover_url');
      }
    }
  }
  const tags = get('tags');
  if (tags !== undefined) {
    if (utilTypes.isProxy(tags) || !Array.isArray(tags) || Object.getPrototypeOf(tags) !== Array.prototype)
      invalid('/tags');
    const length: unknown = Object.getOwnPropertyDescriptor(tags, 'length')?.value;
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length > 64)
      invalid('/tags', 'invalid_record_tag_limit');
    record.tags = [];
    for (let i = 0; i < length; i++) {
      const tag = object(own(tags, String(i), `/tags/${i}`), `/tags/${i}`);
      record.tags.push({ name: string(own(tag, 'name', `/tags/${i}/name`), `/tags/${i}/name`, 200) });
    }
  }
  const metaTags = get('meta_tags');
  if (metaTags !== undefined) {
    if (utilTypes.isProxy(metaTags) || !Array.isArray(metaTags) || Object.getPrototypeOf(metaTags) !== Array.prototype)
      invalid('/meta_tags');
    const length: unknown = Object.getOwnPropertyDescriptor(metaTags, 'length')?.value;
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length > 64)
      invalid('/meta_tags', 'invalid_record_tag_limit');
    record.meta_tags = [];
    for (let i = 0; i < length; i++)
      record.meta_tags.push(string(own(metaTags, String(i), `/meta_tags/${i}`), `/meta_tags/${i}`, 200));
  }
  const platform = get('platform');
  if (platform !== undefined) record.platform = platformCode(platform, '/platform');
  const series = get('series');
  if (series !== undefined) {
    if (typeof series !== 'boolean') invalid('/series');
    record.series = series;
  }
  for (const key of ['infobox', 'date'] as const) {
    const value = get(key);
    if (value !== undefined) record[key] = string(value, `/${key}`, key === 'infobox' ? 65_536 : 500, true);
  }
  const nsfw = get('nsfw');
  if (nsfw !== undefined) {
    if (typeof nsfw !== 'boolean') invalid('/nsfw');
    record.nsfw = nsfw;
  }
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > 65_536) invalid('', 'invalid_record_byte_limit');
  return record;
}

function citedPublicationDate(record: NormalizedRecord): boolean {
  return (
    (record.type === 1 || record.type === 3 || record.type === 6) &&
    !!record.date?.trim() &&
    !!bangumiPublicationTime(record.date.trim())
  );
}

function retainedFieldDiagnostics(
  record: NormalizedRecord,
  nameDiagnostics: readonly { pointer: string; code: string }[],
  handledInfobox = false,
): { pointer: string; code: string }[] {
  const citedDate = citedPublicationDate(record);
  const parsed = record.type === 1 ? parseBangumiBookInfobox(record.infobox) : undefined;
  const retained: { pointer: string; code: string }[] = (
    ['tags', 'platform', 'series', 'infobox', 'nsfw', 'date'] as const
  )
    .filter((field) => record[field] !== undefined)
    .filter((field) => field !== 'date' || !citedDate)
    .filter((field) => field !== 'infobox' || (!handledInfobox && record.type !== 1))
    .map((field) => ({
      pointer: `/${field}`,
      code:
        field === 'date'
          ? 'unsupported_date_mapping'
          : field === 'platform' && record.type !== 2
            ? 'source_platform_selects_profile'
            : field === 'series'
              ? 'source_series_selects_profile'
              : field === 'infobox'
                ? 'unsupported_infobox_mapping'
                : `catalogue_has_no_${field}_property`,
    }));
  if (parsed) {
    retained.push(
      ...parsed.omitted.map((item) => ({ pointer: `/infobox/${item.key}`, code: item.reason })),
      ...bangumiEditionFactsWithheldOnWork(parsed),
    );
  }
  return [...nameDiagnostics, ...retained];
}

function boundedDiagnostics(diagnostics: readonly { pointer: string; code: string }[]) {
  return diagnostics.length <= bangumiDiagnosticLimit
    ? diagnostics
    : [
        ...diagnostics.slice(0, bangumiDiagnosticLimit - 1),
        { pointer: '/record', code: 'additional_conversion_omissions' },
      ];
}

/** Pure conversion: one bootstrap, or candidates bound to an actual resolved subject. */
export function convertBangumi(
  input: ConversionInput,
  context: ConversionContext = {},
  options: { readonly converterRevision?: string } = {},
): BangumiConversion {
  try {
    return convert(input, context, options.converterRevision ?? converter_revision);
  } catch (error) {
    if (error instanceof ConversionError) throw error;
    // Never expose a source scalar (or a hostile thrown value) through diagnostics.
    invalid('', 'invalid_record_or_context');
  }
}

function convert(input: ConversionInput, context: ConversionContext, revision: string): BangumiConversion {
  const record = normalize(input);
  const digest = sourceDigest(record);
  const sourceId = context.source === undefined ? 'bangumi' : context.source;
  const metadata = {
    source: sourceId,
    external_id: input.external_id,
    record_revision: input.record_revision ?? 'unversioned',
    converter_revision: revision,
    digest,
  };
  const envelope = (group: FieldGroup) => sourceEnvelope(metadata, group);
  const recordUrl = `https://bgm.tv/subject/${input.external_id}`;
  const sourceMetadata: BangumiConversion['sourceMetadata'] = {
    recordUrl,
    summary: { language: 'und', takedownEligible: true },
    cover: { role: 'cover', creditLine: '(c) rights holder via Bangumi', takedownEligible: true },
  };
  if (!('name' in record)) {
    // No command will validate the envelope on this path; apply the same bounds.
    envelope('facts');
    return {
      ...metadata,
      source: 'bangumi',
      outcome: 'ignored',
      normalizedRecord: record,
      proposals: [],
      diagnostics: [{ pointer: '/type', code: 'ignored_identity_only_projection' }],
      coverAssets: [],
      mediaImportIntents: [],
      sourceMetadata,
    };
  }
  const profile = selectBangumiProfile(record);
  if (profile.outcome !== 'selected') {
    envelope('facts');
    return {
      ...metadata,
      source: 'bangumi',
      outcome: 'ignored',
      normalizedRecord: record,
      proposals: [],
      diagnostics: [
        {
          pointer: '/platform',
          code: profile.outcome,
        },
      ],
      coverAssets: [],
      mediaImportIntents: [],
      sourceMetadata,
    };
  }
  const references = (urls: string[] = [recordUrl]): BatchReference[] => [
    {
      parts: urls.map((url) => ({ property: { id: 'schema:url' }, value: { type: 'value', content: url } })),
    },
  ];
  const key = (field: string, group: FieldGroup) =>
    commandKey([
      sourceId,
      input.external_id,
      metadata.record_revision,
      digest,
      revision,
      group,
      field,
      context.subjectId ?? 'bootstrap',
    ]);
  const fact = (property: string, content: unknown): BatchStatement => ({
    property: { id: property },
    value: { type: 'value', content },
    references: references(),
  });
  const bookTitleProfile = record.type === 1 && profile.type === 'schema:Book';
  const game = profile.type === 'schema:VideoGame';
  const gameNames = record.type === 4 ? extractBangumiGameNames(record) : undefined;
  const extractedFields = gameNames ? undefined : extractBangumiTVAnimeEvidence(record, profile.type);
  const extractedNames = gameNames ?? extractedFields!;
  const television = extractedFields?.televisionRun ?? bangumiTelevisionRun(record);
  const nameFields = new Map<BatchStatement, string>();
  const websiteFields = new Map<BatchStatement, string>();
  const facts = [fact('wdt:P5732', input.external_id)];
  for (const name of extractedNames.names) {
    const statement = fact(name.property, { language: name.language, text: name.text });
    if (bookTitleProfile && name.pointer.startsWith('/infobox/'))
      nameFields.set(statement, `name:${name.pointer}:${name.property}:${name.language}:${name.text}`);
    facts.push(statement);
  }
  for (const website of extractedFields?.officialWebsites ?? []) {
    const statement = fact('schema:url', website.url);
    websiteFields.set(statement, `official-website:${website.url}`);
    facts.push(statement);
  }
  facts.push(...(extractedFields?.workEvidence ?? []).map((item) => fact(item.property, item.value)));
  const gameWebDestinations = game ? projectBangumiGameWebDestinations(record.infobox) : undefined;
  const gameDestinationKeys = new Map<number, string>();
  for (const destination of gameWebDestinations?.destinations ?? []) {
    gameDestinationKeys.set(facts.length, `game-destination:${destination.field}:${destination.pointer}`);
    facts.push({
      ...fact(destination.property, destination.url),
      references: references([recordUrl, `${recordUrl}#${destination.pointer}`]),
    });
  }
  if (profile.type !== 'schema:SoftwareApplication' && record.meta_tags?.includes('后宫')) {
    const reference = reviewedReferenceKey(bangumiPublicTagScheme, '后宫');
    const dictionary = context.resolvedReferences;
    if (dictionary && (typeof dictionary !== 'object' || utilTypes.isProxy(dictionary)))
      invalid('', 'invalid_reference_context');
    const descriptor = dictionary ? Object.getOwnPropertyDescriptor(dictionary, reference) : undefined;
    if (descriptor && (!('value' in descriptor) || !descriptor.enumerable)) invalid('', 'invalid_reference_context');
    const concept: unknown = descriptor?.value;
    if (concept !== undefined) {
      if (
        typeof concept !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(concept)
      )
        invalid('', 'invalid_reference_context');
      facts.push({
        ...fact('schema:keywords', concept),
        qualifiers: [
          { property: { id: 'rezics:spoilerLevel' }, value: { type: 'value', content: { amount: '0', unit: '1' } } },
        ],
      });
    }
  }
  let document;
  if (record.summary) {
    try {
      document = textDocument(record.summary);
    } catch {
      invalid('/summary', 'invalid_record_summary_document_limit');
    }
  }
  const gameInfobox = scanBangumiGameInfobox(record);
  const playerCount = game
    ? bangumiGamePlayerCount(record, gameInfobox, { handledFields: [bangumiGameSourceGenreKey] })
    : { facts: [], diagnostics: [], handledInfobox: false };
  const gamePublication = bangumiGamePublication(record, gameInfobox);
  const gameSourceGenres = game
    ? convertBangumiGameSourceGenres(record, metadata, recordUrl, context, gameInfobox)
    : { proposals: [], diagnostics: [] };
  let environment;
  try {
    environment = game
      ? bangumiGameEnvironment(record, context)
      : { facts: [], diagnostics: [], handledInfobox: false };
  } catch (error) {
    if (error instanceof TypeError && error.message === 'invalid_reference_context')
      invalid('', 'invalid_reference_context');
    throw error;
  }
  const proposals: BatchCommand[] = [];
  const propose = (
    statement: BatchStatement,
    group: FieldGroup,
    field: string,
  ): Extract<BatchCommand, { op: 'propose' }> => ({
    op: 'propose',
    key: key(field, group),
    source: envelope(group),
    subject: context.subjectId!,
    statement,
  });
  if (context.subjectId === undefined) {
    const labels: Record<string, string> = { und: record.name };
    if (record.name_cn?.trim()) labels.zh = record.name_cn;
    proposals.push({
      op: 'create',
      key: key('bootstrap', 'facts'),
      source: envelope('facts'),
      subject: { type: profile.type, labels },
    });
  } else {
    for (const [index, statement] of facts.entries()) {
      const property = statement.property.id;
      const content = statement.value.type === 'value' ? statement.value.content : undefined;
      const field =
        nameFields.get(statement) ??
        websiteFields.get(statement) ??
        gameDestinationKeys.get(index) ??
        ((property === 'schema:name' || property === 'schema:alternateName') &&
        content &&
        typeof content === 'object' &&
        'language' in content &&
        'text' in content
          ? `name:${property}:${String(content.language)}:${String(content.text)}`
          : `fact:${index}`);
      proposals.push(propose(statement, 'facts', field));
    }
    if (record.type === 1 || record.type === 3 || record.type === 6) {
      const published = record.date?.trim() ? bangumiPublicationTime(record.date.trim()) : undefined;
      if (published) proposals.push(propose(fact('schema:datePublished', published), 'facts', 'date'));
    }
    for (const item of television.facts)
      proposals.push(propose(fact(item.property, item.content), 'facts', item.field));
    for (const item of playerCount.facts) {
      const statement: BatchStatement = item.qualifier
        ? { ...fact(item.property, item.content), qualifiers: [item.qualifier] }
        : fact(item.property, item.content);
      proposals.push(propose(statement, 'facts', item.field));
    }
    for (const item of environment.facts) {
      let cited = recordUrl;
      try {
        const parsed = new URL(recordUrl);
        parsed.hash = item.citationPath;
        cited = parsed.href;
      } catch {
        cited = recordUrl;
      }
      proposals.push(
        propose(
          {
            property: { id: item.property },
            value: { type: 'value', content: item.content },
            ...(item.qualifiers
              ? {
                  qualifiers: item.qualifiers.map((qualifier) => ({
                    property: { id: qualifier.property },
                    value: { type: 'value' as const, content: qualifier.content },
                  })),
                }
              : {}),
            references: references([cited]),
          },
          'facts',
          item.field,
        ),
      );
    }
    for (const item of gamePublication.facts)
      proposals.push(propose(fact(item.property, item.content), 'facts', item.field));
    proposals.push(...gameSourceGenres.proposals);
    if (document) {
      proposals.push({
        ...propose(fact('schema:abstract', { language: 'und', document }), 'summary', 'summary'),
        rights: {
          license: 'CC-BY-SA-3.0',
          obligations: ['cc:Attribution', 'cc:ShareAlike'],
          attribution: `Bangumi contributors (${recordUrl})`,
        },
      });
    }
  }
  const coverAssets: DeferredCover[] = [];
  const mediaImportIntents: MediaImportRequest[] = [];
  if (record.images) {
    const sourceUrl = record.images.large;
    const asset: DeferredCover = {
      sourceUrl,
      credit: {
        rightsHolder: '(c) rights holder',
        via: { name: 'Bangumi', url: recordUrl },
        license: 'LicenseRef-unknown',
        obligations: [],
      },
      provenance: { ...envelope('cover'), field_group: 'cover', references: references([recordUrl, sourceUrl]) },
    };
    coverAssets.push(asset);
    if (context.subjectId !== undefined) {
      const intent = { containerId: context.subjectId, ...asset };
      if ((typeof context.subjectId === 'string' ? checkCoverIntent : checkMediaImportRequest)(intent).length)
        invalid('', 'invalid_media_import_context');
      mediaImportIntents.push(intent);
      const media = context.mediaIds?.[sourceUrl];
      if (media !== undefined)
        proposals.push(
          propose(
            {
              property: { id: 'schema:image' },
              value: { type: 'value', content: media },
              references: asset.provenance.references,
            },
            'cover',
            `cover:${media}`,
          ),
        );
    }
  }
  if (checkBatchWrite({ commands: proposals }).length) invalid('', 'invalid_record_proposals');
  return {
    ...metadata,
    source: 'bangumi',
    outcome: 'converted',
    proposals,
    digest,
    normalizedRecord: record,
    // These source-only fields have no declared mapping in this converter. Their
    // values are retained only in normalizedRecord, never invented catalogue slots.
    diagnostics: [
      ...boundedDiagnostics([
        ...retainedFieldDiagnostics(
          record,
          extractedNames.diagnostics,
          television.handledInfobox ||
            playerCount.handledInfobox ||
            environment.handledInfobox ||
            gameWebDestinations?.handledInfobox === true ||
            bookTitleProfile,
        ),
        ...television.diagnostics,
        ...playerCount.diagnostics,
        ...environment.diagnostics,
        ...gamePublication.diagnostics,
        ...gameSourceGenres.diagnostics,
        ...(gameWebDestinations?.diagnostics ?? []),
      ]),
    ],
    coverAssets,
    mediaImportIntents,
    ...(gameWebDestinations?.evidence.length ? { gameWebDestinationEvidence: gameWebDestinations.evidence } : {}),
    sourceMetadata,
  };
}

export {
  bangumiGameEnvironment,
  bangumiGameEnvironmentForeignHost,
  bangumiGameEnvironmentReferenceKey,
  bangumiGameEnvironmentSourceHost,
  type BangumiGameEnvironmentProperty,
} from './bangumi-game-environment.ts';
export { bangumiGameType, isBangumiVideoGame } from './bangumi-subject-profile.ts';
export { selectBangumiBookProfile, type BangumiBookGrain } from './bangumi-book-profile.ts';
export {
  bangumiGameSourceGenreReference,
  bangumiGameSourceGenreScheme,
  bangumiGameSourceGenres,
} from './bangumi-game-source-genres.ts';
