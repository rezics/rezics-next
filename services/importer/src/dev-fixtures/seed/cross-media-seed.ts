import { bangumiGameType, isBangumiVideoGame } from '@rezics/conversion/bangumi';
import { observeSeedPreparation, seedPreparationFailure, type EnterSeedPreparation } from './seed-preparation.ts';
import { SeedFinalization, finalizeSeedResult, seedImportRunFailure } from './seed-cli.ts';
import { MAX_IMPORT_DEADLINE_MS } from '../../api/import-fetch.ts';
import { recordSeedBatchFailure } from './seed-remaining-request.ts';
import { createHash } from 'node:crypto';
import { showcaseFranchiseSelection } from '../showcase/showcase-franchise.ts';
import type { DevelopmentShowcaseContext, DevelopmentShowcaseResult } from '../showcase/showcase-persona.ts';
import { createReadStream } from 'node:fs';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { SourceRecord } from '@rezics/conversion';
import { sourceVocabularyLimits } from '@rezics/conversion/source-vocabulary';
import { vndbLimits } from '@rezics/conversion/vndb';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { SourceVocabularyGap } from '@rezics/conversion';
import {
  bangumiRecordUrl,
  converter_revision as entityRevision,
  crossMediaCoverDigest,
  isFamilyRelationTerm,
  liveActionWorkType,
  mapSourceEnumeration,
  type SourceMapping,
  vndbCharacterNameLimits,
  vndbProducerParentEnds,
  vndbRecordUrl,
  vndbStaffNameLimit,
  vndbStaffNameLimits,
} from '@rezics/conversion/cross-media-entities';
import type { SourceVocabularyBindings } from '@rezics/conversion/source-vocabulary';
import { sourceDigest, sourceWebsiteUrl } from '@rezics/conversion/support';
import {
  observePersonIdentity,
  personIdentityForSource,
  personReviewSource,
  publishReviewedPersonMerge,
  rereadCanonicalPersonIdentities,
  readAdoptedCharacters,
  readCombinedPersonCredits,
  characterIdentityForSource,
  selectPersonReviewPair,
  showcasePersonCreditWorks,
  showcasePersonReview,
  type AdoptedCharacterCurrent,
  type BoundPersonIdentity,
  type CombinedPersonCredits,
  type PersonReviewSource,
  type PersonReviewPair,
  type ReviewedPersonPublication,
} from '../showcase/showcase-person-identity.ts';
import {
  CATALOGUE_IMPORTER_SCOPES,
  createAccountTokenProvider,
  SHOWCASE_IMPORTER_SCOPES,
  VNDB_IMPORTER_SCOPES,
} from '../../api/credentials.ts';
import { createSeedDenialDiagnostics } from '../showcase/showcase-denial-diagnostics.ts';
import {
  CrossMediaGraph,
  citedProviderBinding,
  combineSourceVocabularyRequests,
  graphEdgeIdentity,
  graphEdgeKey,
  type GraphEdgeEvidence,
  type ReleaseEndpointCurrentness,
  type RelationEndpointCurrentness,
  type GraphEdgeDraft,
  type UnresolvedEdge,
} from './cross-media-bindings.ts';
import { currentProviderIdentity, providerSourceIdentity } from './cross-media-current-identity.ts';
import {
  attachShowcaseWorkLinks,
  resolveShowcaseWorkLinkHandoffs,
  type CurrentWorkRead,
  type SelectedVndbWorkDictionaryRow,
  type SelectedVndbWorkJoin,
  type ShowcaseWorkLink,
  type ShowcaseWorkLinkHandoff,
} from '../showcase/showcase-work-links.ts';
import {
  coalesceVndbWorkRelations,
  isTypedVndbWorkRelation,
  mapVndbWorkRelation,
} from '../showcase/vndb/showcase-vndb-relations.ts';
import {
  deliverBangumiCreatorCredits,
  bangumiStaffDraft,
  type BangumiStaffAssociation,
  type BangumiCreatorCreditDraft,
  type BangumiCreatorCreditGap,
} from '../showcase/bangumi/bangumi-creator-credits.ts';
import {
  journalVndbCreditReferences,
  prepareShowcaseVndbCredits,
  prepareShowcaseVndbCreditVocabulary,
  publishedShowcaseVndbCreditReferences,
  type VndbCreditVocabularyReferences,
  type VndbCreditVocabularyRequirement,
} from '../showcase/vndb/showcase-vndb-credits.ts';
import type { VndbCreditVocabularyReadFailure } from '../showcase/vndb/vndb-staff-credits.ts';
import { vndbTagCandidatesToRetain } from '../showcase/vndb/vndb-public-tags.ts';
import {
  parseVndbCharacterProfileReferences,
  planVndbCharacterProfile,
  prepareShowcaseVndbCharacterProfileVocabulary,
  readShowcaseVndbCharacterProfileVocabulary,
  readVndbCharacterProfileBindings,
  vndbCharacterProfileAdmission,
  type VndbCharacterProfileReferences,
} from '../showcase/vndb/vndb-character-profile.ts';
import { createImportTransport, ImportTransportError, type ReviewedSubjectRead } from '../../api/import-client.ts';
import { createPublicBulkClient } from '../../api/public-bulk-client.ts';
import { publishShowcase, publishShowcaseVocabulary } from '../showcase/showcase-publication.ts';
import { captureShowcaseCommands, ShowcaseJournal } from '../showcase/showcase-journal.ts';
import type { ShowcasePublicationResult } from '../showcase/showcase-publication-contract.ts';
import {
  publishShowcaseGameGenres,
  publishShowcaseGameIdentity,
  showcaseGamePair,
  type ShowcaseGameGenre,
  type ShowcaseGameReview,
} from '../showcase/showcase-games.ts';
import {
  prepareShowcaseBangumiSelectedCharacterVocabulary,
  readShowcaseBangumiSelectedCharacterVocabulary,
} from '../showcase/bangumi/showcase-bangumi-game-characters.ts';
import {
  createImporter,
  type ImporterOptions,
  type ImportIdentifierResolution,
  type ImportRunResult,
} from '../../runtime/importer.ts';
import { createMediaResolver } from '../../runtime/media-resolver.ts';
import { resumeSelectedCover } from './cross-media-covers.ts';
import type {
  BangumiCoverSource,
  BangumiPersonCareerSource,
  CrossMediaMediaOutcome,
} from '../showcase/showcase-media.ts';
import { acquireBangumiCoverSources } from '../showcase/showcase-media.ts';
import {
  acquireBangumiPersonCareerSources,
  bangumiPersonCareerAdmission,
} from '../showcase/bangumi/showcase-bangumi-careers.ts';
import { selectedFamilyAdmission } from '../../providers/registration-contract.ts';
import {
  admitBoundProposals,
  bindSourceRegistration,
  createSelectedFamilySourceRegistration,
  crossMediaBangumiRevision,
} from '../../providers/source-registry.ts';
import {
  currentBangumiCharacterVocabularyBindings,
  ownsBangumiCharacterFidelityCandidate,
  runBangumiCharacterFidelity,
} from '../showcase/bangumi/bangumi-character-fidelity.ts';
import { VNDB_PUBLIC_TAG_COLUMNS } from '../../providers/vndb/vndb-tables.ts';
import {
  planVndbReleasePlatforms,
  vndbReleasePlatformPayload,
  type VndbReleasePlatformFacts,
} from '../showcase/vndb/vndb-release-platforms.ts';
import {
  composeVocabularyAdmissions,
  discoverShowcaseBangumiEpisodes,
  readShowcaseEpisodeTypeBindings,
  showcaseEpisodeAdmissionDiagnostics,
  showcaseEpisodeVocabularyAdmission,
  type ShowcaseEpisodeDiagnostic,
} from '../showcase/bangumi/showcase-bangumi-episodes.ts';
import {
  createShowcaseBangumiGenreLookup,
  prepareShowcaseBangumiGenres,
} from '../showcase/bangumi/showcase-bangumi-genres.ts';
import type { BangumiGenrePublication } from '../showcase/bangumi/showcase-bangumi-genres.ts';
import {
  createShowcaseBangumiGameEnvironmentLookup,
  readBangumiGameEnvironmentBindingsFile,
  mergeIdentifierResolutions,
  type BangumiGameEnvironmentBinding,
} from '../showcase/bangumi/showcase-bangumi-game-environment.ts';
import {
  createShowcaseBangumiGameGenreLookup,
  parseBangumiGameGenreBindings,
  prepareShowcaseBangumiGameGenres,
  reviewedBangumiGameGenreBindings,
  type BangumiGameGenreBindings,
  type BangumiGameGenrePublication,
} from '../showcase/bangumi/showcase-bangumi-game-genres.ts';
import type { ReviewedCataloguePort } from '../../ops/review/reviewed-catalogue.ts';
import {
  combineBangumiCreditBindings,
  createBangumiCreditPreparation,
  currentBangumiCreatorCreditBindings,
  type BangumiCreditRoleBinding,
  type BangumiCreditVocabularyResolution,
} from '../showcase/bangumi/showcase-bangumi-credits.ts';
import {
  CrossMediaTableScanLimitError,
  VNDB_ENTRY_META_SCAN_PAGE,
  collectSelectedDumpRows,
  isCrossMediaTableScanLimitError,
  showcaseLimits,
  showcaseSubjectRoute,
  type CrossMediaPort,
  type CrossMediaTableScanLimits,
  type CrossMediaTables,
  type ShowcaseAcknowledgement,
  type ShowcaseManifest,
} from '../showcase/showcase-contract.ts';

export {
  CrossMediaTableScanLimitError,
  VNDB_ENTRY_META_SCAN_PAGE,
  collectSelectedDumpRows,
  isCrossMediaTableScanLimitError,
};
export type { CrossMediaPort, CrossMediaTableScanLimits, CrossMediaTables };

type Provider = 'bangumi' | 'vndb';
type Row = Record<string, unknown>;
export type Franchise = 'steins-gate' | 'clannad' | 'fate';
const patterns: Record<Franchise, RegExp> = {
  'steins-gate': /^(?:STEINS[;；]GATE|シュタインズ[・･]ゲート|命运石之门)(?:$|[\s:：0])/i,
  clannad: /^CLANNAD(?:$|[\s:：])/i,
  fate: /^(?:Fate\s*[/／]|フェイト\s*[/／])/i,
};
export const crossMediaAliases = { bangumi: 'bangumi_cross_media', vndb: 'vndb_cross_media' } as const;
const FAMILY_CAP = 256;
const UNMAPPED_TYPED_VNDB_WORK_RELATIONS = new Set(['side', 'par']);
const SHOWCASE_PEOPLE_PER_PROVIDER = 64;
const CREDIT_ASSOCIATIONS_PER_WORK = 64;
const CREDIT_ASSOCIATIONS = 8192;
const RELATION_CAP = 4096;
const APPEARANCE_ROW_BYTES = 16 * 1024;
const APPEARANCE_EVIDENCE_BYTES = 4 * 1024 * 1024;
const SELECTED_GRAPH_EDGE_CAP = 8192;
const SELECTED_GRAPH_EDGE_BYTES = 8 * 1024 * 1024;
const SELECTED_GRAPH_EDGE_MAX_BYTES = 1024 * 1024;

/** Membership uses titles only, never synopsis mentions, credits or a shared actor. */
export function crossMediaFranchise(...names: unknown[]): Franchise | undefined {
  return (Object.keys(patterns) as Franchise[]).find((family) =>
    names.some((name) => typeof name === 'string' && patterns[family].test(name.trim())),
  );
}

export type SelectedVndbCharacterNameRows = {
  names: Map<string, Row[]>;
  aliases: Map<string, Row[]>;
  overflow: Map<string, { table: 'chars_names' | 'chars_alias'; row: Row; reason: string }>;
};

/** Join only elected VNDB character IDs and retain stable, bounded COPY-column rows. */
export async function collectSelectedVndbCharacterNameRows(
  input: CrossMediaTables,
  selected: ReadonlySet<string>,
): Promise<SelectedVndbCharacterNameRows> {
  const names = new Map<string, Row[]>();
  const aliases = new Map<string, Row[]>();
  const overflow = new Map<string, { table: 'chars_names' | 'chars_alias'; row: Row; reason: string }>();
  const byteCounts = new Map<string, number>();
  const limits = new Map<string, number>();
  for (const table of ['chars_names', 'chars_alias'] as const) {
    const destination = table === 'chars_names' ? names : aliases;
    const limit = table === 'chars_names' ? vndbCharacterNameLimits.maxNames : vndbCharacterNameLimits.maxAliases;
    for await (const sourceRow of input.rows('vndb', table)) {
      if (typeof sourceRow.id !== 'string' || !selected.has(sourceRow.id)) continue;
      const row =
        table === 'chars_names'
          ? { id: sourceRow.id, lang: sourceRow.lang, name: sourceRow.name, latin: sourceRow.latin }
          : { id: sourceRow.id, spoil: sourceRow.spoil, name: sourceRow.name, latin: sourceRow.latin };
      const key = JSON.stringify(row);
      const rows = destination.get(sourceRow.id) ?? [];
      if (rows.some((existing) => JSON.stringify(existing) === key)) continue;
      if (overflow.has(sourceRow.id)) continue;
      const fields = table === 'chars_names' ? ['lang', 'name', 'latin'] : ['spoil', 'name', 'latin'];
      const oversize = fields.some((field) => {
        const value = row[field as keyof typeof row];
        return typeof value === 'string' && Buffer.byteLength(value, 'utf8') > vndbCharacterNameLimits.stringBytes;
      });
      const rowBytes = Buffer.byteLength(key, 'utf8');
      const nextBytes = (byteCounts.get(sourceRow.id) ?? 0) + rowBytes;
      const nextCount = (limits.get(sourceRow.id) ?? 0) + 1;
      if (
        oversize ||
        rows.length >= limit ||
        nextCount > limit * 2 ||
        nextBytes > vndbCharacterNameLimits.recordBytes
      ) {
        overflow.set(sourceRow.id, {
          table,
          row,
          reason: oversize ? 'value_limit' : rows.length >= limit || nextCount > limit * 2 ? 'row_limit' : 'byte_limit',
        });
        continue;
      }
      rows.push(row);
      destination.set(sourceRow.id, rows);
      byteCounts.set(sourceRow.id, nextBytes);
      limits.set(sourceRow.id, nextCount);
    }
  }
  const ids = new Set([...names.keys(), ...aliases.keys()]);
  for (const id of ids) {
    for (const row of names.get(id) ?? []) {
      const language = String(row.lang ?? '');
      const name = String(row.name ?? '');
      const previous = names.get(id)!.find((candidate) => candidate !== row && candidate.lang === language);
      if (previous && (previous.name !== name || previous.latin !== row.latin)) {
        overflow.set(id, { table: 'chars_names', row, reason: 'conflicting_key' });
        break;
      }
    }
    for (const row of aliases.get(id) ?? []) {
      const previous = aliases.get(id)!.find((candidate) => candidate !== row && candidate.name === row.name);
      if (previous && (previous.spoil !== row.spoil || previous.latin !== row.latin)) {
        overflow.set(id, { table: 'chars_alias', row, reason: 'conflicting_key' });
        break;
      }
    }
    const nameRows = names.get(id) ?? [];
    const aliasRows = aliases.get(id) ?? [];
    for (const [table, rows] of [
      ['chars_names', nameRows],
      ['chars_alias', aliasRows],
    ] as const) {
      rows.sort((left, right) => {
        const a = JSON.stringify(left);
        const b = JSON.stringify(right);
        return a < b ? -1 : a > b ? 1 : 0;
      });
      if (Buffer.byteLength(JSON.stringify(rows), 'utf8') > vndbCharacterNameLimits.recordBytes)
        overflow.set(id, { table, row: rows[0] ?? { id }, reason: 'byte_limit' });
    }
    if (
      Buffer.byteLength(JSON.stringify({ chars_names: nameRows, chars_alias: aliasRows }), 'utf8') >
      vndbCharacterNameLimits.recordBytes
    )
      overflow.set(id, {
        table: 'chars_names',
        row: nameRows[0] ?? aliasRows[0] ?? { id },
        reason: 'byte_limit',
      });
  }
  return { names, aliases, overflow };
}
export type CrossMediaGap = {
  source: Provider;
  /** Exact provider key when the source row has a usable identity. */
  externalId?: string;
  /** Exact dump columns, including qualifications, ordering and original endpoint IDs. */
  fields: string[];
  record: Row;
  reason: string;
  code?: string;
  endpoint?: string;
  property?: string;
  requiredProfile?: string;
};
export type CrossMediaMember = {
  source: Provider;
  key: string;
  kind: 'work' | 'character' | 'person' | 'episode' | 'release' | 'organization';
  membership: 'family' | 'referenced';
  franchise?: Franchise;
};
export type BangumiCharacterAppearance = {
  subjectId: string;
  characterId: number;
  sourceIndex: number;
  roleCode: unknown;
  order?: number | string | null;
  sourceRow?: Readonly<Record<string, unknown>>;
};
export type CrossMediaReleaseFacts = {
  works: Map<string, { devstatus: number | undefined }>;
  releases: Map<string, { released: unknown; links: { vid: string; completeness: string }[] }>;
};
export type CrossMediaPlan = {
  records: Record<Provider, SourceRecord[]>;
  entities: Record<Provider, SourceRecord[]>;
  edges: GraphEdgeDraft[];
  workLinks: ShowcaseWorkLink[];
  workLinkSnapshot?: { scope: string[]; digest: string; complete: boolean };
  credits: BangumiCreatorCreditDraft[];
  franchises: Record<Franchise, { bangumi: string[]; vndb: string[] }>;
  members: CrossMediaMember[];
  /** Actual selected type-2 anime appearances. */
  characterAppearances?: BangumiCharacterAppearance[];
  /** Actual selected type-4 Game appearances, kept separate from anime. */
  gameCharacterAppearances?: BangumiCharacterAppearance[];
  /** Exact Bangumi person identities admitted by the finite selected-family people cap. */
  creatorImageKeys?: readonly string[];
  gaps: CrossMediaGap[];
  relationScope: string[];
  relationSnapshotDigest: string;
  relationSnapshotComplete: boolean;
  /** Bounded selected VN relation evidence, independent of the Bangumi source generation. */
  vndbRelationSnapshot?: { scope: string[]; digest: string; complete: boolean };
  /** Selected-family VNDB release dates/states for the common showcase publisher. */
  releaseFacts?: CrossMediaReleaseFacts;
  /** Exact selected VNDB release platform and medium rows for source-vocabulary admission. */
  releasePlatforms?: ReadonlyMap<string, VndbReleasePlatformFacts>;
  coverSources?: readonly BangumiCoverSource[];
  /** Exact API receipts for careers and PersonDetail dates read from selected Bangumi Person records. */
  personCareerSources?: readonly BangumiPersonCareerSource[];
  personSources?: readonly BangumiPersonCareerSource[];
  /** Exact API receipts for selected creator images acquired from PersonDetail. */
  creatorImageSources?: readonly BangumiCoverSource[];
};
const VNDB_EXPECTED_HEADERS: Readonly<Record<string, string>> = {
  chars:
    'id\timage\tbloodt\tcup_size\tsex\tspoil_sex\tgender\tspoil_gender\tmain\tmain_spoil\ts_bust\ts_waist\ts_hip\tbirthday\theight\tweight\tage\tdescription',
  producers_relations: 'id\tpid\trelation',
  releases_media: 'id\tmedium\tqty',
  releases_platforms: 'id\tplatform',
};
function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new TypeError(message);
}

/** Production seed origins require HTTPS; local development may use loopback HTTP. */
export function normalizeCrossMediaSeedOrigin(value: string): string {
  const url = new URL(value);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  ensure(
    (url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash,
    'Seed API and Auth require HTTPS origins or loopback HTTP origins',
  );
  return url.origin;
}
function text(row: Row, field: string): string {
  const value = row[field];
  ensure(typeof value === 'string' && value.length > 0, `Missing source field: ${field}`);
  return value;
}
function number(row: Row, field: string): number {
  const value = row[field];
  ensure(typeof value === 'number' && Number.isSafeInteger(value) && value > 0, `Invalid Bangumi ${field}`);
  return value;
}
const RELEASE_TITLE_CAP = 64;
function compareCopyText(a: unknown, b: unknown): number {
  const left = a == null ? '' : String(a);
  const right = b == null ? '' : String(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Bind title rows whose exact release ID is selected. Input order never ranks labels. */
export function collectSelectedReleaseTitles(
  id: string,
  rows: readonly Row[],
): { titles: Row[]; overflow: Row[]; duplicates: Row[] } {
  const seen = new Set<string>();
  const unique: Row[] = [];
  const duplicates: Row[] = [];
  for (const row of rows) {
    if (row.id !== id) continue;
    const key = JSON.stringify([row.lang, row.title, row.latin]);
    if (seen.has(key)) {
      duplicates.push(row);
      continue;
    }
    seen.add(key);
    unique.push(row);
  }
  unique.sort(
    (a, b) => compareCopyText(a.lang, b.lang) || compareCopyText(a.title, b.title) || compareCopyText(a.latin, b.latin),
  );
  return {
    titles: unique.slice(0, RELEASE_TITLE_CAP),
    overflow: unique.slice(RELEASE_TITLE_CAP),
    duplicates,
  };
}
function positiveLink(row: Row, field: string): number {
  const value = row[field];
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) return value;
  if (typeof value === 'string' && /^[1-9][0-9]*$/u.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  throw new TypeError(`Invalid dump integer: ${field}`);
}
function parsePositiveLink(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) return value;
  if (typeof value === 'string' && /^[1-9][0-9]*$/u.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return undefined;
}
function fieldsOf(table: string, record: Row): string[] {
  return Object.keys(record)
    .sort()
    .map((field) => `${table}.${field}`);
}
function emptyFranchises(): Record<Franchise, { bangumi: string[]; vndb: string[] }> {
  return {
    'steins-gate': { bangumi: [], vndb: [] },
    clannad: { bangumi: [], vndb: [] },
    fate: { bangumi: [], vndb: [] },
  };
}

export function emptyCrossMediaPlan(): CrossMediaPlan {
  return {
    records: { bangumi: [], vndb: [] },
    entities: { bangumi: [], vndb: [] },
    edges: [],
    workLinks: [],
    credits: [],
    franchises: emptyFranchises(),
    members: [],
    characterAppearances: [],
    gameCharacterAppearances: [],
    gaps: [],
    relationScope: [],
    relationSnapshotDigest: sourceDigest([]),
    relationSnapshotComplete: true,
  };
}

function bangumiRelation(type: number, code: unknown): SourceMapping | undefined {
  return mapSourceEnumeration('bangumi', `relation.${type}`, code as number);
}

function countFamily<K>(franchiseOf: Map<K, Franchise>, family: Franchise): number {
  let count = 0;
  for (const value of franchiseOf.values()) if (value === family) count++;
  return count;
}

function vndbProducerProfile(row: Row): string {
  const type = row.type;
  if (type === undefined || type === null) return 'schema:Organization';
  const mapping = mapSourceEnumeration('vndb', 'producer_type', String(type));
  return mapping?.term === 'schema:Person' ? 'schema:Person' : 'schema:Organization';
}

function parentReaches(from: string, to: string, edges: Map<string, Set<string>>): boolean {
  const seen = new Set<string>();
  const pending = [from];
  while (pending.length) {
    const next = pending.pop()!;
    if (next === to) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    for (const parent of edges.get(next) ?? []) pending.push(parent);
  }
  return false;
}

/** Select a finite family catalogue; unsupported native rows remain explicit source gaps.
 * Ported selection/incident-edge shape: legacy-final:scripts/datasets/{bangumi,vndb}.ts.
 * Title matching locates records only; identities bind only through cited provider URLs.
 */
export type CrossMediaSelection = {
  bangumi: readonly number[];
  vndb: readonly string[];
  includeReleases?: boolean;
  peoplePerProvider?: number;
};

export async function planCrossMediaSeed(
  input: CrossMediaTables,
  options: {
    deferVndbCharacterAppearances?: boolean;
    includeReviewedPersonCredits?: boolean;
    selection?: CrossMediaSelection;
    /** Anime endpoints already admitted by the Book family source relation. */
    bookAnime?: readonly string[];
  } = {},
): Promise<CrossMediaPlan> {
  const selection = options.selection;
  const bookAnime = new Set(options.bookAnime?.map(Number));
  const personCreditWork = options.includeReviewedPersonCredits ? Number(showcasePersonCreditWorks.bangumi) : undefined;
  const reviewedBangumiPerson = Number(showcasePersonReview.selection.bangumi.slice('person:'.length));
  const referencedAnime = new Set(bookAnime);
  if (personCreditWork !== undefined) referencedAnime.add(personCreditWork);
  if (selection) {
    ensure(
      selection.bangumi.length > 0 &&
        new Set(selection.bangumi).size === selection.bangumi.length &&
        selection.bangumi.every((id) => Number.isSafeInteger(id) && id > 0),
      'Invalid selected Bangumi work identities',
    );
    ensure(
      selection.vndb.length > 0 &&
        new Set(selection.vndb).size === selection.vndb.length &&
        selection.vndb.every((id) => /^v[1-9][0-9]*$/u.test(id)),
      'Invalid selected VNDB work identities',
    );
    if (selection.peoplePerProvider !== undefined)
      ensure(
        Number.isSafeInteger(selection.peoplePerProvider) &&
          selection.peoplePerProvider > 0 &&
          selection.peoplePerProvider <= SHOWCASE_PEOPLE_PER_PROVIDER,
        'Selected people limit must be between 1 and 64',
      );
  }
  const plan = emptyCrossMediaPlan();
  plan.characterAppearances ??= [];
  const gap = (
    source: Provider,
    table: string,
    record: Row,
    reason: string,
    details: Pick<CrossMediaGap, 'code' | 'endpoint' | 'property' | 'requiredProfile'> = {},
  ) => {
    plan.gaps.push({ source, fields: fieldsOf(table, record), record, reason, ...details });
  };
  let selectedGraphEdgeBytes = 0;
  let edgeCountDiagnostic = false;
  let edgeBytesDiagnostic = false;
  const edge = (draft: GraphEdgeDraft) => {
    if (plan.edges.length >= SELECTED_GRAPH_EDGE_CAP) {
      if (!edgeCountDiagnostic) {
        plan.gaps.push({
          source: draft.source,
          fields: [],
          record: { limit: SELECTED_GRAPH_EDGE_CAP },
          reason: 'Selected graph edge count limit exceeded',
        });
        edgeCountDiagnostic = true;
      }
      return;
    }
    const edgeBytes = Buffer.byteLength(JSON.stringify(draft), 'utf8');
    if (edgeBytes > SELECTED_GRAPH_EDGE_MAX_BYTES || selectedGraphEdgeBytes + edgeBytes > SELECTED_GRAPH_EDGE_BYTES) {
      if (!edgeBytesDiagnostic) {
        plan.gaps.push({
          source: draft.source,
          fields: [],
          record: { limit: SELECTED_GRAPH_EDGE_BYTES, maxRow: SELECTED_GRAPH_EDGE_MAX_BYTES },
          reason: 'Selected graph edge byte limit exceeded',
        });
        edgeBytesDiagnostic = true;
      }
      return;
    }
    selectedGraphEdgeBytes += edgeBytes;
    plan.edges.push(draft);
  };
  const member = (entry: CrossMediaMember) => {
    if (!plan.members.some((row) => row.source === entry.source && row.key === entry.key)) plan.members.push(entry);
  };
  const tagged = (franchise: Franchise | undefined): { franchise: Franchise } | {} => (franchise ? { franchise } : {});

  const types = new Map<number, number>();
  const titled = new Map<number, Franchise>();
  for await (const row of input.rows('bangumi', 'subject')) {
    const id = number(row, 'id');
    if (selection && !selection.bangumi.includes(id) && !referencedAnime.has(id)) continue;
    ensure(!types.has(id), 'Duplicate selected Bangumi subject');
    types.set(id, row.type as number);
    if (selection && !selection.bangumi.includes(id)) continue;
    const family = crossMediaFranchise(row.name, row.name_cn);
    if (family) titled.set(id, family);
  }
  const familyIds = new Map<number, Franchise>(titled);
  const referencedWorks = new Map<number, Franchise>();
  let grew = selection === undefined;
  while (grew) {
    grew = false;
    for await (const row of input.rows('bangumi', 'subject-relations')) {
      const sid = number(row, 'subject_id');
      const rid = number(row, 'related_subject_id');
      if (selection && (!familyIds.has(sid) || !familyIds.has(rid))) continue;
      const known = familyIds.get(sid) ?? familyIds.get(rid);
      if (!known) continue;
      const holderType = types.get(sid);
      if (holderType === undefined) {
        gap('bangumi', 'subject-relations', row, 'Missing target record for this source relation');
        continue;
      }
      const mapping = bangumiRelation(holderType, row.relation_type);
      if (!mapping?.term || mapping.status === 'omitted' || !isFamilyRelationTerm(mapping.term)) continue;
      const other = familyIds.has(sid) ? rid : sid;
      const otherFamily = familyIds.get(other);
      if (otherFamily && otherFamily !== known) {
        referencedWorks.set(other, known);
        continue;
      }
      if (!familyIds.has(other) && types.has(other) && countFamily(familyIds, known) < FAMILY_CAP) {
        familyIds.set(other, known);
        grew = true;
      } else if (!types.has(other)) {
        gap('bangumi', 'subject-relations', row, 'Missing target record for this source relation');
      }
    }
  }

  const subjects = new Map<number, Row>();
  const anime = new Set<Franchise>();
  for await (const row of input.rows('bangumi', 'subject')) {
    const id = number(row, 'id');
    if (!familyIds.has(id) && !referencedWorks.has(id) && !referencedAnime.has(id)) continue;
    subjects.set(id, row);
  }
  for (const [id, family] of familyIds) {
    const row = subjects.get(id);
    if (!row) {
      gap('bangumi', 'subject', { id }, 'Missing target record for this source relation');
      continue;
    }
    const type = row.type as number;
    if (type === 4 && !bangumiGameType(row.platform)) {
      gap('bangumi', 'subject', row, 'Type 4 category does not identify a supported game, application or add-on');
      continue;
    }
    if (type === 2 && titled.has(id)) anime.add(family);
    plan.franchises[family].bangumi.push(String(id));
    member({ source: 'bangumi', key: String(id), kind: 'work', membership: 'family', franchise: family });
    if (type === 3) {
      plan.entities.bangumi.push({ source: 'bangumi', key: String(id), revision: null, payload: row });
      continue;
    }
    if (type === 6) {
      if (!liveActionWorkType(row.platform)) {
        gap('bangumi', 'subject', row, 'Live-action platform is not a pinned film or TV code');
        continue;
      }
      plan.entities.bangumi.push({ source: 'bangumi', key: String(id), revision: null, payload: row });
      continue;
    }
    if (![1, 2, 4].includes(type)) {
      gap('bangumi', 'subject', row, 'Source work type is outside the registered Bangumi conversion scope');
      continue;
    }
    plan.records.bangumi.push({ source: 'bangumi', key: String(id), revision: null, payload: row });
  }
  const selectedAnime = new Map<number, Franchise | undefined>();
  for (const [id, family] of familyIds) if (types.get(id) === 2) selectedAnime.set(id, family);
  for (const [id, family] of referencedWorks) {
    if (familyIds.has(id) || !subjects.has(id)) continue;
    const row = subjects.get(id)!;
    if (row.type === 4 && !bangumiGameType(row.platform)) {
      gap('bangumi', 'subject', row, 'Type 4 category does not identify a supported game, application or add-on');
      continue;
    }
    member({ source: 'bangumi', key: String(id), kind: 'work', membership: 'referenced', franchise: family });
    if ([1, 2, 4].includes(row.type as number))
      plan.records.bangumi.push({ source: 'bangumi', key: String(id), revision: null, payload: row });
  }
  for (const id of referencedAnime) {
    const row = subjects.get(id);
    if (id === personCreditWork) ensure(row?.type === 2, `Missing reviewed Bangumi Person credit work: ${id}`);
    if (row?.type !== 2) continue;
    if (bookAnime.has(id) && !selectedAnime.has(id)) selectedAnime.set(id, referencedWorks.get(id));
    if (familyIds.has(id) || referencedWorks.has(id)) continue;
    member({ source: 'bangumi', key: String(id), kind: 'work', membership: 'referenced' });
    plan.records.bangumi.push({ source: 'bangumi', key: String(id), revision: null, payload: row });
  }

  const relationRows: Row[] = [];
  let relationOverflow = false;
  for await (const row of input.rows('bangumi', 'subject-relations')) {
    const sid = number(row, 'subject_id');
    const rid = number(row, 'related_subject_id');
    if (selection && (!familyIds.has(sid) || !familyIds.has(rid))) continue;
    if (!familyIds.has(sid) && !familyIds.has(rid) && !referencedWorks.has(sid) && !referencedWorks.has(rid)) continue;
    if (relationRows.length < RELATION_CAP) relationRows.push(row);
    else relationOverflow = true;
  }
  if (relationOverflow)
    gap('bangumi', 'subject-relations', { limit: RELATION_CAP }, 'Selected source relation limit exceeded');
  relationRows.sort(
    (left, right) =>
      number(left, 'subject_id') - number(right, 'subject_id') ||
      number(left, 'related_subject_id') - number(right, 'related_subject_id') ||
      Number(left.relation_type) - Number(right.relation_type),
  );
  plan.relationScope = [
    ...new Set([
      ...[...familyIds.keys(), ...referencedWorks.keys()].map(String),
      ...relationRows.flatMap((row) => [String(number(row, 'subject_id')), String(number(row, 'related_subject_id'))]),
    ]),
  ].sort();
  plan.relationSnapshotDigest = sourceDigest(relationRows);
  plan.relationSnapshotComplete = !relationOverflow;

  const pairs = new Map<string, Row[]>();
  for (const row of relationRows) {
    const sid = number(row, 'subject_id');
    const rid = number(row, 'related_subject_id');
    const key = sid < rid ? `${sid}:${rid}` : `${rid}:${sid}`;
    pairs.set(key, [...(pairs.get(key) ?? []), row]);
  }
  const canonicalEdges = new Map<string, GraphEdgeDraft>();
  for (const rows of pairs.values()) {
    for (const row of rows) {
      const sid = number(row, 'subject_id');
      const rid = number(row, 'related_subject_id');
      if (!familyIds.has(sid) && !familyIds.has(rid) && !referencedWorks.has(sid) && !referencedWorks.has(rid))
        continue;
      const family = types.get(sid);
      if ([sid, rid].some((id) => types.get(id) === 4 && !isBangumiVideoGame(subjects.get(id)))) {
        gap('bangumi', 'subject-relations', row, 'Game relation requires a confirmed game work');
        continue;
      }
      const code = row.relation_type;
      const mapping = family === undefined ? undefined : bangumiRelation(family, code);
      if (!mapping) {
        gap('bangumi', 'subject-relations', row, 'Unknown Bangumi relation code', {
          ...(typeof code === 'number' || typeof code === 'string' ? { code: String(code) } : {}),
          property: `relation.${family ?? 'unknown'}`,
        });
        continue;
      }
      if (mapping.status === 'omitted' || !mapping.term) {
        gap('bangumi', 'subject-relations', row, mapping.reason ?? 'Bangumi relation is not admitted', {
          ...(typeof code === 'number' || typeof code === 'string' ? { code: String(code) } : {}),
          property: `relation.${family ?? 'unknown'}`,
        });
        continue;
      }
      if (![1, 2, 4, 6].includes(family!)) {
        gap('bangumi', 'subject-relations', row, 'Bangumi relation family is outside the reviewed mapper scope');
        continue;
      }
      if (typeof code !== 'number' || !Number.isSafeInteger(code)) {
        gap('bangumi', 'subject-relations', row, 'Invalid Bangumi relation code');
        continue;
      }
      const reciprocalRows = rows.filter(
        (candidate) =>
          candidate.subject_id === rid &&
          candidate.related_subject_id === sid &&
          typeof candidate.relation_type === 'number' &&
          Number.isSafeInteger(candidate.relation_type),
      );
      const reciprocalCodes = [...new Set(reciprocalRows.map((candidate) => candidate.relation_type as number))];
      if (reciprocalCodes.length > 1) {
        gap('bangumi', 'subject-relations', row, 'Ambiguous reciprocal Bangumi relation rows');
        continue;
      }
      const reciprocalCode = reciprocalCodes[0];
      const term =
        (reciprocalCode === undefined ? undefined : mapping.canonicalByReverse?.[String(reciprocalCode)]?.term) ??
        mapping.term;
      let holder = mapping.inverse ? rid : sid;
      let target = mapping.inverse ? sid : rid;
      if (bundledRelease.properties[term]?.relation?.symmetric && String(target) < String(holder))
        [holder, target] = [target, holder];
      const holderKey = String(holder);
      const targetKey = String(target);
      const path = `/subject-relations/${sid}/${rid}`;
      const evidenceRows = [row, ...reciprocalRows];
      const evidence = evidenceRows.map((evidenceRow) => ({
        path: `/subject-relations/${evidenceRow.subject_id}/${evidenceRow.related_subject_id}`,
        code: evidenceRow.relation_type as number,
        sourceSubject: String(evidenceRow.subject_id),
        sourceEndpoint: String(evidenceRow.related_subject_id),
        digest: sourceDigest(evidenceRow),
      }));
      const mappingRevision = `bangumi-relation-${family}@2:${code}:${reciprocalCode ?? 'one-sided'}`;
      const key = `${holderKey}\u0000${term}\u0000${targetKey}`;
      const prior = canonicalEdges.get(key);
      if (prior?.relation) {
        const combined = [...prior.relation.evidence, ...evidence].filter(
          (item, index, all) =>
            all.findIndex((other) => other.path === item.path && other.code === item.code) === index,
        );
        prior.relation.evidence = combined;
        prior.fields = [...new Set([...prior.fields, ...fieldsOf('subject-relations', row)])].sort();
        prior.relation.mappingRevision = [prior.relation.mappingRevision, mappingRevision].sort().join('+');
        continue;
      }
      const draft: GraphEdgeDraft = {
        source: 'bangumi',
        alias: crossMediaAliases.bangumi,
        table: 'subject-relations',
        holder: holderKey,
        target: targetKey,
        property: term,
        url: bangumiRecordUrl(holderKey),
        membership: isFamilyRelationTerm(term) ? 'family' : 'referenced',
        record: row,
        fields: [...new Set(evidenceRows.flatMap((evidenceRow) => fieldsOf('subject-relations', evidenceRow)))].sort(),
        relation: {
          family: family as 1 | 2 | 4 | 6,
          code,
          ...(reciprocalCode === undefined ? {} : { reciprocalCode }),
          path,
          sourceSubject: String(sid),
          sourceEndpoint: String(rid),
          mappingRevision,
          ...(typeof row.order === 'number' && Number.isSafeInteger(row.order) ? { order: row.order } : {}),
          evidence,
        },
      };
      canonicalEdges.set(key, draft);
    }
  }
  for (const draft of canonicalEdges.values()) edge(draft);

  const characters = new Set<number>();
  const persons = new Set<number>();
  const familyWorks = new Set(
    [...familyIds.keys()].filter((id) => types.get(id) !== 4 || isBangumiVideoGame(subjects.get(id))),
  );
  const creditWorks = new Set([...familyWorks, ...selectedAnime.keys()]);
  const importedWorks = new Set([...plan.records.bangumi, ...plan.entities.bangumi].map((record) => record.key));
  const selectedAnimeWorks = new Set(
    [...plan.records.bangumi, ...plan.entities.bangumi]
      .filter(
        (record) =>
          record.payload &&
          typeof record.payload === 'object' &&
          record.payload.type === 2 &&
          (Number(record.key) !== personCreditWork || familyWorks.has(personCreditWork)),
      )
      .map((record) => record.key),
  );
  const selectedGameWorks = new Set(
    [...plan.records.bangumi, ...plan.entities.bangumi]
      .filter(
        (record) =>
          record.payload &&
          typeof record.payload === 'object' &&
          isBangumiVideoGame(record.payload) &&
          familyIds.has(Number(record.key)),
      )
      .map((record) => record.key),
  );
  const admittedAppearanceIndices = new Set<number>();
  const appearanceCounts = new Map<number, number>();
  const admittedGameAppearanceIndices = new Set<number>();
  const gameAppearanceCounts = new Map<number, number>();
  const gameAppearancePairs = new Set<string>();
  const admittedStaffIndices = new Set<number>();
  const admittedVoiceIndices = new Set<number>();
  const staffCounts = new Map<number, number>();
  const voiceCounts = new Map<number, number>();
  const staffOverflow = new Set<number>();
  const voiceOverflow = new Set<number>();
  const appearanceOverflow = new Set<number>();
  const gameAppearanceOverflow = new Set<number>();
  let appearanceEvidenceBytes = 0;
  let selectionIndex = 0;
  for await (const row of input.rows('bangumi', 'subject-characters')) {
    const sourceIndex = selectionIndex++;
    const subjectId = number(row, 'subject_id');
    const characterId = number(row, 'character_id');
    const work = String(subjectId);
    if (familyWorks.has(subjectId) && !selectedAnimeWorks.has(work) && !selectedGameWorks.has(work))
      characters.add(characterId);
    if (selectedAnimeWorks.has(work)) {
      const count = (appearanceCounts.get(subjectId) ?? 0) + 1;
      appearanceCounts.set(subjectId, count);
      if (count > 64) {
        if (!appearanceOverflow.has(subjectId)) {
          gap(
            'bangumi',
            'subject-characters',
            { subject_id: subjectId, character_id: characterId },
            'Per-work character appearance mapping limit exceeded',
          );
          appearanceOverflow.add(subjectId);
        }
        continue;
      }
      const rowBytes = Buffer.byteLength(JSON.stringify(row));
      if (rowBytes > APPEARANCE_ROW_BYTES || appearanceEvidenceBytes + rowBytes > APPEARANCE_EVIDENCE_BYTES) {
        if (!appearanceOverflow.has(subjectId)) {
          gap(
            'bangumi',
            'subject-characters',
            { subject_id: subjectId, character_id: characterId },
            'Selected character appearance evidence exceeds its bounded byte limit',
          );
          appearanceOverflow.add(subjectId);
        }
        continue;
      }
      appearanceEvidenceBytes += rowBytes;
      characters.add(characterId);
      admittedAppearanceIndices.add(sourceIndex);
      continue;
    }
    if (!selectedGameWorks.has(work)) continue;
    const count = (gameAppearanceCounts.get(subjectId) ?? 0) + 1;
    gameAppearanceCounts.set(subjectId, count);
    if (count > 64) {
      if (!gameAppearanceOverflow.has(subjectId)) {
        gap(
          'bangumi',
          'subject-characters',
          { subject_id: subjectId, character_id: characterId },
          'Per-game character appearance mapping limit exceeded',
        );
        gameAppearanceOverflow.add(subjectId);
      }
      continue;
    }
    const rowBytes = Buffer.byteLength(JSON.stringify(row));
    if (rowBytes > APPEARANCE_ROW_BYTES || appearanceEvidenceBytes + rowBytes > APPEARANCE_EVIDENCE_BYTES) {
      if (!gameAppearanceOverflow.has(subjectId)) {
        gap(
          'bangumi',
          'subject-characters',
          { subject_id: subjectId, character_id: characterId },
          'Selected Game character appearance evidence exceeds its bounded byte limit',
        );
        gameAppearanceOverflow.add(subjectId);
      }
      continue;
    }
    appearanceEvidenceBytes += rowBytes;
    characters.add(characterId);
    admittedGameAppearanceIndices.add(sourceIndex);
    gameAppearancePairs.add(`${subjectId}\0${characterId}`);
  }
  let staffIndex = 0;
  for await (const row of input.rows('bangumi', 'subject-persons')) {
    const sourceIndex = staffIndex++;
    const subjectId = number(row, 'subject_id');
    if (
      !creditWorks.has(subjectId) &&
      !(subjectId === personCreditWork && number(row, 'person_id') === reviewedBangumiPerson)
    )
      continue;
    const count = (staffCounts.get(subjectId) ?? 0) + 1;
    staffCounts.set(subjectId, count);
    if (count > CREDIT_ASSOCIATIONS_PER_WORK || admittedStaffIndices.size >= CREDIT_ASSOCIATIONS) {
      staffOverflow.add(subjectId);
      continue;
    }
    admittedStaffIndices.add(sourceIndex);
    persons.add(number(row, 'person_id'));
  }
  let voiceIndex = 0;
  for await (const row of input.rows('bangumi', 'person-characters')) {
    const sourceIndex = voiceIndex++;
    const subjectId = number(row, 'subject_id');
    if (!creditWorks.has(subjectId)) continue;
    const characterId = number(row, 'character_id');
    const count = (voiceCounts.get(subjectId) ?? 0) + 1;
    voiceCounts.set(subjectId, count);
    if (count > CREDIT_ASSOCIATIONS_PER_WORK || admittedVoiceIndices.size >= CREDIT_ASSOCIATIONS) {
      voiceOverflow.add(subjectId);
      continue;
    }
    if (
      selectedGameWorks.has(String(subjectId)) &&
      (gameAppearanceOverflow.has(subjectId) || !gameAppearancePairs.has(`${subjectId}\0${characterId}`))
    )
      continue;
    admittedVoiceIndices.add(sourceIndex);
    persons.add(number(row, 'person_id'));
    characters.add(characterId);
  }
  for (const subjectId of staffOverflow)
    plan.gaps.push({
      source: 'bangumi',
      fields: ['person_id', 'position', 'subject_id'],
      record: { subject_id: subjectId },
      reason: 'Per-work subject-person credit limit exceeded',
      property: 'schema:contributor',
    });
  for (const subjectId of voiceOverflow)
    plan.gaps.push({
      source: 'bangumi',
      fields: ['character_id', 'person_id', 'subject_id'],
      record: { subject_id: subjectId },
      reason: 'Per-work person-character credit limit exceeded',
      property: 'wdt:P725',
    });
  let appearanceIndex = 0;
  for await (const row of input.rows('bangumi', 'subject-characters')) {
    const sourceIndex = appearanceIndex++;
    const subjectId = number(row, 'subject_id');
    const characterId = number(row, 'character_id');
    const work = String(subjectId);
    if (selectedGameWorks.has(work)) {
      if (
        !admittedGameAppearanceIndices.has(sourceIndex) ||
        gameAppearanceOverflow.has(subjectId) ||
        !characters.has(characterId)
      )
        continue;
      const character = `character:${characterId}`;
      member({
        source: 'bangumi',
        key: character,
        kind: 'character',
        membership: 'family',
        ...tagged(familyIds.get(subjectId)),
      });
      (plan.gameCharacterAppearances ??= []).push({
        subjectId: work,
        characterId,
        sourceIndex,
        roleCode: row.type,
        sourceRow: Object.freeze({ ...row }),
        ...(row.order === undefined
          ? {}
          : {
              order:
                typeof row.order === 'number' || typeof row.order === 'string' || row.order === null ? row.order : -1,
            }),
      });
      continue;
    }
    if (!admittedAppearanceIndices.has(sourceIndex) || !selectedAnimeWorks.has(work) || !characters.has(characterId))
      continue;
    const character = `character:${characterId}`;
    member({
      source: 'bangumi',
      key: character,
      kind: 'character',
      membership: familyWorks.has(number(row, 'subject_id')) ? 'family' : 'referenced',
      ...tagged(familyIds.get(number(row, 'subject_id'))),
    });
    const roleCode = row.type;
    (plan.characterAppearances ??= []).push({
      subjectId: work,
      characterId,
      sourceIndex,
      roleCode,
      sourceRow: Object.freeze({ ...row }),
      ...(row.order === undefined
        ? {}
        : {
            order:
              typeof row.order === 'number' || typeof row.order === 'string' || row.order === null ? row.order : -1,
          }),
    });
  }
  let currentStaffIndex = 0;
  for await (const row of input.rows('bangumi', 'subject-persons')) {
    const sourceIndex = currentStaffIndex++;
    if (!admittedStaffIndices.has(sourceIndex)) continue;
    const subjectId = number(row, 'subject_id');
    const work = String(subjectId);
    const personId = number(row, 'person_id');
    const person = `person:${personId}`;
    const workType = types.get(subjectId);
    const mapping = mapSourceEnumeration('bangumi', `staff.${workType}`, row.position as number);
    member({
      source: 'bangumi',
      key: person,
      kind: 'person',
      membership: 'referenced',
      ...tagged(familyIds.get(subjectId)),
    });
    if (!mapping?.term || mapping.status === 'omitted') {
      gap(
        'bangumi',
        'subject-persons',
        row,
        mapping?.reason ?? 'No registered native converter for this source relation or entity',
      );
    }
    if (!importedWorks.has(work)) continue;
    plan.credits.push(bangumiStaffDraft(row as BangumiStaffAssociation, workType ?? 0));
  }
  let currentVoiceIndex = 0;
  for await (const row of input.rows('bangumi', 'person-characters')) {
    const sourceIndex = currentVoiceIndex++;
    if (!admittedVoiceIndices.has(sourceIndex)) continue;
    const subjectId = number(row, 'subject_id');
    const work = String(subjectId);
    const personId = number(row, 'person_id');
    const characterId = number(row, 'character_id');
    if (
      selectedGameWorks.has(work) &&
      (gameAppearanceOverflow.has(subjectId) || !gameAppearancePairs.has(`${subjectId}\0${characterId}`))
    )
      continue;
    const person = `person:${personId}`;
    const character = `character:${characterId}`;
    member({
      source: 'bangumi',
      key: person,
      kind: 'person',
      membership: 'referenced',
      ...tagged(familyIds.get(number(row, 'subject_id'))),
    });
    member({
      source: 'bangumi',
      key: character,
      kind: 'character',
      membership: 'referenced',
      ...tagged(familyIds.get(number(row, 'subject_id'))),
    });
    if (!importedWorks.has(work)) {
      gap(
        'bangumi',
        'person-characters',
        row,
        'Voice credit work is outside the elected family; appearance retained as a referenced endpoint',
      );
      continue;
    }
    plan.credits.push({
      kind: 'voice-credit',
      work,
      workType: types.get(number(row, 'subject_id')) ?? 0,
      person,
      character,
      ...(row.creditedAs === undefined ? {} : { creditedAs: row.creditedAs as string }),
      path: `/person-characters/${work}/${personId}/${characterId}`,
      record: row,
    });
  }
  const corePersons = new Set(persons),
    coreCharacters = new Set(characters);
  for await (const row of input.rows('bangumi', 'person-relations')) {
    if (selection) continue;
    ensure(row.person_type === 'prsn' || row.person_type === 'crt', 'Unknown Bangumi person_type');
    const core = row.person_type === 'prsn' ? corePersons : coreCharacters;
    if (!core.has(row.person_id as number) && !core.has(row.related_person_id as number)) continue;
    gap('bangumi', 'person-relations', row, 'No registered native converter for this source relation or entity');
    const all = row.person_type === 'prsn' ? persons : characters;
    if (typeof row.person_id === 'number') all.add(row.person_id);
    if (typeof row.related_person_id === 'number') all.add(row.related_person_id);
  }
  for await (const row of input.rows('bangumi', 'character'))
    if (characters.has(number(row, 'id'))) {
      plan.entities.bangumi.push({
        source: 'bangumi',
        key: `character:${row.id}`,
        revision: null,
        payload: row,
      });
      member({ source: 'bangumi', key: `character:${row.id}`, kind: 'character', membership: 'referenced' });
    }
  for await (const row of input.rows('bangumi', 'person'))
    if (persons.has(number(row, 'id'))) {
      plan.entities.bangumi.push({ source: 'bangumi', key: `person:${row.id}`, revision: null, payload: row });
      member({ source: 'bangumi', key: `person:${row.id}`, kind: 'person', membership: 'referenced' });
    }
  const episodes = await discoverShowcaseBangumiEpisodes({
    tables: input,
    selectedAnime,
    alias: crossMediaAliases.bangumi,
  });
  plan.entities.bangumi.push(...episodes.entities);
  for (const episode of episodes.members) member(episode);
  for (const draft of episodes.edges) edge(draft);
  plan.gaps.push(...episodes.gaps);

  const vnIds = new Set<string>();
  const vnFamily = new Map<string, Franchise>();
  for await (const row of input.rows('vndb', 'vn_titles')) {
    if (selection && !selection.vndb.includes(text(row, 'id'))) continue;
    const family = crossMediaFranchise(row.title, row.latin);
    if (!family && !selection) continue;
    const id = text(row, 'id');
    ensure(/^v[1-9][0-9]*$/.test(id), 'Invalid VNDB work identity');
    if (!selection && family && !vnFamily.has(id) && countFamily(vnFamily, family) >= FAMILY_CAP) {
      gap('vndb', 'vn_titles', { id }, 'Selected VNDB family exceeds the bounded work limit');
      continue;
    }
    vnIds.add(id);
    if (family) {
      vnFamily.set(id, family);
      if (!plan.franchises[family].vndb.includes(id)) plan.franchises[family].vndb.push(id);
    }
  }
  let vnGrew = selection === undefined;
  while (vnGrew) {
    vnGrew = false;
    for await (const row of input.rows('vndb', 'vn_relations')) {
      const id = text(row, 'id');
      const vid = text(row, 'vid');
      if (selection && (!vnFamily.has(id) || !vnFamily.has(vid))) continue;
      const known = vnFamily.get(id) ?? vnFamily.get(vid);
      if (!known) continue;
      const relation = text(row, 'relation');
      if (UNMAPPED_TYPED_VNDB_WORK_RELATIONS.has(relation)) continue;
      const mapping = mapSourceEnumeration('vndb', 'vn_relation', relation);
      if (!mapping?.term || mapping.status === 'omitted' || !isFamilyRelationTerm(mapping.term)) continue;
      const other = vnFamily.has(id) ? vid : id;
      if (!vnFamily.has(other) && countFamily(vnFamily, known) < FAMILY_CAP) {
        vnFamily.set(other, known);
        vnIds.add(other);
        if (!plan.franchises[known].vndb.includes(other)) plan.franchises[known].vndb.push(other);
        vnGrew = true;
      }
    }
  }
  const titles = new Map<string, Row[]>(),
    vns = new Map<string, Row>(),
    revisions = new Map<string, Row>();
  const pendingRevisions = new Set(vnIds);
  let entryMetaScanComplete = true;
  for await (const row of input.rows('vndb', 'vn_titles')) {
    const id = text(row, 'id');
    if (!vnIds.has(id)) continue;
    ensure(row.official === 't' || row.official === 'f', 'Invalid VNDB official title flag');
    const title = { ...row, official: row.official === 't' };
    titles.set(id, [...(titles.get(id) ?? []), title]);
  }
  for await (const row of input.rows('vndb', 'vn')) {
    const id = text(row, 'id');
    if (!vnIds.has(id)) continue;
    ensure(!vns.has(id), 'Duplicate selected VNDB work');
    vns.set(id, row);
  }
  await collectSelectedDumpRows(input, 'vndb', 'entry_meta', {
    limits: VNDB_ENTRY_META_SCAN_PAGE,
    select: (row) => pendingRevisions.has(String(row.id ?? '')),
    onRow(row) {
      const id = text(row, 'id');
      ensure(!revisions.has(id), 'Duplicate selected VNDB revision');
      ensure(/^[1-9][0-9]*$/.test(text(row, 'revision')), 'Invalid VNDB revision');
      revisions.set(id, { id, revision: Number(row.revision), lastmod: row.lastmod });
      pendingRevisions.delete(id);
    },
    done: () => pendingRevisions.size === 0,
    onLimit() {
      entryMetaScanComplete = false;
      gap('vndb', 'entry_meta', { table: 'entry_meta' }, 'Cross-media vndb/entry_meta exceeded its bounded scan');
    },
  });
  for (const id of vnIds) {
    const row = vns.get(id),
      entry_meta = revisions.get(id);
    if (!row || !entry_meta || !titles.has(id)) {
      if (entryMetaScanComplete) ensure(false, `Missing selected VNDB record: ${id}`);
      gap('vndb', 'entry_meta', { id }, `Missing selected VNDB record: ${id}`);
      continue;
    }
    const vn: Row = { id, olang: row.olang, ...(row.alias === null ? {} : { alias: row.alias }) };
    if (row.c_votecount !== undefined || row.c_average !== undefined) {
      ensure(
        typeof row.c_votecount === 'string' && /^(?:0|[1-9][0-9]*)$/.test(row.c_votecount),
        'Invalid VNDB vote count',
      );
      ensure(
        row.c_average === null || (typeof row.c_average === 'string' && /^(?:0|[1-9][0-9]*)$/.test(row.c_average)),
        'Invalid VNDB average',
      );
      vn.c_votecount = Number(row.c_votecount);
      vn.c_average = row.c_average === null ? null : Number(row.c_average);
    }
    plan.records.vndb.push({
      source: 'vndb',
      key: id,
      revision: String(entry_meta.revision),
      payload: { vn, entry_meta, vn_titles: titles.get(id)! },
    });
    member({ source: 'vndb', key: id, kind: 'work', membership: 'family', ...tagged(vnFamily.get(id)) });
  }
  const selectedVndbRelationCounts = new Map<string, number>();
  const typedVndbRelationEdges: GraphEdgeDraft[] = [];
  const vndbRelationRows: Row[] = [];
  let vndbRelationComplete = true;
  const vndbRelationRevisions = new Map([...revisions].map(([key, value]) => [key, String(value.revision)] as const));
  for await (const row of input.rows('vndb', 'vn_relations')) {
    const id = text(row, 'id');
    const vid = text(row, 'vid');
    if (!vnIds.has(id) && !vnIds.has(vid)) continue;
    const relation = text(row, 'relation');
    const owner = vnIds.has(id) ? id : vid;
    const count = selectedVndbRelationCounts.get(owner) ?? 0;
    if (count >= vndbLimits.maxLinks) {
      vndbRelationComplete = false;
      gap('vndb', 'vn_relations', row, 'Selected VNDB relation limit exceeded', { code: relation });
      continue;
    }
    selectedVndbRelationCounts.set(owner, count + 1);
    vndbRelationRows.push(row);
    if (!vnIds.has(id) || !vnIds.has(vid)) {
      gap('vndb', 'vn_relations', row, 'Selected VNDB relation endpoint is outside the current work graph', {
        code: relation,
        endpoint: !vnIds.has(id) ? id : vid,
      });
      continue;
    }
    if (isTypedVndbWorkRelation(relation)) {
      const mapped = mapVndbWorkRelation({
        alias: crossMediaAliases.vndb,
        id,
        vid,
        code: relation,
        record: row,
        fields: fieldsOf('vn_relations', row),
        revisions: vndbRelationRevisions,
      });
      if (mapped.status === 'gap') {
        gap('vndb', 'vn_relations', mapped.record, mapped.reason, {
          ...(mapped.code === undefined ? {} : { code: mapped.code }),
          ...(mapped.endpoint === undefined ? {} : { endpoint: mapped.endpoint }),
          ...(mapped.property === undefined ? {} : { property: mapped.property }),
        });
      } else if (mapped.status === 'mapped') {
        typedVndbRelationEdges.push(mapped.edge);
      }
      continue;
    }
    const mapping = mapSourceEnumeration('vndb', 'vn_relation', relation);
    if (!mapping?.term || mapping.status === 'omitted') {
      gap(
        'vndb',
        'vn_relations',
        row,
        mapping?.reason ?? 'No registered native converter for this source relation or entity',
        { code: relation, property: 'vn_relations.relation' },
      );
      continue;
    }
    const holder = mapping.inverse ? vid : id;
    const target = mapping.inverse ? id : vid;
    edge({
      source: 'vndb',
      alias: crossMediaAliases.vndb,
      table: 'vn_relations',
      holder,
      target,
      property: mapping.term,
      url: vndbRecordUrl(holder),
      membership: isFamilyRelationTerm(mapping.term) ? 'family' : 'referenced',
      record: row,
      fields: fieldsOf('vn_relations', row),
    });
  }
  for (const draft of coalesceVndbWorkRelations(typedVndbRelationEdges)) edge(draft);
  plan.vndbRelationSnapshot = {
    scope: [...vnIds].sort(),
    digest: sourceDigest(vndbRelationRows.map(sourceDigest).sort()),
    complete: vndbRelationComplete,
  };
  const releases = new Set<string>(),
    chars = new Set<string>(),
    aliases = new Set<string>();
  if (selection?.includeReleases !== false && vnIds.size) {
    try {
      const releasePlan = await (
        await import('../showcase/vndb/vndb-release-fidelity.ts')
      ).planVndbReleaseFidelity(input, {
        selectedWorkIds: [...vnIds],
      });
      const existingWorkRecords = new Set(plan.records.vndb.map((record) => record.key));
      plan.records.vndb.push(...releasePlan.records.vndb.filter((record) => !existingWorkRecords.has(record.key)));
      plan.entities.vndb.push(...releasePlan.entities.vndb);
      plan.edges.push(...releasePlan.edges);
      plan.gaps.push(...releasePlan.gaps);
      for (const item of releasePlan.members) member(item);
      plan.releaseFacts = releasePlan.facts;
      plan.releasePlatforms = releasePlan.releasePlatforms;
      for (const entity of releasePlan.entities.vndb) releases.add(entity.key);
    } catch (error) {
      if (!isCrossMediaTableScanLimitError(error)) throw error;
      gap('vndb', error.table, { table: error.table }, error.message);
    }
  }
  for await (const row of input.rows('vndb', 'vn_staff')) {
    if (!vnIds.has(text(row, 'id'))) continue;
    aliases.add(text(row, 'aid'));
    const mapping = mapSourceEnumeration('vndb', 'credit_type', text(row, 'role'));
    if (!mapping?.term) {
      gap(
        'vndb',
        'vn_staff',
        row,
        mapping?.reason ?? 'No registered native converter for this source relation or entity',
      );
      continue;
    }
    // The family coordinator replaces this coarse edge when its exact current role Concept maps.
    edge({
      source: 'vndb',
      alias: crossMediaAliases.vndb,
      table: 'vn_staff',
      holder: text(row, 'id'),
      target: `staff-alias:${text(row, 'aid')}`,
      property: mapping.term,
      url: vndbRecordUrl(text(row, 'id')),
      membership: 'referenced',
      record: row,
      fields: fieldsOf('vn_staff', row),
    });
  }
  for await (const row of input.rows('vndb', 'vn_seiyuu')) {
    if (!vnIds.has(text(row, 'id'))) continue;
    aliases.add(text(row, 'aid'));
    chars.add(text(row, 'cid'));
    const qualifiers: { property: string; content: unknown }[] = [{ property: 'wdt:P453', content: text(row, 'cid') }];
    if (typeof row.note === 'string' && row.note) qualifiers.push({ property: 'wdt:P1932', content: row.note });
    edge({
      source: 'vndb',
      alias: crossMediaAliases.vndb,
      table: 'vn_seiyuu',
      holder: text(row, 'id'),
      target: `staff-alias:${text(row, 'aid')}`,
      property: 'wdt:P725',
      url: vndbRecordUrl(text(row, 'id')),
      membership: 'referenced',
      record: row,
      fields: fieldsOf('vn_seiyuu', row),
      qualifiers,
    });
  }
  const selectedVndbCharacterIds = new Set<string>();
  for await (const row of input.rows('vndb', 'chars_vns')) {
    if (!vnIds.has(text(row, 'vid'))) continue;
    const id = text(row, 'id');
    chars.add(id);
    selectedVndbCharacterIds.add(id);
  }
  for await (const row of input.rows('vndb', 'chars_vns')) {
    if (!chars.has(text(row, 'id'))) continue;
    if (!vnIds.has(text(row, 'vid'))) {
      gap('vndb', 'chars_vns', row, 'Missing target record for this source relation');
      continue;
    }
    if (!options.deferVndbCharacterAppearances) {
      const role = mapSourceEnumeration('vndb', 'char_role', text(row, 'role'));
      if (role?.status === 'omitted') gap('vndb', 'chars_vns', row, role.reason ?? 'Unsupported character role');
      else if (role?.term === 'wdt:P3831')
        gap('vndb', 'chars_vns', row, 'Appearance role concept has no resolved native Concept binding');
      edge({
        source: 'vndb',
        alias: crossMediaAliases.vndb,
        table: 'chars_vns',
        holder: text(row, 'vid'),
        target: text(row, 'id'),
        property: 'schema:character',
        url: vndbRecordUrl(text(row, 'vid')),
        membership: 'referenced',
        record: row,
        fields: fieldsOf('chars_vns', row),
      });
    }
    member({
      source: 'vndb',
      key: text(row, 'id'),
      kind: 'character',
      membership: 'referenced',
      ...tagged(vnFamily.get(text(row, 'vid'))),
    });
  }
  const aliasToStaff = new Map<string, string>();
  for await (const row of input.rows('vndb', 'staff_alias')) {
    const aid = text(row, 'aid');
    if (aliases.has(aid)) aliasToStaff.set(aid, text(row, 'id'));
  }
  const staff = new Set(aliasToStaff.values());
  const staffRows = new Set<string>();
  const staffRowById = new Map<string, Row>();
  const preferredAliasOwners = new Map<string, Set<string>>();
  for await (const row of input.rows('vndb', 'staff')) {
    const id = text(row, 'id');
    if (!staff.has(id)) continue;
    staffRows.add(id);
    staffRowById.set(id, row);
    const main = row.main;
    if (typeof main !== 'string' || !/^[1-9][0-9]*$/.test(main) || !Number.isSafeInteger(Number(main))) continue;
    const owners = preferredAliasOwners.get(main) ?? new Set<string>();
    owners.add(id);
    preferredAliasOwners.set(main, owners);
  }
  const aliasNames = new Map<string, string>();
  const staffAliasLists = new Map<string, { id: string; aid: string; name: string }[]>();
  const aliasAidOwners = new Map<string, string>();
  const staffAliasRejected = new Set<string>();
  const staffAliasOverflowReported = new Set<string>();
  const preferredOwnerGaps = new Set<string>();
  for await (const row of input.rows('vndb', 'staff_alias')) {
    const sid = text(row, 'id');
    const aid = row.aid;
    if (typeof aid === 'string') {
      for (const selectedOwner of preferredAliasOwners.get(aid) ?? []) {
        const gapKey = `${selectedOwner}\u0000${aid}`;
        if (selectedOwner !== sid && !preferredOwnerGaps.has(gapKey)) {
          const staffRow = staffRowById.get(selectedOwner);
          if (staffRow) gap('vndb', 'staff', staffRow, 'Preferred staff alias belongs to another owner');
          preferredOwnerGaps.add(gapKey);
        }
      }
    }
    if (!staff.has(sid)) continue;
    if (typeof row.name === 'string' && row.name) aliasNames.set(text(row, 'aid'), row.name);
    const aliasName = row.name;
    if (typeof aid !== 'string' || !/^[1-9][0-9]*$/.test(aid) || !Number.isSafeInteger(Number(aid))) {
      gap('vndb', 'staff_alias', row, 'Invalid VNDB staff alias identity');
      continue;
    }
    if (
      typeof aliasName !== 'string' ||
      !aliasName.isWellFormed() ||
      !aliasName.trim() ||
      [...aliasName].length > vndbStaffNameLimits.maxNameChars
    ) {
      gap('vndb', 'staff_alias', row, 'Staff alias name is not admitted as a native name fact');
      continue;
    }
    const owner = aliasAidOwners.get(aid);
    if (owner !== undefined && owner !== sid) {
      gap('vndb', 'staff_alias', row, 'Staff alias key belongs to another owner');
      staffAliasLists.set(
        owner,
        (staffAliasLists.get(owner) ?? []).filter((item) => item.aid !== aid),
      );
      aliasAidOwners.delete(aid);
      continue;
    }
    const list = staffAliasLists.get(sid) ?? [];
    if (list.some((item) => item.aid === aid)) {
      gap('vndb', 'staff_alias', row, 'Duplicate staff alias key');
      staffAliasLists.set(
        sid,
        list.filter((item) => item.aid !== aid),
      );
      aliasAidOwners.delete(aid);
      continue;
    }
    if (list.length >= vndbStaffNameLimit) {
      staffAliasRejected.add(sid);
      if (!staffAliasOverflowReported.has(sid)) {
        gap('vndb', 'staff_alias', row, 'Staff alias membership exceeds the bounded import cap');
        staffAliasOverflowReported.add(sid);
      }
      continue;
    }
    aliasAidOwners.set(aid, sid);
    list.push({ id: sid, aid, name: aliasName });
    staffAliasLists.set(sid, list);
  }
  const withheldCredits = new Set<GraphEdgeDraft>();
  for (const draft of plan.edges) {
    if (draft.source !== 'vndb' || !draft.target.startsWith('staff-alias:')) continue;
    const aid = draft.target.slice('staff-alias:'.length);
    const sid = aliasToStaff.get(aid);
    if (!sid) {
      gap('vndb', draft.table, draft.record, 'Missing target record for this source relation');
      withheldCredits.add(draft);
      continue;
    }
    if (!/^s[1-9][0-9]*$/.test(sid) || !staffRows.has(sid)) {
      gap('vndb', draft.table, draft.record, 'Staff kind is not a person identity');
      withheldCredits.add(draft);
      continue;
    }
    draft.target = sid;
    const note = draft.record.note;
    const hasCreditedAs = draft.qualifiers?.some((qualifier) => qualifier.property === 'wdt:P1932');
    if (note !== undefined && note !== null && note !== '') {
      if (typeof note !== 'string' || !note.isWellFormed() || !note.trim() || note.length > 1500) {
        gap('vndb', draft.table, draft.record, 'Credited spelling is not admitted as a native qualifier');
        withheldCredits.add(draft);
        continue;
      }
      if (!hasCreditedAs) draft.qualifiers = [...(draft.qualifiers ?? []), { property: 'wdt:P1932', content: note }];
    } else {
      const aliasName = aliasNames.get(aid);
      if (aliasName && !hasCreditedAs && aliasName.isWellFormed() && aliasName.trim() && aliasName.length <= 1500)
        draft.qualifiers = [...(draft.qualifiers ?? []), { property: 'wdt:P1932', content: aliasName }];
    }
    member({ source: 'vndb', key: sid, kind: 'person', membership: 'referenced' });
  }
  if (withheldCredits.size) plan.edges = plan.edges.filter((draft) => !withheldCredits.has(draft));
  const characterNameRows = await collectSelectedVndbCharacterNameRows(input, selectedVndbCharacterIds);
  for (const [id, issue] of characterNameRows.overflow)
    gap('vndb', issue.table, issue.row, `Selected character name payload rejected: ${issue.reason}`, {
      code: issue.reason,
    });
  for await (const row of input.rows('vndb', 'chars')) {
    const id = text(row, 'id');
    if (!chars.has(id)) continue;
    if (typeof row.main === 'string' && /^c[1-9][0-9]*$/.test(row.main)) {
      chars.add(row.main);
      member({ source: 'vndb', key: row.main, kind: 'character', membership: 'referenced' });
      gap(
        'vndb',
        'chars',
        { id: row.id, main: row.main },
        'chars.main is a referenced character endpoint; the source relation is not a standalone profile field',
      );
    }
    if (selectedVndbCharacterIds.has(id) && characterNameRows.overflow.has(id)) continue;
    const payload = selectedVndbCharacterIds.has(id)
      ? {
          ...row,
          chars_names: characterNameRows.names.get(id) ?? [],
          chars_alias: characterNameRows.aliases.get(id) ?? [],
        }
      : row;
    plan.entities.vndb.push({ source: 'vndb', key: id, revision: null, payload });
  }
  for (const [id, row] of staffRowById) {
    if (staffAliasRejected.has(id)) continue;
    plan.entities.vndb.push({
      source: 'vndb',
      key: id,
      revision: null,
      payload: { ...row, aliases: staffAliasLists.get(id) ?? [] },
    });
  }
  for await (const row of input.rows('vndb', 'vn_anime'))
    if (vnIds.has(text(row, 'id')))
      gap('vndb', 'vn_anime', row, 'VNDB anime.aid is an AniDB identifier, not a Bangumi or native subject identity');
  const producers = new Set<string>(),
    animeIds = new Set<string>();
  const workJoins = new Map<string, SelectedVndbWorkJoin[]>();
  const invalidWorkOwners = new Set<string>();
  for await (const row of input.rows('vndb', 'releases_producers')) {
    if (!releases.has(text(row, 'id'))) continue;
    producers.add(text(row, 'pid'));
    const developer = row.developer === 't' || row.developer === true;
    const publisher = row.publisher === 't' || row.publisher === true;
    if (developer)
      edge({
        source: 'vndb',
        alias: crossMediaAliases.vndb,
        table: 'releases_producers',
        holder: text(row, 'id'),
        target: text(row, 'pid'),
        property: 'wdt:P178',
        url: vndbRecordUrl(text(row, 'id')),
        membership: 'referenced',
        record: row,
        fields: fieldsOf('releases_producers', row),
      });
    if (publisher)
      edge({
        source: 'vndb',
        alias: crossMediaAliases.vndb,
        table: 'releases_producers',
        holder: text(row, 'id'),
        target: text(row, 'pid'),
        property: 'schema:publisher',
        url: vndbRecordUrl(text(row, 'id')),
        membership: 'referenced',
        record: row,
        fields: fieldsOf('releases_producers', row),
      });
    if (!developer && !publisher)
      gap('vndb', 'releases_producers', row, 'Release producer role flags do not select a native credit');
  }
  for await (const row of input.rows('vndb', 'vn_extlinks')) {
    const owner = text(row, 'id');
    if (!vnIds.has(owner)) continue;
    if (invalidWorkOwners.has(owner)) continue;
    const link = parsePositiveLink(row.link);
    if (link === undefined) {
      invalidWorkOwners.add(owner);
      gap('vndb', 'vn_extlinks', { id: owner, link: null }, 'Invalid selected VNDB work external-link identifier');
      continue;
    }
    const joins = workJoins.get(owner) ?? [];
    if (joins.some((entry) => entry.join.link === link)) {
      invalidWorkOwners.add(owner);
      workJoins.delete(owner);
      gap('vndb', 'vn_extlinks', { id: owner, link }, 'Duplicate selected VNDB work external link join');
      continue;
    }
    if (joins.length >= vndbLimits.maxLinks) {
      invalidWorkOwners.add(owner);
      workJoins.delete(owner);
      gap('vndb', 'vn_extlinks', { id: owner, link }, 'Selected VNDB work external links exceed the converter limit');
      continue;
    }
    joins.push({ join: { id: owner, link }, raw: { id: row.id, link: row.link } });
    workJoins.set(owner, joins);
  }
  for (const owner of invalidWorkOwners) workJoins.delete(owner);
  const workLinkIds = new Set<number>();
  for (const joins of workJoins.values()) for (const entry of joins) workLinkIds.add(entry.join.link);
  for await (const row of input.rows('vndb', 'staff'))
    if (staff.has(text(row, 'id')) && typeof row.prod === 'string') producers.add(row.prod);
  const producerRows = new Map<string, Row>();
  for await (const row of input.rows('vndb', 'producers')) {
    const id = text(row, 'id');
    ensure(/^p[1-9][0-9]*$/.test(id), 'Invalid VNDB producer identity');
    ensure(!producerRows.has(id), 'Duplicate selected VNDB producer');
    producerRows.set(id, row);
  }
  let producerGrew = selection === undefined;
  while (producerGrew) {
    producerGrew = false;
    for await (const row of input.rows('vndb', 'producers_relations')) {
      const id = text(row, 'id');
      const pid = text(row, 'pid');
      const mapping = mapSourceEnumeration('vndb', 'producer_relation', text(row, 'relation'));
      if (mapping?.status !== 'existing' || mapping.term !== 'wdt:P749') continue;
      if (!producers.has(id) && !producers.has(pid)) continue;
      for (const endpoint of [id, pid]) {
        if (producers.has(endpoint)) continue;
        if (producers.size >= FAMILY_CAP) {
          gap('vndb', 'producers_relations', row, 'Selected source relation limit exceeded', {
            endpoint,
            property: 'wdt:P749',
          });
          continue;
        }
        producers.add(endpoint);
        producerGrew = true;
      }
    }
  }
  for await (const row of input.rows('vndb', 'vn_anime'))
    if (vnIds.has(text(row, 'id'))) animeIds.add(text(row, 'aid'));
  for (const id of producers) {
    const row = producerRows.get(id);
    if (!row) continue;
    plan.entities.vndb.push({ source: 'vndb', key: id, revision: null, payload: row });
    member({
      source: 'vndb',
      key: id,
      kind: vndbProducerProfile(row) === 'schema:Person' ? 'person' : 'organization',
      membership: 'referenced',
    });
  }
  const parentAdj = new Map<string, Set<string>>();
  let parentOverflow = false;
  let parentCount = 0;
  for await (const row of input.rows('vndb', 'producers_relations')) {
    const id = text(row, 'id');
    const pid = text(row, 'pid');
    if (selection && (!producers.has(id) || !producers.has(pid))) continue;
    if (!producers.has(id) && !producers.has(pid)) continue;
    const code = text(row, 'relation');
    const mapping = mapSourceEnumeration('vndb', 'producer_relation', code);
    if (parentCount >= RELATION_CAP) {
      parentOverflow = true;
      continue;
    }
    parentCount += 1;
    if (mapping?.status !== 'existing' || mapping.term !== 'wdt:P749' || (code !== 'par' && code !== 'sub')) {
      gap(
        'vndb',
        'producers_relations',
        row,
        mapping?.reason ?? 'No registered native converter for this source relation or entity',
        { code, property: 'producers_relations.relation' },
      );
      continue;
    }
    const ends = vndbProducerParentEnds(code, id, pid);
    if (!ends) continue;
    if (!producerRows.has(ends.holder) || !producerRows.has(ends.target)) {
      const missing = producerRows.has(ends.holder) ? ends.target : ends.holder;
      gap('vndb', 'producers_relations', row, 'Missing target record for this source relation', {
        code,
        endpoint: missing,
        property: 'wdt:P749',
      });
      continue;
    }
    const holderType = vndbProducerProfile(producerRows.get(ends.holder)!);
    const targetType = vndbProducerProfile(producerRows.get(ends.target)!);
    if (holderType !== 'schema:Organization' || targetType !== 'schema:Organization') {
      gap('vndb', 'producers_relations', row, 'Producer kind is not an organization identity', {
        code,
        endpoint: holderType !== 'schema:Organization' ? ends.holder : ends.target,
        property: 'wdt:P749',
        requiredProfile: holderType !== 'schema:Organization' ? holderType : targetType,
      });
      continue;
    }
    if (ends.holder === ends.target || parentReaches(ends.target, ends.holder, parentAdj)) {
      gap('vndb', 'producers_relations', row, 'Parent organization relation is cyclic', {
        code,
        endpoint: ends.target,
        property: 'wdt:P749',
      });
      continue;
    }
    const adjacent = parentAdj.get(ends.holder) ?? new Set<string>();
    adjacent.add(ends.target);
    parentAdj.set(ends.holder, adjacent);
    const path = `/producers_relations/${id}/${pid}`;
    const evidence = [
      {
        path,
        code,
        sourceSubject: id,
        sourceEndpoint: pid,
        digest: sourceDigest(row),
      },
    ];
    edge({
      source: 'vndb',
      alias: crossMediaAliases.vndb,
      table: 'producers_relations',
      holder: ends.holder,
      target: ends.target,
      property: 'wdt:P749',
      url: vndbRecordUrl(ends.holder),
      membership: 'referenced',
      record: row,
      fields: fieldsOf('producers_relations', row),
      producerParent: {
        code,
        path,
        sourceSubject: id,
        sourceEndpoint: pid,
        mappingRevision: `producer-parent@1:${code}`,
        evidence,
      },
    });
  }
  if (parentOverflow)
    gap('vndb', 'producers_relations', { limit: RELATION_CAP }, 'Selected source relation limit exceeded', {
      property: 'wdt:P749',
    });

  const entityJoins = new Map<string, { table: string; joins: { id: string; link: number }[] }>();
  const dictionaryIds = new Set<number>(workLinkIds);
  const entityJoinKeys = new Set<string>();
  let entityJoinCount = 0;
  const collectJoins = async (
    table: 'staff_extlinks' | 'producers_extlinks' | 'releases_extlinks',
    owners: Set<string>,
  ) => {
    for await (const row of input.rows('vndb', table)) {
      const owner = text(row, 'id');
      if (!owners.has(owner)) continue;
      const link = positiveLink(row, 'link');
      const associationKey = `${table}\u0000${owner}\u0000${link}`;
      if (entityJoinKeys.has(associationKey)) throw new TypeError('Duplicate selected external link join');
      entityJoinKeys.add(associationKey);
      entityJoinCount += 1;
      if (entityJoinCount > FAMILY_CAP * 3 * 32) throw new TypeError('Selected external link row limit exceeded');
      let entry = entityJoins.get(owner);
      if (!entry) {
        entry = { table, joins: [] };
        entityJoins.set(owner, entry);
      } else if (entry.table !== table) throw new TypeError('Selected VNDB owner keys overlap across entity tables');
      entry.joins.push({ id: owner, link });
      dictionaryIds.add(link);
      if (entry.joins.length > 32) throw new TypeError('Dump row count exceeds source cap');
    }
  };
  await collectJoins('staff_extlinks', staff);
  await collectJoins('producers_extlinks', producers);
  await collectJoins('releases_extlinks', releases);
  const dictionary = new Map<number, { id: number; site: string; value: string; raw: Row }>();
  const duplicateDictionaryIds = new Set<number>();
  const invalidWebsites = new Set<number>();
  for await (const row of input.rows('vndb', 'anime'))
    if (animeIds.has(text(row, 'id')))
      gap('vndb', 'anime', row, 'VNDB anime.aid is an AniDB identifier, not a Bangumi or native subject identity');
  for await (const row of input.rows('vndb', 'extlinks')) {
    const id = parsePositiveLink(row.id);
    if (id === undefined) continue;
    if (!dictionaryIds.has(id)) continue;
    if (duplicateDictionaryIds.has(id)) continue;
    if (dictionary.has(id)) {
      dictionary.delete(id);
      duplicateDictionaryIds.add(id);
      gap('vndb', 'extlinks', { id }, 'Duplicate selected VNDB external-link dictionary row');
      continue;
    }
    const site = text(row, 'site');
    const value = text(row, 'value');
    dictionary.set(id, { id, site, value, raw: row });
    if (site === 'website') {
      try {
        sourceWebsiteUrl(value);
      } catch {
        invalidWebsites.add(id);
        gap('vndb', 'extlinks', { id, site }, 'Invalid external website URL; omitted from native facts');
      }
    }
    if (site !== 'website')
      gap(
        'vndb',
        'extlinks',
        {
          id,
          site: typeof row.site === 'string' && /^[a-z][a-z0-9_-]{0,31}$/iu.test(row.site) ? row.site : '<invalid>',
        },
        'Unsupported external link site; retained as source metadata only',
      );
  }
  const workDictionary = new Map<number, SelectedVndbWorkDictionaryRow>();
  for (const [id, row] of dictionary)
    workDictionary.set(id, { value: { id, site: row.site, value: row.value }, raw: row.raw });
  const workProjection = attachShowcaseWorkLinks({
    alias: crossMediaAliases.vndb,
    bangumiAlias: crossMediaAliases.bangumi,
    records: plan.records.vndb,
    joins: new Map(
      [...workJoins].map(([owner, joins]) => [owner, joins.filter((join) => !invalidWebsites.has(join.join.link))]),
    ),
    dictionary: workDictionary,
  });
  plan.records.vndb = workProjection.records;
  plan.workLinks = workProjection.links;
  plan.workLinkSnapshot = {
    scope: plan.records.vndb.map((record) => record.key),
    digest: sourceDigest(workProjection.links),
    complete: workProjection.gaps.length === 0 && invalidWebsites.size === 0,
  };
  for (const draft of workProjection.edges) edge(draft);
  for (const missing of workProjection.gaps) gap('vndb', 'vn_extlinks', missing.record, missing.reason);
  for (const entity of plan.entities.vndb) {
    const entry = entityJoins.get(entity.key);
    if (!entry) continue;
    const joins = entry.joins.filter((join) => !invalidWebsites.has(join.link));
    const missing = joins.filter((join) => !dictionary.has(join.link));
    if (missing.length) {
      for (const join of missing)
        gap(
          'vndb',
          entry.table,
          { id: join.id, link: join.link },
          'Missing selected VNDB external-link dictionary row',
        );
      continue;
    }
    const extlinks = joins.map((join) => {
      const row = dictionary.get(join.link);
      ensure(row, 'Selected VNDB external-link dictionary row disappeared during projection');
      return { id: row.id, site: row.site, value: row.value };
    });
    entity.payload = { ...(entity.payload as object), [entry.table]: joins, extlinks };
  }

  if (selection) {
    const peopleLimit = selection.peoplePerProvider ?? SHOWCASE_PEOPLE_PER_PROVIDER;
    // Reserve one eligible staff and voice endpoint per admitted Book counterpart within the existing limit.
    const bangumiPeople = new Set(plan.entities.bangumi.map((row) => row.key));
    const reservedCredits = new Map<string, string>();
    for (const credit of plan.credits) {
      if (!bookAnime.has(Number(credit.work)) || !bangumiPeople.has(credit.person)) continue;
      if (credit.kind === 'staff') {
        const mapping = mapSourceEnumeration('bangumi', `staff.${credit.workType}`, credit.roleCode!);
        if (!mapping?.term || mapping.status === 'omitted') continue;
      }
      const slot = `${credit.work}:${credit.kind}`;
      const previous = reservedCredits.get(slot);
      if (!previous || credit.person.localeCompare(previous) < 0) reservedCredits.set(slot, credit.person);
    }
    const reservedPeople = new Set(reservedCredits.values());
    for (const provider of ['bangumi', 'vndb'] as const) {
      const reviewedPerson = options.includeReviewedPersonCredits
        ? showcasePersonReview.selection[provider]
        : undefined;
      let people = 0;
      const omitted = new Set<string>();
      const priority = (key: string) =>
        2 * Number(key === reviewedPerson) + Number(provider === 'bangumi' && reservedPeople.has(key));
      plan.entities[provider] = [...plan.entities[provider]]
        .sort((left, right) => priority(right.key) - priority(left.key) || left.key.localeCompare(right.key))
        .filter((row) => {
          const isPerson = provider === 'bangumi' ? row.key.startsWith('person:') : /^[sp][1-9][0-9]*$/u.test(row.key);
          if (!isPerson || people++ < peopleLimit) return true;
          omitted.add(row.key);
          gap(provider, 'people', { id: row.key }, 'Development showcase people limit exceeded');
          return false;
        });
      plan.members = plan.members.filter((row) => row.source !== provider || !omitted.has(row.key));
      plan.edges = plan.edges.filter(
        (row) => row.source !== provider || (!omitted.has(row.holder) && !omitted.has(row.target)),
      );
      if (provider === 'bangumi') plan.credits = plan.credits.filter((row) => !omitted.has(row.person));
    }
    plan.creatorImageKeys = plan.entities.bangumi
      .filter((row) => /^person:[1-9][0-9]*$/u.test(row.key))
      .map((row) => row.key);
    ensure(plan.creatorImageKeys.length <= SHOWCASE_PEOPLE_PER_PROVIDER, 'Selected Bangumi people limit exceeded');
    for (const id of selection.bangumi)
      ensure(
        [...plan.records.bangumi, ...plan.entities.bangumi].some((row) => row.key === String(id)),
        `Missing selected Bangumi work: ${id}`,
      );
    for (const id of selection.vndb) {
      if (plan.records.vndb.some((row) => row.key === id)) continue;
      if (entryMetaScanComplete) ensure(false, `Missing selected VNDB work: ${id}`);
      gap('vndb', 'entry_meta', { id }, `Missing selected VNDB work: ${id}`);
    }
    ensure(
      plan.records.bangumi.length +
        plan.entities.bangumi.length +
        plan.records.vndb.length +
        plan.entities.vndb.length <=
        showcaseLimits.records,
      'Selected showcase record limit exceeded',
    );
  } else {
    for (const family of Object.keys(patterns) as Franchise[])
      ensure(anime.has(family) && plan.franchises[family].vndb.length, `Missing anime/VN pair for ${family}`);
  }
  const selectedReleaseIds = plan.entities.vndb
    .map((row) => row.key)
    .filter((id) => /^r[1-9][0-9]*$/u.test(id))
    .sort();
  const selectedReleaseSet = new Set(selectedReleaseIds);
  const releaseLinks = new Map<string, number>();
  for (const draft of plan.edges)
    if (draft.source === 'vndb' && draft.table === 'releases_vn' && selectedReleaseSet.has(draft.holder))
      releaseLinks.set(draft.holder, (releaseLinks.get(draft.holder) ?? 0) + 1);
  const availableVocabularyRows = new Map(
    selectedReleaseIds.map((id) => [id, Math.max(0, sourceVocabularyLimits.rows - 1 - (releaseLinks.get(id) ?? 0))]),
  );
  const releasePlatformPlan = plan.releasePlatforms
    ? { byRelease: plan.releasePlatforms, gaps: [] }
    : await planVndbReleasePlatforms(input, selectedReleaseIds, availableVocabularyRows);
  plan.releasePlatforms = releasePlatformPlan.byRelease;
  plan.gaps.push(...releasePlatformPlan.gaps);
  for (const row of plan.entities.vndb) {
    const facts = releasePlatformPlan.byRelease.get(row.key);
    if (!facts) continue;
    row.payload = { ...(row.payload as object), ...vndbReleasePlatformPayload(row.key, facts) };
  }
  for (const provider of ['bangumi', 'vndb'] as const) {
    const registration = bindSourceRegistration(selectedFamilyAdmission(provider), {
      source: crossMediaAliases[provider],
      converterRevision: provider === 'bangumi' ? crossMediaBangumiRevision : entityRevision,
    });
    for (const row of [...plan.records[provider], ...plan.entities[provider]]) {
      const converted = registration.convert(
        { external_id: row.key, record_revision: row.revision, record: row.payload },
        { source: registration.source },
      );
      const bootstrap = converted.proposals.find((command) => command.op === 'create');
      if (bootstrap?.op === 'create' && bootstrap.subject.type === 'schema:Organization') {
        const member = plan.members.find((entry) => entry.source === provider && entry.key === row.key);
        if (member) member.kind = 'organization';
      }
    }
    plan.records[provider].sort((a, b) => a.key.localeCompare(b.key));
    plan.entities[provider].sort((a, b) => a.key.localeCompare(b.key));
  }
  for (const family of Object.values(plan.franchises)) {
    family.bangumi.sort();
    family.vndb.sort();
  }
  return plan;
}

/** PostgreSQL COPY text escaping, ported from legacy-final:scripts/datasets/vndb.ts. */
export function decodeCrossMediaCopy(value: string): string | null {
  if (value === '\\N') return null;
  return value.replace(/\\([0-7]{1,3}|x[0-9a-fA-F]{1,2}|.)/g, (_match, code: string) => {
    const escapes: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
    if (/^[0-7]/.test(code)) return String.fromCharCode(parseInt(code, 8));
    if (code.startsWith('x')) return String.fromCharCode(parseInt(code.slice(1), 16));
    return escapes[code] ?? code;
  });
}

/** Extracted official dump tables only. No remote acquisition, SQL execution or platform database access. */
export class CrossMediaDumpFiles implements CrossMediaTables {
  readonly digests = new Map<string, string>();
  constructor(
    private readonly bangumi: string,
    private readonly vndb: string,
    private readonly onTableReleased?: (file: string) => void,
  ) {}
  async *rows(provider: Provider, table: string, limits?: CrossMediaTableScanLimits): AsyncGenerator<Row> {
    ensure(/^[a-z][a-z_-]*$/.test(table), 'Invalid dump table name');
    if (
      limits &&
      (!Number.isSafeInteger(limits.maxRows) ||
        limits.maxRows < 1 ||
        !Number.isSafeInteger(limits.maxBytes) ||
        limits.maxBytes < 1)
    )
      throw new TypeError('Invalid cross-media table scan limit');
    const file = provider === 'bangumi' ? join(this.bangumi, `${table}.jsonlines`) : join(this.vndb, 'db', table);
    const readPhase = provider === 'bangumi' ? 'bangumi-table-read' : 'vndb-table-read';
    const requiredLinkTable = provider === 'vndb' && (table === 'vn_extlinks' || table === 'extlinks');
    let header: Buffer | null = null;
    if (provider === 'vndb') {
      try {
        header = await readFile(`${file}.header`);
      } catch (error) {
        if (requiredLinkTable && (error as { code?: unknown }).code === 'ENOENT')
          throw seedPreparationFailure(
            new TypeError('Required VNDB external-link table header is missing: ' + table),
            'vndb-table-read',
            'file-missing',
          );
        throw seedPreparationFailure(error, 'vndb-table-read');
      }
    }
    const columns = header ? header.toString('utf8').trimEnd().split('\t') : null;
    if (columns) {
      try {
        ensure(columns.length > 0 && new Set(columns).size === columns.length, 'Invalid VNDB header');
        if (table === 'vn_extlinks') ensure(columns.join('\t') === 'id\tlink', 'Invalid VNDB vn_extlinks header');
        if (table === 'extlinks') ensure(columns.join('\t') === 'id\tsite\tvalue', 'Invalid VNDB extlinks header');
        if (table === 'producers_relations')
          ensure(columns.join('\t') === 'id\tpid\trelation', 'Invalid VNDB producers_relations header');
        if (table === 'tags' || table === 'tags_parents' || table === 'tags_vn')
          ensure(columns.join('\t') === VNDB_PUBLIC_TAG_COLUMNS[table].join('\t'), `Invalid VNDB ${table} header`);
        if (table === 'chars_alias')
          ensure(columns.join('\t') === 'id\tspoil\tname\tlatin', 'Invalid VNDB chars_alias header');
        if (table === 'chars_names')
          ensure(columns.join('\t') === 'id\tlang\tname\tlatin', 'Invalid VNDB chars_names header');
        const expectedHeader = VNDB_EXPECTED_HEADERS[table];
        if (expectedHeader) ensure(columns.join('\t') === expectedHeader, `Invalid VNDB ${table} header`);
        const headerKey = `${provider}/${table}.header`,
          hash = createHash('sha256').update(header!).digest('hex');
        if (this.digests.has(headerKey) && this.digests.get(headerKey) !== hash)
          throw seedPreparationFailure(
            new TypeError('Dump changed during selection'),
            'vndb-table-read',
            'table-changed',
          );
        this.digests.set(headerKey, hash);
      } catch (error) {
        throw seedPreparationFailure(error, 'vndb-table-read', 'table-header-invalid');
      }
    }
    const resumeFrom = limits?.resumeBytes ?? 0;
    ensure(Number.isSafeInteger(resumeFrom) && resumeFrom >= 0, 'Invalid cross-media table scan resume offset');
    const stream = createReadStream(file, resumeFrom > 0 ? { start: resumeFrom } : {});
    const digest = createHash('sha256');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    function checkRowSize(bytes: number): void {
      if (bytes > 1024 * 1024)
        throw seedPreparationFailure(new TypeError('Dump row exceeds seed input limit'), readPhase, 'row-too-large');
    }
    async function* lines() {
      let pending = '';
      for await (const chunk of stream) {
        if (resumeFrom === 0) digest.update(chunk);
        pending += decoder.decode(chunk, { stream: true });
        let end: number;
        while ((end = pending.indexOf('\n')) !== -1) {
          const raw = pending.slice(0, end);
          const lineBytes = Buffer.byteLength(raw) + 1;
          checkRowSize(lineBytes);
          yield { line: raw.replace(/\r$/, ''), bytes: lineBytes };
          pending = pending.slice(end + 1);
        }
        checkRowSize(Buffer.byteLength(pending));
      }
      pending += decoder.decode();
      if (pending) yield { line: pending, bytes: Buffer.byteLength(pending) };
    }
    let rowsRead = 0;
    let bytesRead = 0;
    let complete = false;
    try {
      for await (const item of lines()) {
        const line = item.line;
        checkRowSize(item.bytes);
        if (limits) {
          if (rowsRead >= limits.maxRows || bytesRead + item.bytes > limits.maxBytes)
            throw new CrossMediaTableScanLimitError(provider, table, resumeFrom + bytesRead);
          rowsRead += 1;
          bytesRead += item.bytes;
          limits.consumeRow?.(item.bytes);
        }
        if (!line) continue;
        if (columns) {
          const cells = line.split('\t');
          if (cells.length !== columns.length)
            throw seedPreparationFailure(
              new TypeError(`Invalid VNDB column count: ${table}`),
              readPhase,
              'row-shape-invalid',
            );
          yield Object.fromEntries(columns.map((column, i) => [column, decodeCrossMediaCopy(cells[i]!)]));
        } else {
          const row: unknown = JSON.parse(line);
          if (!row || typeof row !== 'object' || Array.isArray(row))
            throw seedPreparationFailure(new TypeError('Invalid Bangumi row'), readPhase, 'row-shape-invalid');
          yield row as Row;
        }
      }
      complete = true;
    } catch (error) {
      if (requiredLinkTable && (error as { code?: unknown }).code === 'ENOENT')
        throw seedPreparationFailure(
          new TypeError('Required VNDB external-link table is missing: ' + table),
          'vndb-table-read',
          'file-missing',
        );
      if (requiredLinkTable && error instanceof TypeError)
        throw seedPreparationFailure(
          new TypeError('Invalid VNDB external-link table: ' + table, { cause: error }),
          'vndb-table-read',
          'table-invalid',
        );
      throw seedPreparationFailure(error, readPhase);
    } finally {
      stream.destroy();
      this.onTableReleased?.(file);
    }
    if (!complete || resumeFrom > 0) return;
    const key = `${provider}/${table}`,
      hash = digest.digest('hex');
    if (this.digests.has(key) && this.digests.get(key) !== hash)
      throw seedPreparationFailure(new TypeError('Dump changed during selection'), readPhase, 'table-changed');
    this.digests.set(key, hash);
  }
}

export type CrossMediaReading = {
  /** Original claim target; independent reads may return its canonical Person. */
  boundSubjectId?: string;
  source: Provider;
  externalId: string;
  subject: ReviewedSubjectRead;
  route: string;
  selection: 'selected' | 'proposed';
};
export type CrossMediaPersonIdentity = BoundPersonIdentity;
export type CrossMediaSeedResult = {
  status: 'imported' | 'imported-with-gaps';
  franchises: CrossMediaPlan['franchises'];
  members: CrossMediaMember[];
  runs: Partial<Record<Provider, ImportRunResult>> & { bangumiCharacterFidelity?: ImportRunResult };
  readings: CrossMediaReading[];
  /** Current native identities for exact source records, including their durable original binding. */
  personIdentities: CrossMediaPersonIdentity[];
  /** Current canonical Person beside each credit Person's durable original source key. */
  canonicalPersons: Record<string, string>;
  /** Independently reread adopted Character names, traits, measurements, links and served image. */
  characterCurrents?: readonly AdoptedCharacterCurrent[];
  /** Angel Beats and CLANNAD credit windows on one canonical Person after merge. */
  combinedCredits?: CombinedPersonCredits;
  /** Private comparison inputs from actual admitted records, independent of canonical read availability. */
  personReviewSources?: readonly PersonReviewSource[];
  personReview?: typeof showcasePersonReview & { pair: PersonReviewPair };
  mediaOutcomes: CrossMediaMediaOutcome[];
  workLinks: ShowcaseWorkLinkHandoff[];
  gaps: CrossMediaGap[];
  creditGaps: BangumiCreatorCreditGap[];
  vndbCreditDiagnostics: SourceVocabularyGap[];
  vndbCreditVocabularyRequirements: VndbCreditVocabularyRequirement[];
  vndbCreditVocabularyUnavailable: VndbCreditVocabularyReadFailure[];
  vndbCreditCandidateDigests?: readonly string[];
  creditRoles?: readonly BangumiCreditRoleBinding[];
  creditVocabularyRequirements?: BangumiCreditVocabularyResolution['requirements'];
  vndbCharacterProfileRequirements: ReturnType<typeof planVndbCharacterProfile>['requirements'];
  vndbCharacterProfileOmissions: ReturnType<typeof planVndbCharacterProfile>['omissions'];
  characterDiagnostics: SourceVocabularyGap[];
  episodeDiagnostics: ShowcaseEpisodeDiagnostic[];
  unresolved: { holder: string; target: string; property: string; reason: string }[];
  vndbWorkRelations: readonly VndbWorkRelationOutcome[];
  releaseSupersessions?: GraphEdgeEvidence[];
  /** Current selected work rows from the existing durable graph owner, including exact reopen. */
  workRelations?: GraphEdgeEvidence[];
  bangumiGenrePublication?: BangumiGenrePublication;
  bangumiGameGenrePublication?: BangumiGameGenrePublication;
};

export type VndbWorkRelationOutcome = Readonly<{
  sourceRecordKey: string;
  relatedRecordKey: string;
  relation: string;
  holderKey: string;
  targetKey: string;
  property: string;
  holderSubjectId: string | null;
  targetSubjectId: string | null;
  fields: readonly string[];
  citation: string | null;
  delivery: 'acknowledged' | 'unavailable';
  publication: 'pending' | 'published' | 'withheld';
  candidateId?: string;
  reason?: string;
  publicationReason?: string;
}>;

function subjectRoute(read: ReviewedSubjectRead): string {
  const subject = (read as { subject?: { id?: string; labels?: Record<string, string> } }).subject;
  return subject?.id ? showcaseSubjectRoute(subject.id, subject.labels) : '/subjects';
}

function currentWorkRead(read: ReviewedSubjectRead): CurrentWorkRead | undefined {
  const subjectId = (read as { subject?: { id?: unknown } }).subject?.id;
  if (
    typeof subjectId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(subjectId)
  )
    return undefined;
  return { subjectId, route: subjectRoute(read) };
}

function vndbRelationCitation(command: GraphEdgeEvidence['command'], sourceUrl: string): string | null {
  if (command?.op !== 'propose') return null;
  for (const reference of command.statement.references ?? []) {
    for (const part of reference.parts) {
      if (part.property.id === 'schema:url' && part.value.type === 'value' && typeof part.value.content === 'string')
        if (part.value.content === sourceUrl) return sourceUrl;
    }
  }
  return null;
}

/** Carry the selected relation's acknowledged command and current endpoint bindings to the parent seed result. */
export function buildVndbWorkRelationOutcomes(input: {
  plan: Pick<CrossMediaPlan, 'edges'>;
  evidence: readonly GraphEdgeEvidence[];
  readings: readonly CrossMediaReading[];
  unresolved: readonly UnresolvedEdge[];
}): VndbWorkRelationOutcome[] {
  const evidenceByKey = new Map(input.evidence.map((entry) => [graphEdgeKey(entry.draft), entry]));
  const unresolvedByKey = new Map(input.unresolved.map((entry) => [graphEdgeKey(entry), entry.reason]));
  const readings = new Map(
    input.readings
      .filter((reading) => reading.source === 'vndb')
      .map((reading) => [
        reading.externalId,
        reading.boundSubjectId ?? currentWorkRead(reading.subject)?.subjectId ?? null,
      ]),
  );
  return input.plan.edges
    .filter((edge) => edge.source === 'vndb' && edge.table === 'vn_relations')
    .flatMap((edge) => {
      const key = graphEdgeKey(edge);
      const evidence = evidenceByKey.get(key);
      const acknowledged = evidence?.status === 'proposed' && evidence.candidate !== undefined;
      const unresolvedReason = unresolvedByKey.get(key);
      const sourceRows = edge.vndbRelation?.evidence ?? [
        {
          sourceSubject: String(edge.record.id),
          sourceEndpoint: String(edge.record.vid),
          code: String(edge.record.relation),
          sourceUrl: edge.url,
          fields: edge.fields,
        },
      ];
      return sourceRows.map((sourceRow) => ({
        sourceRecordKey: sourceRow.sourceSubject,
        relatedRecordKey: sourceRow.sourceEndpoint,
        relation: sourceRow.code,
        holderKey: edge.holder,
        targetKey: edge.target,
        property: edge.property,
        holderSubjectId: readings.get(edge.holder) ?? null,
        targetSubjectId: readings.get(edge.target) ?? null,
        fields: sourceRow.fields,
        citation:
          vndbRelationCitation(evidence?.command, sourceRow.sourceUrl) ?? (acknowledged ? null : sourceRow.sourceUrl),
        delivery: acknowledged ? ('acknowledged' as const) : ('unavailable' as const),
        publication: 'pending' as const,
        ...(acknowledged ? { candidateId: evidence.candidate } : {}),
        ...(!acknowledged ? { reason: unresolvedReason ?? 'candidate-not-acknowledged' } : {}),
      }));
    });
}

function currentReleaseReadFailure(error: unknown): ReleaseEndpointCurrentness {
  if (!(error instanceof ImportTransportError)) return 'unavailable';
  if (error.status === 401 || error.status === 403) return 'refused';
  if (error.status === 404 || error.status === 410) return 'missing';
  if (error.status === undefined || error.status >= 500) return 'unavailable';
  return 'unknown';
}

function currentPersonIdentityReadFailure(error: unknown): 'missing' | 'refused' | 'unavailable' {
  if (!(error instanceof ImportTransportError)) return 'unavailable';
  if (error.status === 401 || error.status === 403) return 'refused';
  if (error.status === 404 || error.status === 410) return 'missing';
  return 'unavailable';
}

/** A VNDB-native endpoint is current only while its own wdt:P3180 identity still names this exact source key. */
function currentVndbIdentityEndpoint(
  read: ReviewedSubjectRead | null,
  externalId: string,
  nativeSubjectId: string,
  expectedType: string | undefined,
  nativeType: string,
  failure?: unknown,
  canonical = false,
): ReleaseEndpointCurrentness {
  if (!read) return failure === undefined ? 'unavailable' : currentReleaseReadFailure(failure);
  if (expectedType !== nativeType) return 'wrong_type';
  return currentProviderIdentity(read, {
    provider: 'vndb',
    externalId,
    nativeSubjectId,
    expectedType,
    allowCanonicalRedirect: canonical,
  });
}

function currentReleaseEndpoint(
  read: ReviewedSubjectRead | null,
  externalId: string,
  nativeSubjectId: string,
  expectedType: string | undefined,
  failure?: unknown,
): ReleaseEndpointCurrentness {
  return currentVndbIdentityEndpoint(read, externalId, nativeSubjectId, expectedType, 'wd:Q20631656', failure);
}

/**
 * A game may carry both provider identifiers. Check the exact requested source and grain
 * independently of the other key and independently of any genre selection.
 */
export function currentWorkRelationEndpoint(
  read: ReviewedSubjectRead | null,
  externalId: string,
  nativeSubjectId: string,
  expectedType: string | undefined,
  failure?: unknown,
): RelationEndpointCurrentness {
  return /^v[1-9][0-9]*$/u.test(externalId)
    ? currentVndbIdentityEndpoint(read, externalId, nativeSubjectId, expectedType, 'schema:VideoGame', failure, true)
    : currentBangumiRelationEndpoint(read, externalId, nativeSubjectId, expectedType, failure);
}

function currentBangumiRelationEndpoint(
  read: ReviewedSubjectRead | null,
  externalId: string,
  nativeSubjectId: string,
  expectedType: string | undefined,
  failure?: unknown,
): RelationEndpointCurrentness {
  if (!read) return failure === undefined ? 'unavailable' : currentReleaseReadFailure(failure);
  const personIdentity = personIdentityForSource('bangumi', externalId, expectedType);
  if (personIdentity) {
    const observation = observePersonIdentity(personIdentity, read);
    return observation.state === 'current'
      ? 'current'
      : observation.state === 'wrong_type'
        ? 'wrong_type'
        : 'identity_mismatch';
  }
  return currentProviderIdentity(read, {
    provider: 'bangumi',
    externalId,
    nativeSubjectId,
    expectedType,
  });
}

export type CrossMediaSeedExtras = {
  showcaseGameReview?: ShowcaseGameReview;
  /** Calendar date from verified source snapshot provenance for VNDB observations. */
  sourceSnapshotAsOf?: string;
  vocabularyAdmission?: ImporterOptions['vocabularyAdmission'];
  vocabularyAdmissions?: readonly NonNullable<ImporterOptions['vocabularyAdmission']>[];
  /** A bounded public-tag read could not represent the Work's whole selected set. */
  tagRefreshWithheld?: readonly string[];
  tagWeightRefreshWithheld?: readonly string[];
  /** Native IDs returned by the common explicit reviewed-catalogue publisher. */
  episodeCatalogueSubjects?: Readonly<Record<string, string>>;
  entitiesFirst?: boolean;
  recordConcurrency?: ImporterOptions['recordConcurrency'];
  recordImportProgress?: SeedFinalization<'record-import'>;
  sourceVocabulary?: SourceVocabularyBindings;
  vndbCreditReferences?: VndbCreditVocabularyReferences;
  vndbCharacterProfileBindings?: SourceVocabularyBindings;
  providers?: readonly Provider[];
  mediaDeadlineMs?: ImporterOptions['mediaDeadlineMs'];
  onConversionOutput?: ImporterOptions['onConversionOutput'];
  /** The ordinary CLI supplies its existing authenticated read port. */
  bangumiGenrePort?: ReviewedCataloguePort;
  /** The selected showcase journal checkpoints complete Bangumi candidate listings. */
  showcaseJournal?: ShowcaseJournal;
  /** Reviewed Game platform/engine Concepts; UUID/label values are lookup hints only. */
  bangumiGameEnvironment?: { readonly bindings: readonly BangumiGameEnvironmentBinding[] };
  /** Finite exact Game-template bindings used only by the explicit local showcase flow. */
  bangumiGameGenreBindings?: BangumiGameGenreBindings;
  readPublicSubject?: (subjectId: string) => Promise<ReviewedSubjectRead>;
  prepareBangumiCreatorCreditBindings?: (input: {
    plan: CrossMediaPlan;
    result: CrossMediaSeedResult;
    drafts: readonly BangumiCreatorCreditDraft[];
    read(subjectId: string): Promise<ReviewedSubjectRead | null>;
  }) => Promise<BangumiCreditVocabularyResolution>;
};

export async function seedCrossMedia(
  plan: CrossMediaPlan,
  path: string,
  port: CrossMediaPort,
  destination?: { origin: string },
  extras?: CrossMediaSeedExtras,
  characterBindings?: SourceVocabularyBindings,
) {
  const progress = extras?.recordImportProgress;
  progress?.enter('record-admission');
  const providers = extras?.providers ?? (['bangumi', 'vndb'] as const);
  const vndbCredits = providers.includes('vndb')
    ? await prepareShowcaseVndbCredits(plan, port, extras?.vndbCreditReferences, extras?.readPublicSubject)
    : undefined;
  const characterProfile = providers.includes('vndb') ? planVndbCharacterProfile(plan) : undefined;
  const characterProfileAdmission =
    characterProfile === undefined
      ? undefined
      : vndbCharacterProfileAdmission(
          characterProfile,
          extras?.vndbCharacterProfileBindings ?? { releaseDigest: bundledDigest, schemes: [], concepts: [] },
        );
  const existingAdmission =
    extras?.vocabularyAdmission || vndbCredits || characterProfileAdmission
      ? {
          request(context: Parameters<NonNullable<NonNullable<ImporterOptions['vocabularyAdmission']>['request']>>[0]) {
            return combineSourceVocabularyRequests([
              extras?.vocabularyAdmission?.request?.(context),
              vndbCredits?.vocabularyAdmission.request?.(context),
              characterProfileAdmission?.request?.(context),
            ]);
          },
        }
      : undefined;
  const episodeBindings = extras?.episodeCatalogueSubjects
    ? await readShowcaseEpisodeTypeBindings(port, extras.episodeCatalogueSubjects)
    : undefined;
  const episodeDiagnostics = episodeBindings
    ? showcaseEpisodeAdmissionDiagnostics(plan.entities.bangumi, episodeBindings)
    : [];
  const vocabularyAdmission = composeVocabularyAdmissions(
    existingAdmission,
    ...(extras?.vocabularyAdmissions ?? []),
    ...(episodeBindings ? [showcaseEpisodeVocabularyAdmission(episodeBindings)] : []),
  );
  const tagRefreshWithheld = new Set(extras?.tagRefreshWithheld);
  const tagWeightRefreshWithheld = new Set(extras?.tagWeightRefreshWithheld);
  let importer!: ReturnType<typeof createImporter>;
  let graphStore: CrossMediaGraph | undefined;
  const openGraph = () => (graphStore ??= new CrossMediaGraph(importer.session.store.database));
  const bangumiFidelityRecords = [...plan.records.bangumi, ...plan.entities.bangumi];
  const bangumiCharacterAppearances = [...(plan.characterAppearances ?? []), ...(plan.gameCharacterAppearances ?? [])];
  const hasBangumiFidelityInput =
    bangumiCharacterAppearances.length > 0 ||
    bangumiFidelityRecords.some((record) => record.key.startsWith('character:'));
  let reconcileBangumiFidelity = false;
  let genreAdapter: ReturnType<typeof createShowcaseBangumiGenreLookup> | undefined;
  let gameEnvironmentAdapter: ReturnType<typeof createShowcaseBangumiGameEnvironmentLookup> | undefined;
  let gameGenreAdapter: ReturnType<typeof createShowcaseBangumiGameGenreLookup> | undefined;
  const identifierLookup =
    extras?.bangumiGenrePort || extras?.bangumiGameEnvironment
      ? {
          async resolve(input: Parameters<NonNullable<ImporterOptions['identifierLookup']>['resolve']>[0]) {
            const parts: ImportIdentifierResolution[] = [];
            if (extras?.bangumiGenrePort) {
              genreAdapter ??= createShowcaseBangumiGenreLookup(
                crossMediaAliases.bangumi,
                importer.session.bindings,
                extras.bangumiGenrePort,
              );
              parts.push(await genreAdapter.lookup.resolve(input));
              gameGenreAdapter ??= createShowcaseBangumiGameGenreLookup(
                crossMediaAliases.bangumi,
                extras.bangumiGameGenreBindings,
                extras.bangumiGenrePort,
              );
              parts.push(await gameGenreAdapter.lookup.resolve(input));
            }
            if (extras?.bangumiGameEnvironment) {
              gameEnvironmentAdapter ??= createShowcaseBangumiGameEnvironmentLookup({
                sourceAlias: crossMediaAliases.bangumi,
                bindings: extras.bangumiGameEnvironment.bindings,
                read: async (id) => {
                  try {
                    return await port.readReviewedSubject(id);
                  } catch {
                    return null;
                  }
                },
              });
              parts.push(await gameEnvironmentAdapter.resolve(input));
            }
            return mergeIdentifierResolutions(parts);
          },
        }
      : undefined;
  const importerOptions: ImporterOptions = {
    path,
    ...(destination ? { destination } : {}),
    ...(identifierLookup ? { identifierLookup } : {}),
    ...(vocabularyAdmission ? { vocabularyAdmission } : {}),
    separatelyOwnedCandidates(candidates) {
      const graphOwned = openGraph().ownedCandidates(candidates);
      const heldTags = vndbTagCandidatesToRetain(
        candidates,
        tagRefreshWithheld,
        crossMediaAliases.vndb,
        tagWeightRefreshWithheld,
      );
      const retained = heldTags.length ? new Set([...graphOwned, ...heldTags]) : graphOwned;
      if (!hasBangumiFidelityInput || reconcileBangumiFidelity) return retained;
      // Baseline and unbound passes cannot reconcile vocabulary facts from the bound fidelity pass.
      return new Set([
        ...retained,
        ...candidates
          .filter((candidate) => ownsBangumiCharacterFidelityCandidate(candidate, crossMediaAliases.bangumi))
          .map(({ candidate }) => candidate),
      ]);
    },
    ...(vndbCredits
      ? { recordConcurrency: 1 }
      : extras?.recordConcurrency === undefined
        ? {}
        : { recordConcurrency: extras.recordConcurrency }),
    ...(extras?.mediaDeadlineMs === undefined ? {} : { mediaDeadlineMs: extras.mediaDeadlineMs }),
    ...(extras?.onConversionOutput === undefined ? {} : { onConversionOutput: extras.onConversionOutput }),
    transport: {
      batchWrite: (request) => port.batch(request),
      setSourceRecordMetadata: (request, signal) => port.setSourceRecordMetadata(request, signal),
      readFence: (tuple) =>
        port.fence({ source: tuple.source, externalId: tuple.external_id, fieldGroup: tuple.field_group }),
      writeSourceStatistic: (request, signal) => port.writeSourceStatistic(request, signal),
      clearSourceStatistic: (request, signal) => port.clearSourceStatistic(request, signal),
      ...(port.readSourceObservationHead
        ? { readSourceObservationHead: port.readSourceObservationHead.bind(port) }
        : {}),
    },
  };
  importer = createImporter(importerOptions);
  const runs: CrossMediaSeedResult['runs'] = {};
  const readings: CrossMediaReading[] = [];
  const personIdentities: CrossMediaPersonIdentity[] = [];
  const mediaAttempts = new Map<string, CrossMediaMediaOutcome>();
  const onlyPendingBangumiCovers = (
    provider: Provider,
    result: ImportRunResult,
  ): result is ImportRunResult & { runId: string } => {
    if (
      provider !== 'bangumi' ||
      result.status !== 'bulk-failed' ||
      result.diagnostic !== 'Durable operations remain unresolved' ||
      !result.runId
    )
      return false;
    const alias = crossMediaAliases.bangumi;
    const store = importer.session.store;
    const active = store.peekActive(alias);
    if (!active || active.run.id !== result.runId || active.status !== 'ready') return false;
    const resume = store.stagingResumeState(active.run);
    if (resume.status !== 'ready' || resume.pending || !resume.covers || store.hasUnresolvedAggregates(active.run))
      return false;
    const coverKeys = new Set<string>();
    let after: string | undefined;
    for (;;) {
      const page = store.pageDeferredCovers(active.run, { ...(after ? { after } : {}), limit: 100 });
      for (const deferred of page) {
        const key = deferred.row.recordKey;
        const outcome = mediaAttempts.get(`${alias}\0${key}`);
        const claim = importer.session.bindings.claim({ source: alias, external_id: key });
        if (
          !outcome ||
          !['pending', 'fenced', 'refused', 'unknown'].includes(outcome.status) ||
          claim?.state !== 'bound' ||
          outcome.containerId !== claim.subject ||
          store.key(alias, key, active.run).resolved ||
          !store.key(alias, key, active.run).coverPending
        )
          return false;
        coverKeys.add(key);
      }
      if (page.length) after = page.at(-1)!.row.recordKey;
      if (page.length < 100) break;
    }
    if (!coverKeys.size) return false;
    const unresolved = new Set<string>();
    after = undefined;
    for (;;) {
      const page = store.pageStaged(active.run, { ...(after ? { after } : {}), limit: 100 });
      for (const staged of page) {
        const state = store.key(alias, staged.row.recordKey, active.run);
        if (state.resolved) continue;
        if (!state.coverPending || !coverKeys.has(staged.row.recordKey)) return false;
        unresolved.add(staged.row.recordKey);
      }
      if (page.length) after = page.at(-1)!.row.recordKey;
      if (page.length < 100) break;
    }
    return unresolved.size === coverKeys.size;
  };
  try {
    if (port.requestMedia && port.mediaStatus) {
      const resolver = createMediaResolver({
        bindings: importer.session.bindings,
        port: {
          readFence: (tuple, signal) =>
            port.fence({ source: tuple.source, externalId: tuple.externalId, fieldGroup: tuple.fieldGroup }, signal),
          importFromUrl: (bytes, key, signal) => port.requestMedia!(bytes, key, signal),
          importStatus: (id, signal) => port.mediaStatus!(id, signal),
        },
      });
      importerOptions.mediaResolver = {
        async resolve(input) {
          const source = [...(plan.coverSources ?? []), ...(plan.creatorImageSources ?? [])].find(
            (item) => item.sourceAlias === input.owner.source && item.externalId === input.owner.external_id,
          );
          ensure(
            source?.sourceStatus === 'available' && source.sourceUrl,
            'Media intent has no admitted Bangumi image source',
          );
          ensure(input.mediaImportIntents.length === 1, 'Unexpected Bangumi showcase media asset count');
          const intent = input.mediaImportIntents[0]!;
          const sourceRecord = [...plan.records.bangumi, ...plan.entities.bangumi].find(
            (row) => row.key === source.externalId,
          );
          ensure(sourceRecord, 'Bangumi cover source record is missing');
          const conversion = bindSourceRegistration(selectedFamilyAdmission('bangumi'), {
            source: source.sourceAlias,
            converterRevision: crossMediaBangumiRevision,
          }).convert(
            {
              external_id: sourceRecord.key,
              record_revision: sourceRecord.revision ?? 'unversioned',
              record: sourceRecord.payload,
            },
            { source: source.sourceAlias, subjectId: input.subject },
          );
          const expectedIntent = (
            conversion as typeof conversion & { mediaImportIntents?: typeof input.mediaImportIntents }
          ).mediaImportIntents?.[0];
          const expectedDigest = source.externalId.startsWith('character:')
            ? crossMediaCoverDigest(conversion.digest, source.sourceUrl)
            : conversion.digest;
          ensure(
            expectedIntent &&
              JSON.stringify(expectedIntent) === JSON.stringify(intent) &&
              intent.containerId === input.subject &&
              intent.sourceUrl === source.sourceUrl &&
              intent.provenance.source === source.sourceAlias &&
              intent.provenance.external_id === source.externalId &&
              intent.provenance.record_revision === source.sourceRevision &&
              intent.provenance.field_group === 'cover' &&
              intent.provenance.digest === expectedDigest &&
              intent.credit.rightsHolder === '(c) rights holder' &&
              intent.credit.via.name === 'Bangumi' &&
              intent.credit.via.url === bangumiRecordUrl(source.externalId) &&
              intent.credit.license === 'LicenseRef-unknown' &&
              intent.provenance.references.some((reference) =>
                reference.parts.some((part) => part.value.type === 'value' && part.value.content === source.sourceUrl),
              ),
            'Bangumi cover intent does not match its admitted source evidence',
          );
          const recordKey = `${source.sourceAlias}\0${source.externalId}`;
          let resolution: Awaited<ReturnType<typeof resolver.resolve>>;
          try {
            resolution = await resolver.resolve({
              owner: input.owner,
              containerId: input.subject,
              mediaImportIntents: input.mediaImportIntents,
              signal: input.signal,
              ...(input.deferPending === undefined ? {} : { deferPending: input.deferPending }),
            });
          } catch (error) {
            if (!(error instanceof ImportTransportError)) throw error;
            if (
              error.retryable &&
              ((error.status === 503 && error.code === 'dependency_unavailable') ||
                (error.status === 429 && error.code === 'rate_limited'))
            ) {
              // The ordinary cover coordinator resumes the sealed intent within its existing deadline.
              // No reservation or Media ID has been acknowledged yet.
              mediaAttempts.set(recordKey, {
                ...source,
                status: 'pending',
                containerId: input.subject,
                credit: intent.credit,
                provenance: intent.provenance,
                code: 'media-intent-not-delivered',
              });
              return { status: 'pending', failure: error };
            }
            const refused =
              error.status !== undefined &&
              error.status >= 400 &&
              error.status < 500 &&
              error.status !== 408 &&
              error.status !== 409 &&
              error.status !== 429;
            if (refused) {
              mediaAttempts.set(recordKey, {
                ...source,
                status: 'refused',
                containerId: input.subject,
                code: 'media-import-refused',
              });
              throw error;
            }
            mediaAttempts.set(recordKey, {
              ...source,
              status: 'unknown',
              containerId: input.subject,
              code: 'media-import-unknown',
            });
            return { status: 'pending', failure: error };
          }
          if (resolution.outcome === 'fenced') {
            mediaAttempts.set(recordKey, { ...source, status: 'fenced', containerId: input.subject });
            return { status: 'pending' };
          }
          const asset = resolution.assets[0]!;
          const mediaId = asset.outcome === 'available' ? resolution.mediaIds[asset.sourceUrl] : undefined;
          const observed: CrossMediaMediaOutcome = {
            ...source,
            status: asset.outcome,
            mediaState: asset.mediaState,
            containerId: input.subject,
            mediaKey: asset.key,
            ...(mediaId ? { mediaId } : {}),
            credit: intent.credit,
            provenance: intent.provenance,
          };
          mediaAttempts.set(recordKey, observed);
          if (asset.outcome === 'rejected') return { status: 'rejected' };
          if (asset.mediaState === 'reserved' || asset.mediaState === 'uploaded')
            return { status: 'pending', mediaState: asset.mediaState };
          ensure(
            mediaId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(mediaId),
            'Available media identity is invalid',
          );
          return { status: 'available', mediaIds: resolution.mediaIds };
        },
      };
    }
    const nativeTypes = new Map<string, string>();
    const personSourceEvidence = new Map<string, { record: SourceRecord; digest: string; converterRevision: string }>();
    const currentReads = new Map<string, Promise<ReviewedSubjectRead | null>>();
    const currentReadFailures = new Map<string, unknown>();
    const readCurrent = (subjectId: string): Promise<ReviewedSubjectRead | null> => {
      let pending = currentReads.get(subjectId);
      if (!pending) {
        pending = port.readReviewedSubject(subjectId).catch((error: unknown) => {
          currentReadFailures.set(subjectId, error);
          return null;
        });
        currentReads.set(subjectId, pending);
      }
      return pending;
    };
    let resumeBangumiCovers: (() => Promise<ImportRunResult>) | undefined;
    for (const provider of providers) {
      if (!plan.records[provider].length && !plan.entities[provider].length) continue;
      progress?.enter(provider === 'bangumi' ? 'bangumi-records' : 'vndb-records');
      const created = bindSourceRegistration(selectedFamilyAdmission(provider), {
        source: crossMediaAliases[provider],
        converterRevision: provider === 'bangumi' ? crossMediaBangumiRevision : entityRevision,
        ...(provider === 'vndb' && extras?.sourceSnapshotAsOf !== undefined
          ? { sourceSnapshotAsOf: extras.sourceSnapshotAsOf }
          : {}),
      });
      // Bound Bangumi statements are limited to the released profile of each record's native subject type.
      const registration =
        provider === 'bangumi'
          ? admitBoundProposals(created, (externalId) =>
              nativeTypes.get(`${crossMediaAliases[provider]}\u0000${externalId}`),
            )
          : created;
      for (const record of [...plan.records[provider], ...plan.entities[provider]]) {
        const conversion = registration.convert(
          {
            external_id: record.key,
            record_revision: record.revision ?? 'unversioned',
            record: record.payload,
          },
          { source: registration.source },
        );
        const bootstrap = conversion.proposals.find((command) => command.op === 'create');
        if (bootstrap?.op === 'create') {
          nativeTypes.set(`${crossMediaAliases[provider]}\u0000${record.key}`, bootstrap.subject.type);
          if (personIdentityForSource(provider, record.key, bootstrap.subject.type))
            personSourceEvidence.set(`${crossMediaAliases[provider]}\u0000${record.key}`, {
              record,
              digest: conversion.digest,
              converterRevision: conversion.converter_revision,
            });
        }
      }
      if (provider === 'vndb' && extras?.showcaseGameReview) {
        const { bangumiId, vndbId } = showcaseGamePair;
        const bangumi = plan.records.bangumi.find((record) => record.key === bangumiId);
        const vndb = plan.records.vndb.find((record) => record.key === vndbId);
        if (bangumi && vndb) {
          const holder = importer.session.bindings.claim({ source: crossMediaAliases.bangumi, external_id: bangumiId });
          const peer = importer.session.bindings.claim({ source: crossMediaAliases.vndb, external_id: vndbId });
          ensure(holder?.state === 'bound' && isBangumiVideoGame(bangumi.payload), 'Missing reviewed game work');
          const subjectId = holder.subject;
          ensure(
            !peer || peer.state === 'pending' || (peer.state === 'bound' && peer.subject === subjectId),
            'Conflicting reviewed game claims',
          );
          const identity = (source: 'bangumi' | 'vndb', record: SourceRecord, property: string) => {
            const converter =
              source === 'vndb'
                ? registration
                : bindSourceRegistration(selectedFamilyAdmission(source), {
                    source: crossMediaAliases.bangumi,
                    converterRevision: crossMediaBangumiRevision,
                  });
            const output = converter.convert(
              { external_id: record.key, record_revision: record.revision ?? 'unversioned', record: record.payload },
              { source: converter.source, subjectId },
            );
            const proposal = output.proposals.find(
              (row) => row.op === 'propose' && row.statement.property.id === property,
            );
            ensure(proposal?.op === 'propose', 'Missing reviewed game identity proposal');
            return proposal;
          };
          // A sealed bootstrap already follows successful publication. Replay its exact body if
          // pending, or ask the catalogue to recheck a bound pair without another editorial pass.
          const binding = peer
            ? { ...showcaseGamePair, subjectId }
            : await publishShowcaseGameIdentity(
                extras.showcaseGameReview,
                subjectId,
                identity('bangumi', bangumi, 'wdt:P5732'),
                identity('vndb', vndb, 'wdt:P3180'),
              );
          importer.bindSessionDependencies({ reviewedGameBindings: [binding] });
        }
      }
      async function* records() {
        if (extras?.entitiesFirst || (provider === 'vndb' && vndbCredits !== undefined)) {
          yield* plan.entities[provider];
          yield* plan.records[provider];
        } else {
          yield* plan.records[provider];
          yield* plan.entities[provider];
        }
      }
      const run = await importer.runRecords(registration, records());
      if (run.status !== 'committed') {
        if (!onlyPendingBangumiCovers(provider, run)) throw seedImportRunFailure(provider, run);
        resumeBangumiCovers = () => importer.resumeExisting(registration, { expectedGeneration: run.runId });
        progress?.enter('bangumi-cover-handoff');
      }
      runs[provider] = run;
    }
    let fidelity: Awaited<ReturnType<typeof runBangumiCharacterFidelity>> | undefined;
    // Without Character bindings, the baseline can hand off its current reads while a cover-only
    // generation stays sealed. The vocabulary stage reseeds with current bindings.
    if (
      providers.includes('bangumi') &&
      hasBangumiFidelityInput &&
      (resumeBangumiCovers === undefined || characterBindings !== undefined)
    ) {
      if (resumeBangumiCovers) {
        progress?.enter('bangumi-cover-continuation');
        const resumed = await resumeBangumiCovers();
        if (resumed.status !== 'committed') throw seedImportRunFailure('bangumi', resumed);
        runs.bangumi = resumed;
      }
      progress?.enter('bangumi-character-fidelity');
      reconcileBangumiFidelity = characterBindings !== undefined;
      fidelity = await runBangumiCharacterFidelity({
        importer,
        port,
        sourceAlias: crossMediaAliases.bangumi,
        records: bangumiFidelityRecords,
        appearances: bangumiCharacterAppearances,
        ...(characterBindings === undefined ? {} : { bindings: characterBindings }),
      });
      reconcileBangumiFidelity = false;
      if (fidelity.run.status !== 'committed') throw seedImportRunFailure('bangumi', fidelity.run);
      runs.bangumiCharacterFidelity = fidelity.run;
    }
    progress?.enter('graph-delivery');
    const graphEdges = vndbCredits?.deliveryEdges(plan.edges) ?? plan.edges;
    const releaseSupersessionDrafts = graphEdges.filter(
      (draft) =>
        draft.source === 'vndb' &&
        draft.table === 'releases_supersedes' &&
        draft.property === 'rezics:releaseSupersedes',
    );
    let graph: CrossMediaGraph;
    try {
      graph = openGraph();
      graph.remember(graphEdges);
    } catch (error) {
      throw recordSeedBatchFailure(error, 'graph-retain', 'local-failure');
    }
    const delivered = await graph.deliver({
      claim: (owner) => importer.session.bindings.claim(owner),
      nativeType: (externalId, alias) => nativeTypes.get(`${alias ?? crossMediaAliases.bangumi}\u0000${externalId}`),
      async currentReleaseEndpoint(externalId, nativeSubjectId) {
        const read = await readCurrent(nativeSubjectId);
        return currentReleaseEndpoint(
          read,
          externalId,
          nativeSubjectId,
          nativeTypes.get(`${crossMediaAliases.vndb}\u0000${externalId}`),
          currentReadFailures.get(nativeSubjectId),
        );
      },
      async currentRelationEndpoint(externalId, nativeSubjectId, expectedType) {
        const read = await readCurrent(nativeSubjectId);
        return currentWorkRelationEndpoint(
          read,
          externalId,
          nativeSubjectId,
          expectedType,
          currentReadFailures.get(nativeSubjectId),
        );
      },
      async currentPersonIdentity(alias, externalId, nativeSubjectId) {
        const provider: Provider = alias === crossMediaAliases.bangumi ? 'bangumi' : 'vndb';
        const identity = personIdentityForSource(provider, externalId, nativeTypes.get(`${alias}\u0000${externalId}`));
        if (!identity) return false;
        const read = await readCurrent(nativeSubjectId);
        return read !== null && observePersonIdentity(identity, read).state === 'current';
      },
      fence: (input) => port.fence(input),
      batch: (...args) => port.batch(...args),
      journal: {
        prepare: (command) => {
          const owner = { source: command.source.source, external_id: command.source.external_id };
          const prefix = `${owner.source}:${owner.external_id}:`;
          const keyed = command.key.startsWith(prefix) ? command : { ...command, key: `${prefix}${command.key}` };
          return importer.session.bindings.prepare(owner, sourceDigest([keyed]), { commands: [keyed] });
        },
        acknowledge: (command, result) => {
          const owner = { source: command.source.source, external_id: command.source.external_id };
          importer.session.bindings.acknowledge(owner, command.key, { results: [result] });
        },
      },
      relationSnapshots: [
        ...(plan.workLinkSnapshot
          ? [
              {
                provider: 'vndb' as const,
                table: 'extlinks',
                currentKeys: graphEdges
                  .filter((edge) => edge.source === 'vndb' && edge.table === 'extlinks' && edge.targetAlias)
                  .map(graphEdgeKey),
                currentIdentities: graphEdges
                  .filter((edge) => edge.source === 'vndb' && edge.table === 'extlinks' && edge.targetAlias)
                  .map(graphEdgeIdentity),
                ...plan.workLinkSnapshot,
              },
            ]
          : []),
        {
          provider: 'bangumi',
          table: 'subject-relations',
          currentKeys: graphEdges.filter((edge) => edge.relation).map(graphEdgeKey),
          currentIdentities: graphEdges.filter((edge) => edge.relation).map(graphEdgeIdentity),
          scope: plan.relationScope,
          digest: plan.relationSnapshotDigest,
          complete: plan.relationSnapshotComplete,
        },
        ...(plan.vndbRelationSnapshot
          ? [
              {
                provider: 'vndb' as const,
                table: 'vn_relations',
                currentKeys: graphEdges.filter((edge) => edge.vndbRelation).map(graphEdgeKey),
                currentIdentities: graphEdges.filter((edge) => edge.vndbRelation).map(graphEdgeIdentity),
                ...plan.vndbRelationSnapshot,
              },
            ]
          : []),
      ],
    });
    progress?.enter('current-reads');
    const keys = [...plan.records.bangumi, ...plan.entities.bangumi, ...plan.records.vndb, ...plan.entities.vndb];
    const boundRecords = keys.flatMap((record) => {
      const provider: Provider = record.source === 'vndb' ? 'vndb' : 'bangumi';
      const sourceAlias = crossMediaAliases[provider];
      const claim = importer.session.bindings.claim({ source: sourceAlias, external_id: record.key });
      return claim?.state === 'bound' ? [{ record, provider, sourceAlias, claim }] : [];
    });
    const subjectIds = [...new Set(boundRecords.map(({ claim }) => claim.subject))];
    // Independent current reads share the native Subject lane with other callers.
    const readWidth = 4;
    for (let offset = 0; offset < subjectIds.length; offset += readWidth)
      await Promise.all(subjectIds.slice(offset, offset + readWidth).map(readCurrent));
    const sourceIdentityGaps: CrossMediaGap[] = [];
    const personReviewSources: PersonReviewSource[] = [];
    for (const { record, provider, sourceAlias, claim } of boundRecords) {
      const evidence = personSourceEvidence.get(`${sourceAlias}\u0000${record.key}`);
      if (evidence) {
        const reviewSource = personReviewSource({
          ...evidence,
          nativeType: 'schema:Person',
          sourceAlias,
          boundSubjectId: claim.subject,
        });
        if (reviewSource) personReviewSources.push(reviewSource);
      }
      const subjectRead = await readCurrent(claim.subject);
      const expectedType = nativeTypes.get(`${sourceAlias}\u0000${record.key}`);
      const personIdentity = personIdentityForSource(provider, record.key, expectedType);
      if (personIdentity) {
        if (!subjectRead) {
          const state = currentPersonIdentityReadFailure(currentReadFailures.get(claim.subject));
          sourceIdentityGaps.push({
            source: provider,
            fields: [personIdentity.property],
            record: { external_id: record.key },
            reason: `Current reviewed Person identity read is ${state}`,
            property: personIdentity.property,
          });
          continue;
        }
        const observation = observePersonIdentity(personIdentity, subjectRead);
        if (observation.state !== 'current') {
          sourceIdentityGaps.push({
            source: provider,
            fields: [personIdentity.property],
            record: { external_id: record.key },
            reason:
              observation.state === 'wrong_type'
                ? 'Current source identity resolves to a non-Person'
                : observation.state === 'conflicting'
                  ? 'Current Person carries conflicting identifiers for this provider'
                  : 'Current source identity association is missing',
            property: personIdentity.property,
          });
          continue;
        }
        personIdentities.push({ ...observation, boundSubjectId: claim.subject });
        readings.push({
          boundSubjectId: claim.subject,
          source: provider,
          externalId: record.key,
          subject: subjectRead,
          route: subjectRoute(subjectRead),
          selection: 'selected',
        });
        continue;
      }
      if (provider === 'vndb' && /^[vr][1-9][0-9]*$/u.test(record.key)) {
        const status = subjectRead
          ? currentProviderIdentity(subjectRead, {
              provider,
              externalId: record.key,
              nativeSubjectId: claim.subject,
              expectedType,
            })
          : currentReleaseReadFailure(currentReadFailures.get(claim.subject));
        if (status !== 'current') {
          const kind = record.key.startsWith('r') ? 'release' : 'work';
          sourceIdentityGaps.push({
            source: 'vndb',
            fields: ['wdt:P3180'],
            record: { external_id: record.key },
            reason: `Current VNDB ${kind} descriptor is ${status}`,
            property: 'wdt:P3180',
          });
          continue;
        }
        readings.push({
          boundSubjectId: claim.subject,
          source: provider,
          externalId: record.key,
          subject: subjectRead!,
          route: subjectRoute(subjectRead!),
          selection: 'selected',
        });
        continue;
      }
      if (provider === 'bangumi') {
        const identity = providerSourceIdentity(provider, record.key, expectedType);
        const status = subjectRead
          ? currentProviderIdentity(subjectRead, {
              provider,
              externalId: record.key,
              nativeSubjectId: claim.subject,
              expectedType,
            })
          : currentReleaseReadFailure(currentReadFailures.get(claim.subject));
        if (status !== 'current') {
          if (identity?.kind === 'value')
            sourceIdentityGaps.push({
              source: 'bangumi',
              fields: [identity.property],
              record: { external_id: record.key },
              reason: `Current source identity association is ${status}`,
              property: identity.property,
            });
          else if (identity?.kind === 'source-tuple')
            sourceIdentityGaps.push({
              source: 'bangumi',
              fields: [],
              record: { external_id: record.key },
              reason: `Current source tuple binding is ${status}`,
            });
          continue;
        }
        readings.push({
          boundSubjectId: claim.subject,
          source: provider,
          externalId: record.key,
          subject: subjectRead!,
          route: subjectRoute(subjectRead!),
          selection: 'selected',
        });
        continue;
      }
      ensure(subjectRead, 'Current bound source subject is unavailable');
      readings.push({
        boundSubjectId: claim.subject,
        source: provider,
        externalId: record.key,
        subject: subjectRead,
        route: subjectRoute(subjectRead),
        selection: 'selected',
      });
    }
    const unresolved = delivered.unresolved.map((edge) => ({
      holder: edge.holder,
      target: edge.target,
      property: edge.property,
      reason: edge.reason,
    }));
    const vndbWorkRelationEdges = graphEdges.filter((edge) => edge.source === 'vndb' && edge.table === 'vn_relations');
    const vndbWorkRelations = buildVndbWorkRelationOutcomes({
      plan: { edges: vndbWorkRelationEdges },
      evidence: graph.evidence(vndbWorkRelationEdges),
      readings,
      unresolved: delivered.unresolved,
    });
    const baseResult: CrossMediaSeedResult = {
      status:
        plan.gaps.length ||
        delivered.gaps.length ||
        unresolved.length ||
        sourceIdentityGaps.length ||
        (vndbCredits?.diagnostics.length ?? 0) ||
        (vndbCredits?.vocabularyUnavailable.length ?? 0) ||
        (characterProfile?.omissions.length ?? 0) ||
        episodeDiagnostics.length ||
        fidelity?.gaps.length
          ? 'imported-with-gaps'
          : 'imported',
      franchises: plan.franchises,
      members: plan.members,
      runs,
      readings,
      personIdentities,
      canonicalPersons: Object.fromEntries(
        personIdentities.map((entry) => [entry.identity.externalId, entry.currentSubjectId]),
      ),
      personReviewSources,
      personReview: {
        ...showcasePersonReview,
        pair: selectPersonReviewPair(personReviewSources, showcasePersonReview.selection),
      },
      mediaOutcomes: [],
      workLinks: [],
      gaps: [
        ...plan.gaps,
        ...sourceIdentityGaps,
        ...delivered.gaps.map((gap) => ({
          source: (gap.table === 'producers_relations' ? 'vndb' : 'bangumi') as Provider,
          fields: fieldsOf(gap.table ?? 'subject-relations', gap.record),
          record: gap.record,
          reason: gap.reason,
          ...(gap.code === undefined ? {} : { code: gap.code }),
          ...(gap.endpoint === undefined ? {} : { endpoint: gap.endpoint }),
          ...(gap.property === undefined ? {} : { property: gap.property }),
          ...(gap.requiredProfile === undefined ? {} : { requiredProfile: gap.requiredProfile }),
        })),
      ],
      creditGaps: [],
      vndbCreditDiagnostics: vndbCredits?.diagnostics ?? [],
      vndbCreditVocabularyRequirements: vndbCredits?.requirements ?? [],
      vndbCreditVocabularyUnavailable: vndbCredits?.vocabularyUnavailable ?? [],
      ...(vndbCredits ? { vndbCreditCandidateDigests: [...vndbCredits.candidateDigests].sort() } : {}),
      vndbCharacterProfileRequirements: characterProfile?.requirements ?? [],
      vndbCharacterProfileOmissions: characterProfile?.omissions ?? [],
      characterDiagnostics: fidelity?.gaps ?? [],
      episodeDiagnostics,
      unresolved,
      vndbWorkRelations,
      releaseSupersessions: graph.evidence(releaseSupersessionDrafts),
      workRelations: graph.evidence(graphEdges.filter((edge) => edge.table === 'subject-relations')),
    };
    progress?.enter('creator-credits');
    const vocabulary = extras?.prepareBangumiCreatorCreditBindings
      ? await extras.prepareBangumiCreatorCreditBindings({
          plan,
          result: baseResult,
          drafts: plan.credits,
          read: (subjectId) => (extras.readPublicSubject ?? port.readReviewedSubject)(subjectId),
        })
      : undefined;
    if (vocabulary) currentReads.clear();
    const bindings = combineBangumiCreditBindings(
      extras?.sourceVocabulary,
      vocabulary?.bindings ?? { releaseDigest: bundledDigest, schemes: [], concepts: [] },
    );
    const bangumiRegistration = createSelectedFamilySourceRegistration('bangumi', crossMediaAliases.bangumi);
    const credits = await deliverBangumiCreatorCredits({
      alias: crossMediaAliases.bangumi,
      converterRevision: crossMediaBangumiRevision,
      drafts: plan.credits,
      bindings,
      claim: (owner) => importer.session.bindings.claim(owner),
      batch: (request) => port.batch(request),
      fence: (tuple) => port.fence(tuple),
      read: (subjectId) =>
        extras?.readPublicSubject
          ? extras.readPublicSubject(subjectId)
          : (readCurrent(subjectId) as Promise<ReviewedSubjectRead>),
      expectedNativeType: (externalId) => nativeTypes.get(`${crossMediaAliases.bangumi}\u0000${externalId}`),
      metadataFor: (work) => {
        const record = [...plan.records.bangumi, ...plan.entities.bangumi].find((row) => row.key === work);
        ensure(record, `Missing selected Bangumi work for credit ${work}`);
        const conversion = bangumiRegistration.convert(
          { external_id: record.key, record_revision: record.revision, record: record.payload },
          { source: crossMediaAliases.bangumi },
        );
        return {
          digest: conversion.digest,
          recordRevision: record.revision,
          recordUrl: bangumiRecordUrl(work),
        };
      },
    });
    const currentWorkReads = new Map<string, CurrentWorkRead>();
    for (const reading of readings) {
      const current = currentWorkRead(reading.subject);
      if (current) currentWorkReads.set(`${reading.source}\u0000${reading.externalId}`, current);
    }
    for (const link of plan.workLinks) {
      const externalId = link.bangumiExternalId;
      if (externalId === undefined) continue;
      const key = `bangumi\u0000${externalId}`;
      if (currentWorkReads.has(key)) continue;
      const claim = importer.session.bindings.claim({ source: crossMediaAliases.bangumi, external_id: externalId });
      if (claim?.state !== 'bound') continue;
      const subject = await readCurrent(claim.subject);
      const current = subject ? currentWorkRead(subject) : undefined;
      if (current) currentWorkReads.set(key, current);
    }
    const workLinks = resolveShowcaseWorkLinkHandoffs(plan.workLinks, currentWorkReads);
    progress?.enter('genre-readback');
    const bangumiGenrePublication =
      genreAdapter && providers.includes('bangumi')
        ? await prepareShowcaseBangumiGenres({
            sourceAlias: crossMediaAliases.bangumi,
            records: plan.records.bangumi,
            bindings: importer.session.bindings,
            port: extras!.bangumiGenrePort!,
            lookupDiagnostics: genreAdapter.diagnostics(),
            ...(extras?.showcaseJournal ? { journal: extras.showcaseJournal } : {}),
          })
        : undefined;
    const bangumiGameGenrePublication =
      gameGenreAdapter && providers.includes('bangumi')
        ? await prepareShowcaseBangumiGameGenres({
            sourceAlias: crossMediaAliases.bangumi,
            records: plan.records.bangumi,
            bindings: importer.session.bindings,
            port: extras!.bangumiGenrePort!,
            adapter: gameGenreAdapter,
            lookupDiagnostics: gameGenreAdapter.diagnostics(),
          })
        : undefined;
    progress?.enter('cover-readback');
    type MediaResolveInput = Parameters<NonNullable<ImporterOptions['mediaResolver']>['resolve']>[0];
    const resumeSelectedMedia = async (
      source: BangumiCoverSource,
      containerId: string,
    ): Promise<CrossMediaMediaOutcome | undefined> => {
      const row = [...plan.records.bangumi, ...plan.entities.bangumi].find(
        (candidate) => candidate.key === source.externalId,
      );
      if (!row) return;
      const converted = bindSourceRegistration(selectedFamilyAdmission('bangumi'), {
        source: source.sourceAlias,
        converterRevision: crossMediaBangumiRevision,
      }).convert(
        { external_id: row.key, record_revision: row.revision ?? 'unversioned', record: row.payload },
        { source: source.sourceAlias, subjectId: containerId },
      ) as { mediaImportIntents?: MediaResolveInput['mediaImportIntents'] };
      const intent = converted.mediaImportIntents?.[0];
      if (!intent) return;
      try {
        const receipt = await resumeSelectedCover(
          { bindings: importer.session.bindings, resolver: importerOptions.mediaResolver },
          {
            owner: { source: source.sourceAlias, external_id: source.externalId },
            containerId,
            intent,
            signal: AbortSignal.timeout(30_000),
          },
        );
        if (receipt) return { ...source, containerId, ...receipt };
      } catch (error) {
        // The resolver wrapper records refusals and unknown deliveries before they surface; other errors throw.
        if (!(error instanceof ImportTransportError)) throw error;
      }
    };
    const mediaOutcomes: CrossMediaMediaOutcome[] = [];
    for (const source of [...(plan.coverSources ?? []), ...(plan.creatorImageSources ?? [])]) {
      const owner = { source: source.sourceAlias, external_id: source.externalId };
      const recordKey = `${source.sourceAlias}\0${source.externalId}`;
      const claim = importer.session.bindings.claim(owner);
      const containerId = claim?.state === 'bound' ? claim.subject : null;
      if (source.sourceStatus !== 'available') {
        mediaOutcomes.push({ ...source, status: source.sourceStatus, containerId });
        continue;
      }
      const recovered =
        containerId && !mediaAttempts.has(recordKey) ? await resumeSelectedMedia(source, containerId) : undefined;
      if (containerId) {
        try {
          const fence = await port.fence({
            source: source.sourceAlias,
            externalId: source.externalId,
            fieldGroup: 'cover',
          });
          if (fence.fenced) {
            mediaOutcomes.push({ ...source, status: 'fenced', containerId });
            continue;
          }
          ensure(fence.securityRevision === null, 'Unexpected Bangumi cover fence revision');
        } catch {
          mediaOutcomes.push({ ...source, status: 'unavailable', containerId, code: 'cover-fence-unavailable' });
          continue;
        }
      }
      let outcome = recovered ?? mediaAttempts.get(recordKey);
      if (
        outcome?.status === 'available' &&
        (!outcome.mediaKey ||
          !outcome.mediaId ||
          importer.session.bindings.mediaIds(owner, outcome.mediaKey).cover !== outcome.mediaId)
      )
        outcome = undefined;
      mediaOutcomes.push(
        outcome ?? { ...source, status: 'unavailable', containerId, code: 'media-intent-not-delivered' },
      );
    }
    return {
      status:
        plan.gaps.length ||
        delivered.gaps.length ||
        unresolved.length ||
        sourceIdentityGaps.length ||
        credits.gaps.length ||
        credits.fenced.length ||
        (vndbCredits?.diagnostics.length ?? 0) ||
        (vndbCredits?.vocabularyUnavailable.length ?? 0) ||
        (characterProfile?.omissions.length ?? 0) ||
        (fidelity?.gaps.length ?? 0) ||
        episodeDiagnostics.length ||
        (bangumiGenrePublication?.diagnostics.length ?? 0) ||
        (bangumiGameGenrePublication?.diagnostics.length ?? 0) ||
        mediaOutcomes.some((outcome) => outcome.status !== 'available')
          ? ('imported-with-gaps' as const)
          : ('imported' as const),
      franchises: plan.franchises,
      members: plan.members,
      runs,
      readings,
      personIdentities,
      canonicalPersons: {
        ...Object.fromEntries(personIdentities.map((entry) => [entry.identity.externalId, entry.currentSubjectId])),
        ...credits.canonicalPersons,
      },
      personReviewSources,
      personReview: baseResult.personReview!,
      mediaOutcomes,
      workLinks,
      gaps: [
        ...plan.gaps,
        ...sourceIdentityGaps,
        ...delivered.gaps.map((gap) => ({
          source: (gap.table === 'producers_relations' ? 'vndb' : 'bangumi') as Provider,
          fields: fieldsOf(gap.table ?? 'subject-relations', gap.record),
          record: gap.record,
          reason: gap.reason,
          ...(gap.code === undefined ? {} : { code: gap.code }),
          ...(gap.endpoint === undefined ? {} : { endpoint: gap.endpoint }),
          ...(gap.property === undefined ? {} : { property: gap.property }),
          ...(gap.requiredProfile === undefined ? {} : { requiredProfile: gap.requiredProfile }),
        })),
      ],
      creditGaps: credits.gaps,
      vndbCreditDiagnostics: vndbCredits?.diagnostics ?? [],
      vndbCreditVocabularyRequirements: vndbCredits?.requirements ?? [],
      vndbCreditVocabularyUnavailable: vndbCredits?.vocabularyUnavailable ?? [],
      ...(vndbCredits ? { vndbCreditCandidateDigests: [...vndbCredits.candidateDigests].sort() } : {}),
      ...(vocabulary ? { creditRoles: vocabulary.roles, creditVocabularyRequirements: vocabulary.requirements } : {}),
      vndbCharacterProfileRequirements: characterProfile?.requirements ?? [],
      vndbCharacterProfileOmissions: characterProfile?.omissions ?? [],
      characterDiagnostics: fidelity?.gaps ?? [],
      episodeDiagnostics,
      unresolved,
      vndbWorkRelations,
      releaseSupersessions: graph.evidence(releaseSupersessionDrafts),
      workRelations: graph.evidence(graphEdges.filter((edge) => edge.table === 'subject-relations')),
      ...(bangumiGenrePublication ? { bangumiGenrePublication } : {}),
      ...(bangumiGameGenrePublication ? { bangumiGameGenrePublication } : {}),
    };
  } finally {
    await importer.close();
  }
}

async function readPriorShowcasePublication(
  path: string,
): Promise<Pick<ShowcasePublicationResult, 'manifest' | 'published'> | undefined> {
  const limit = 32 * 1024 * 1024;
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
  ensure(bytes.byteLength <= limit, 'Prior cross-media result exceeds the bounded showcase read limit');
  const value = JSON.parse(bytes.toString('utf8')) as { showcase?: unknown };
  const showcase = value?.showcase;
  if (!showcase || typeof showcase !== 'object' || Array.isArray(showcase)) return undefined;
  const manifest = Reflect.get(showcase, 'manifest') as ShowcaseManifest | undefined;
  const published = Reflect.get(showcase, 'published') as ShowcasePublicationResult['published'] | undefined;
  if (
    !manifest ||
    manifest.version !== 1 ||
    typeof manifest.digest !== 'string' ||
    !Array.isArray(manifest.vocabulary) ||
    manifest.vocabulary.length > showcaseLimits.vocabulary ||
    !Array.isArray(manifest.records) ||
    manifest.records.length > showcaseLimits.records ||
    !Array.isArray(published) ||
    published.length > showcaseLimits.records + showcaseLimits.vocabulary
  )
    return undefined;
  return { manifest, published };
}

export type CrossMediaSeedCliOptions = {
  /** Include the independently selected, pinned literary families beside a finite showcase selection. */
  includeBooks?: boolean;
  includeReviewedPersonCredits?: boolean;
  episodeCatalogueSubjects?: Readonly<Record<string, string>>;
  reviewedCatalogueSubjects?: Readonly<Record<string, string>>;
  selection?: CrossMediaSelection;
  /** Calendar date from the selected VNDB dump's verified snapshot provenance. */
  sourceSnapshotAsOf?: string;
  publishReviewedPersonMerge?: boolean;
  composePersona?: (context: DevelopmentShowcaseContext) => Promise<DevelopmentShowcaseResult>;
  /** Walk seeds drop each scanned dump table from the 6 GiB file cache. */
  onDumpTableReleased?: (file: string) => void;
};

export type CrossMediaSeedReport = CrossMediaSeedResult & {
  persona?: DevelopmentShowcaseResult;
  showcase?: ShowcasePublicationResult;
  gameGenres?: readonly ShowcaseGameGenre[];
  /** Native paired merge of the selected Person pair, observed after its identifiers were adopted. */
  personMerge?: ReviewedPersonPublication;
};

export async function runCrossMediaSeedCli(
  argv: readonly string[],
  options: CrossMediaSeedCliOptions = {},
): Promise<CrossMediaSeedReport | undefined> {
  return observeSeedPreparation('seed-options', (enter) => runSeedCli(argv, options, enter));
}

async function runSeedCli(
  argv: readonly string[],
  options: CrossMediaSeedCliOptions,
  enter: EnterSeedPreparation,
): Promise<CrossMediaSeedReport | undefined> {
  const {
    composeVndbCharacterVocabularyBindings,
    parseVndbCharacterVocabularyProfile,
    planShowcaseCharacterVocabulary,
    prepareShowcaseCharacterVocabulary,
    profileFromCharacterVocabularyBindings,
    journalCharacterVocabularyProfile,
    readShowcaseCharacterVocabulary,
  } = await import('../showcase/showcase-character-vocabulary.ts');
  const optionalFlags = [
    '--bangumi-character-bindings',
    '--bangumi-game-genre-bindings',
    '--bangumi-game-environment-bindings',
    '--vndb-public-tag-bindings',
    '--showcase-state',
    '--vndb-credit-bindings',
    '--vndb-character-vocabulary',
    '--vndb-character-profile-bindings',
    '--vndb-release-state-bindings',
  ];
  const requiredFlags = [
    '--bangumi',
    '--vndb',
    '--state',
    '--result',
    '--api',
    '--auth',
    '--account-key',
    '--account',
    '--client',
  ];
  const flags = [...requiredFlags, ...optionalFlags];
  if (argv.length === 1 && argv[0] === '--help') {
    process.stdout.write(
      'Usage: bun scripts/datasets/cross-media-seed.ts ' +
        requiredFlags.map((flag) => flag + ' <value>').join(' ') +
        ' [--bangumi-character-bindings <json>] [--bangumi-game-genre-bindings <json>] [--bangumi-game-environment-bindings <json>] [--vndb-public-tag-bindings <json>] [--showcase-state <sqlite>] [--vndb-credit-bindings <json>] [--vndb-character-vocabulary <json>] [--vndb-character-profile-bindings <json>] [--vndb-release-state-bindings <json>]\n',
    );
    return undefined;
  }
  ensure(
    argv.length % 2 === 0 && argv.length >= requiredFlags.length * 2 && argv.length <= flags.length * 2,
    'Expected explicit cross-media seed configuration',
  );
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]!,
      value = argv[i + 1]!;
    ensure(
      flags.includes(flag) && !values.has(flag) && value && value.length <= 4096 && !value.includes('\0'),
      'Invalid seed option',
    );
    values.set(flag, value);
  }
  for (const flag of requiredFlags) ensure(values.has(flag), 'Missing seed option: ' + flag);
  const api = normalizeCrossMediaSeedOrigin(values.get('--api')!),
    auth = normalizeCrossMediaSeedOrigin(values.get('--auth')!);
  const input = new CrossMediaDumpFiles(values.get('--bangumi')!, values.get('--vndb')!, options.onDumpTableReleased);
  enter('record-planning');
  const { planShowcaseBooks, prepareShowcaseBookGeneration, importShowcaseBooks, showcaseBooksToCrossMediaPlan } =
    await import('../showcase/showcase-books.ts');
  const plannedBooks =
    options.selection && !options.includeBooks ? undefined : await planShowcaseBooks({ tables: input });
  let plan = await planCrossMediaSeed(input, {
    deferVndbCharacterAppearances: true,
    ...(options.includeReviewedPersonCredits ? { includeReviewedPersonCredits: true } : {}),
    ...(options.selection
      ? {
          selection: showcaseFranchiseSelection(options.selection, {
            reviewGameIdentity: options.publishReviewedPersonMerge !== false && values.has('--showcase-state'),
          }),
        }
      : {}),
    ...(plannedBooks?.selected.series.length && plannedBooks.selected.volumes.length
      ? { bookAnime: plannedBooks.selected.anime }
      : {}),
  });
  enter('character-vocabulary-planning');
  const characterVocabulary = await planShowcaseCharacterVocabulary(input, plan);
  const showcasePath = values.has('--showcase-state') ? resolve(values.get('--showcase-state')!) : undefined;
  const {
    composeShowcaseVndbReleaseContext,
    parseVndbReleaseStateBindings,
    prepareShowcaseVndbReleaseClassifications,
    sameShowcaseVndbReleaseClassifications,
    seedShowcaseVndbReleases,
  } = await import('../showcase/vndb/showcase-vndb-releases.ts');
  const { releasedReviewedVocabulary } = await import('../../ops/review/reviewed-vocabulary-port.ts');
  const reviewedVocabulary = releasedReviewedVocabulary();
  const showcaseScopes =
    options.publishReviewedPersonMerge === false ? CATALOGUE_IMPORTER_SCOPES : SHOWCASE_IMPORTER_SCOPES;
  enter('account-key');
  const tokenProvider = await createAccountTokenProvider({
    accountKeyPath: values.get('--account-key')!,
    account: values.get('--account')!,
    client: values.get('--client')!,
    authOrigin: auth,
    scopes: showcasePath ? [...showcaseScopes] : [...VNDB_IMPORTER_SCOPES, 'subject:read'],
  });
  const resultPath = resolve(values.get('--result')!);
  const statePath = resolve(values.get('--state')!);
  enter('prior-result');
  const priorShowcase = showcasePath ? await readPriorShowcasePublication(resultPath) : undefined;
  enter('binding-configuration');
  const characterBindingsPath = values.has('--bangumi-character-bindings')
    ? resolve(values.get('--bangumi-character-bindings')!)
    : undefined;
  const gameEnvironmentBindingsPath = values.has('--bangumi-game-environment-bindings')
    ? resolve(values.get('--bangumi-game-environment-bindings')!)
    : undefined;
  const gameGenreBindingsPath = values.has('--bangumi-game-genre-bindings')
    ? resolve(values.get('--bangumi-game-genre-bindings')!)
    : undefined;
  const tagBindingsPath = values.has('--vndb-public-tag-bindings')
    ? resolve(values.get('--vndb-public-tag-bindings')!)
    : undefined;
  const vocabularyPath = values.has('--vndb-character-vocabulary')
    ? resolve(values.get('--vndb-character-vocabulary')!)
    : undefined;
  const explicitCreditBindingsPath = values.has('--vndb-credit-bindings')
    ? resolve(values.get('--vndb-credit-bindings')!)
    : undefined;
  const defaultCreditBindingsPath = resolve('.temp/cross-media-seed/vndb-credit-bindings.json');
  const creditBindingsPath =
    explicitCreditBindingsPath ??
    (!showcasePath && existsSync(defaultCreditBindingsPath) ? defaultCreditBindingsPath : undefined);
  const explicitProfileBindingsPath = values.has('--vndb-character-profile-bindings')
    ? resolve(values.get('--vndb-character-profile-bindings')!)
    : undefined;
  const defaultProfileBindingsPath = resolve('.temp/cross-media-seed/vndb-character-profile-bindings.json');
  const profileBindingsPath =
    explicitProfileBindingsPath ??
    (!showcasePath && existsSync(defaultProfileBindingsPath) ? defaultProfileBindingsPath : undefined);
  const explicitReleaseStateBindingsPath = values.has('--vndb-release-state-bindings')
    ? resolve(values.get('--vndb-release-state-bindings')!)
    : undefined;
  const defaultReleaseStateBindingsPath = resolve('.temp/cross-media-seed/vndb-release-state-bindings.json');
  const releaseStateBindingsPath =
    explicitReleaseStateBindingsPath ??
    (existsSync(defaultReleaseStateBindingsPath) ? defaultReleaseStateBindingsPath : undefined);
  const seedFiles = [
    characterBindingsPath,
    gameGenreBindingsPath,
    gameEnvironmentBindingsPath,
    tagBindingsPath,
    creditBindingsPath,
    vocabularyPath,
    profileBindingsPath,
    releaseStateBindingsPath,
  ].filter((path): path is string => path !== undefined);
  const showcaseConflictPaths = [statePath, resultPath, ...seedFiles].flatMap((path) => [
    path,
    path + '-wal',
    path + '-shm',
  ]);
  for (const extra of seedFiles) {
    ensure(
      extra !== resultPath && extra !== statePath && ![statePath + '-wal', statePath + '-shm'].includes(extra),
      'Seed binding files must not overlap importer state or result',
    );
  }
  let characterBindings: SourceVocabularyBindings | undefined;
  if (characterBindingsPath) {
    const bytes = await readFile(characterBindingsPath);
    ensure(bytes.byteLength <= 256 * 1024, 'Bangumi character bindings exceed the configuration limit');
    characterBindings = JSON.parse(bytes.toString('utf8')) as SourceVocabularyBindings;
  }
  let gameEnvironmentBindings: readonly BangumiGameEnvironmentBinding[] | undefined;
  if (gameEnvironmentBindingsPath)
    gameEnvironmentBindings = await readBangumiGameEnvironmentBindingsFile(gameEnvironmentBindingsPath);
  let gameGenreBindings = options.reviewedCatalogueSubjects
    ? reviewedBangumiGameGenreBindings(reviewedVocabulary, options.reviewedCatalogueSubjects)
    : undefined;
  if (gameGenreBindingsPath) {
    const bytes = await readFile(gameGenreBindingsPath);
    ensure(bytes.byteLength <= 256 * 1024, 'Bangumi Game genre bindings exceed the configuration limit');
    gameGenreBindings = parseBangumiGameGenreBindings(JSON.parse(bytes.toString('utf8')) as unknown);
  }
  let vndbCreditReferences: VndbCreditVocabularyReferences | undefined;
  if (creditBindingsPath) {
    const bytes = await readFile(creditBindingsPath);
    ensure(bytes.byteLength <= 256 * 1024, 'VNDB credit bindings exceed the configuration limit');
    vndbCreditReferences = JSON.parse(bytes.toString('utf8')) as VndbCreditVocabularyReferences;
  }
  let vndbVocabularyProfile: ReturnType<typeof parseVndbCharacterVocabularyProfile> | undefined;
  if (vocabularyPath) {
    const bytes = await readFile(vocabularyPath);
    ensure(bytes.byteLength <= 256 * 1024, 'VNDB character vocabulary profile exceeds the configuration limit');
    vndbVocabularyProfile = parseVndbCharacterVocabularyProfile(JSON.parse(bytes.toString('utf8')) as unknown);
  }
  let vndbCharacterProfileReferences: VndbCharacterProfileReferences | undefined;
  if (profileBindingsPath) {
    const bytes = await readFile(profileBindingsPath);
    ensure(bytes.byteLength <= 256 * 1024, 'VNDB character profile bindings exceed the configuration limit');
    vndbCharacterProfileReferences = parseVndbCharacterProfileReferences(JSON.parse(bytes.toString('utf8')));
  }
  let vndbReleaseStateBindings: ReturnType<typeof parseVndbReleaseStateBindings> | undefined;
  if (releaseStateBindingsPath) {
    const bytes = await readFile(releaseStateBindingsPath);
    ensure(bytes.byteLength <= 256 * 1024, 'VNDB release-state bindings exceed the configuration limit');
    vndbReleaseStateBindings = parseVndbReleaseStateBindings(JSON.parse(bytes.toString('utf8')));
  }
  ensure(
    resultPath !== statePath && ![statePath + '-wal', statePath + '-shm'].includes(resultPath),
    'Result must not overwrite importer state',
  );
  ensure(!showcasePath || !showcaseConflictPaths.includes(showcasePath), 'Showcase state must not overlap seed files');
  enter('state-directory');
  await mkdir(dirname(statePath), { recursive: true });
  const importPort = createImportTransport({
    origin: api,
    tokenProvider,
    onDeniedResponse: createSeedDenialDiagnostics(join(dirname(statePath), 'diagnostics')),
  });
  enter('binding-current-read');
  let characterProfileBindings = await readVndbCharacterProfileBindings(importPort, vndbCharacterProfileReferences);
  let bangumiCareerBindings = characterBindings ?? { releaseDigest: bundledDigest, schemes: [], concepts: [] };
  if (characterBindingsPath)
    bangumiCareerBindings = await currentBangumiCharacterVocabularyBindings(bangumiCareerBindings, importPort);
  enter('showcase-journal');
  const journal = showcasePath ? new ShowcaseJournal(showcasePath) : undefined;
  const port = journal ? captureShowcaseCommands(importPort, journal) : importPort;
  const publicClient = showcasePath ? createPublicBulkClient({ origin: api }) : undefined;
  let autoVndbCreditReferences: VndbCreditVocabularyReferences | undefined;
  let vndbCharacterProfileVocabularyRequirements: Awaited<
    ReturnType<typeof prepareShowcaseVndbCharacterProfileVocabulary>
  >['requirements'] = [];
  let characterVocabularyRequirements: Awaited<ReturnType<typeof prepareShowcaseCharacterVocabulary>>['requirements'] =
    [];
  let vndbCreditVocabularyRequirements: Awaited<
    ReturnType<typeof prepareShowcaseVndbCreditVocabulary>
  >['requirements'] = [];
  let vndbCreditVocabularyIssues: Awaited<ReturnType<typeof prepareShowcaseVndbCreditVocabulary>>['issues'] = [];
  let releaseClassificationPreparation: Awaited<ReturnType<typeof prepareShowcaseVndbReleaseClassifications>> = {
    requirements: [],
    bindings: { releaseDigest: bundledDigest, schemes: [], concepts: [] },
    groups: [],
  };
  let selectedReleaseContext: ReturnType<typeof composeShowcaseVndbReleaseContext> | undefined;
  let creditResolution: BangumiCreditVocabularyResolution | undefined;
  const creditPreparation = createBangumiCreditPreparation(priorShowcase);
  const finalization = new SeedFinalization('seed');
  let recordImportProgress: SeedFinalization<'record-import'> | undefined;
  let releasePublicationProgress: SeedFinalization<'release-publication'> | undefined;
  try {
    finalization.enter('vocabulary-preparation');
    if (journal && publicClient)
      releaseClassificationPreparation = await prepareShowcaseVndbReleaseClassifications({
        plan,
        port,
        journal,
        stage: 'schemes',
      });
    const reviewedSubjects = options.reviewedCatalogueSubjects;
    const reviewedSelection = Boolean(options.selection && reviewedSubjects);
    const {
      importShowcaseTags,
      knownShowcaseTagBindings,
      parseShowcaseTagKnownBindings,
      prepareShowcaseTags,
      prepareShowcaseTagParentPublications,
      prepareShowcaseVndbPublicTagVocabulary,
      readShowcaseVndbPublicTagVocabulary,
    } = await import('../showcase/showcase-tags.ts');
    const { importVndbCharacterTraits } = await import('../showcase/vndb/vndb-character-traits.ts');
    const selectedVids = plan.members
      .filter((member) => member.source === 'vndb' && member.kind === 'work')
      .map((member) => member.key);
    const careerAdmission: NonNullable<ImporterOptions['vocabularyAdmission']> = {
      request(input) {
        return bangumiPersonCareerAdmission(
          crossMediaAliases.bangumi,
          bangumiCareerBindings,
          plan.personCareerSources,
        ).request(input);
      },
    };
    let preparedPublicTags: Awaited<ReturnType<typeof prepareShowcaseTags>> | undefined;
    let tagVocabularyRequirements: Awaited<ReturnType<typeof prepareShowcaseVndbPublicTagVocabulary>>['requirements'] =
      [];
    let vocabularyAdmissions: NonNullable<ImporterOptions['vocabularyAdmission']>[] = [careerAdmission];
    let vndbBindings: SourceVocabularyBindings | undefined;
    const refreshReviewedCharacterVocabulary = async () => {
      const { vndbCharacterVocabularyAdmission, appearanceRoleTaxonomy } =
        await import('../showcase/vndb/vndb-character-traits.ts');
      const { prepareShowcaseVndbTraits } = await import('../showcase/vndb/showcase-vndb-traits.ts');
      const roleBindings = await composeVndbCharacterVocabularyBindings(port, vndbVocabularyProfile, {
        ...characterVocabulary.requirements,
        terms: characterVocabulary.requirements.terms.filter((term) => term.taxonomy === appearanceRoleTaxonomy),
        parents: [],
      });
      const reviewedTraits = await prepareShowcaseVndbTraits(plan, characterVocabulary.plan, port, reviewedSubjects!);
      vndbBindings = {
        releaseDigest: bundledDigest,
        schemes: [...reviewedTraits.bindings.schemes, ...roleBindings.schemes],
        concepts: [...reviewedTraits.bindings.concepts, ...roleBindings.concepts],
      };
      vocabularyAdmissions = [
        preparedPublicTags!.vocabularyAdmission,
        reviewedTraits.vocabularyAdmission,
        vndbCharacterVocabularyAdmission(roleBindings, { ...characterVocabulary.plan, traits: [] }),
        careerAdmission,
      ];
    };
    if (options.selection && reviewedSubjects) {
      const plannedKeys = new Set([...plan.records.vndb, ...plan.entities.vndb].map((row) => row.key));
      for (const row of [...characterVocabulary.plan.records.vndb, ...characterVocabulary.plan.entities.vndb]) {
        if (plannedKeys.has(row.key)) continue;
        plannedKeys.add(row.key);
        plan.entities.vndb.push(row);
      }
      const memberKeys = new Set(plan.members.map((row) => `${row.source}\0${row.key}`));
      for (const entry of characterVocabulary.plan.members) {
        const key = `${entry.source}\0${entry.key}`;
        if (memberKeys.has(key)) {
          const current = plan.members.find((row) => row.source === entry.source && row.key === entry.key);
          if (current && current.membership !== 'family' && entry.membership === 'family')
            Object.assign(current, entry);
          continue;
        }
        memberKeys.add(key);
        plan.members.push(entry);
      }
      ensure(
        plan.records.bangumi.length +
          plan.entities.bangumi.length +
          plan.records.vndb.length +
          plan.entities.vndb.length <=
          showcaseLimits.records,
        'Selected showcase record limit exceeded after character selection',
      );

      let knownTagBindings = parseShowcaseTagKnownBindings({ schemes: [], concepts: [] });
      if (tagBindingsPath) {
        const bytes = await readFile(tagBindingsPath);
        ensure(bytes.byteLength <= 256 * 1024, 'VNDB public tag bindings exceed the configuration limit');
        knownTagBindings = parseShowcaseTagKnownBindings(JSON.parse(bytes.toString('utf8')));
      } else {
        knownTagBindings = parseShowcaseTagKnownBindings({
          schemes: [{ category: 'cont', id: reviewedSubjects['vndb-public-tags-cont-scheme'] }],
          concepts: ['g105', 'g249'].map((code) => ({
            category: 'cont',
            code,
            id: reviewedSubjects[`vndb-public-tags-cont-${code}`],
          })),
        });
      }
      preparedPublicTags = await prepareShowcaseTags({
        tables: input,
        selectedVids,
        port,
        known: knownTagBindings,
        ...(journal ? { journal } : {}),
      });

      if (journal && !vocabularyPath)
        vndbVocabularyProfile = journalCharacterVocabularyProfile(characterVocabulary.requirements, journal);
      await refreshReviewedCharacterVocabulary();
    }
    const episodeCatalogueSubjects = options.reviewedCatalogueSubjects ?? options.episodeCatalogueSubjects;

    plan = await prepareShowcaseBookGeneration(plan, plannedBooks, async (base) => {
      if (!journal) return base;
      const careers = await acquireBangumiPersonCareerSources(base, { journal });
      return acquireBangumiCoverSources(careers, { journal });
    });
    // Restore the dependencies of the previous bound pass before ordinary record reconciliation.
    // The journal supplies lookup IDs; the vocabulary readers still check their current native state.
    const initialCreditReferences =
      journal && !explicitCreditBindingsPath ? journalVndbCreditReferences(plan, journal) : vndbCreditReferences;
    if (journal) {
      if (!explicitProfileBindingsPath)
        characterProfileBindings = await readShowcaseVndbCharacterProfileVocabulary({ plan, port, journal });
      if (!characterBindingsPath)
        bangumiCareerBindings = await readShowcaseBangumiSelectedCharacterVocabulary({ plan, port, journal });
    }
    const seedExtras = (references: VndbCreditVocabularyReferences | undefined): CrossMediaSeedExtras => ({
      ...(options.publishReviewedPersonMerge !== false && journal && publicClient
        ? { showcaseGameReview: { journal, publicClient, review: importPort } }
        : {}),
      ...(options.sourceSnapshotAsOf === undefined ? {} : { sourceSnapshotAsOf: options.sourceSnapshotAsOf }),
      ...(references ? { vndbCreditReferences: references } : {}),
      vndbCharacterProfileBindings: characterProfileBindings,
      ...(episodeCatalogueSubjects ? { episodeCatalogueSubjects } : {}),
      ...(vocabularyAdmissions.length ? { vocabularyAdmissions } : {}),
      ...(preparedPublicTags
        ? {
            tagRefreshWithheld: preparedPublicTags.tagRefreshWithheld,
            tagWeightRefreshWithheld: preparedPublicTags.tagWeightRefreshWithheld,
          }
        : {}),
      ...(gameGenreBindings ? { bangumiGameGenreBindings: gameGenreBindings } : {}),
      ...(gameEnvironmentBindings ? { bangumiGameEnvironment: { bindings: gameEnvironmentBindings } } : {}),
      bangumiGenrePort: importPort,
      ...(journal ? { showcaseJournal: journal } : {}),
      ...(journal && publicClient
        ? {
            readPublicSubject: (subjectId: string) => publicClient.readSubject(subjectId, undefined, 'after-create'),
            prepareBangumiCreatorCreditBindings: async ({ result: baseResult, drafts, read }) => {
              creditResolution = await creditPreparation.prepare({
                plan,
                result: baseResult,
                drafts,
                port,
                journal,
                review: importPort,
                publicClient,
                subjectTypes: [1, 2, 4],
                read,
              });
              return creditResolution;
            },
          }
        : {}),
    });
    finalization.enter('record-import');
    recordImportProgress = new SeedFinalization('record-import');
    recordImportProgress.enter('plan-copy');
    let publicationPlan = structuredClone(plan);
    let result = await seedShowcaseVndbReleases({
      seed: seedCrossMedia,
      tables: input,
      plan: publicationPlan,
      path: statePath,
      port,
      vocabulary: reviewedVocabulary,
      bindings: releaseClassificationPreparation.bindings,
      destination: { origin: api },
      ...(vndbReleaseStateBindings?.groups.length || releaseClassificationPreparation.groups.length
        ? { groups: [...(vndbReleaseStateBindings?.groups ?? []), ...releaseClassificationPreparation.groups] }
        : {}),
      extras: { ...seedExtras(initialCreditReferences), recordImportProgress },
      ...(characterBindings === undefined ? {} : { characterBindings }),
    });
    recordImportProgress.complete();
    recordImportProgress = undefined;
    finalization.enter('release-publication');
    let releaseClassificationRequirements = releaseClassificationPreparation.requirements;
    if (journal && publicClient) {
      releasePublicationProgress = new SeedFinalization('release-publication');
      releasePublicationProgress.enter('scheme-publication', {
        requirements: releaseClassificationRequirements.length,
      });
      if (releaseClassificationRequirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: releaseClassificationRequirements,
        });
      releasePublicationProgress.enter('concept-preparation');
      releaseClassificationPreparation = await prepareShowcaseVndbReleaseClassifications({
        plan: publicationPlan,
        port,
        journal,
        stage: 'concepts',
      });
      releaseClassificationRequirements = releaseClassificationPreparation.requirements;
      releasePublicationProgress.enter('requirements-publication', {
        requirements: releaseClassificationRequirements.length,
      });
      if (releaseClassificationRequirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: releaseClassificationRequirements,
        });
      releasePublicationProgress.enter('binding-refresh');
      const currentReleaseClassifications = await prepareShowcaseVndbReleaseClassifications({
        plan: publicationPlan,
        port,
        journal,
        stage: 'concepts',
      });
      const sameBindings = sameShowcaseVndbReleaseClassifications(
        result.bindings,
        currentReleaseClassifications.bindings,
      );
      releasePublicationProgress.enter('binding-comparison', { bindingsChanged: !sameBindings });
      releaseClassificationPreparation = currentReleaseClassifications;
      releaseClassificationRequirements = currentReleaseClassifications.requirements;
      if (!sameBindings) {
        releasePublicationProgress.enter('seed-rerun');
        const releaseContext = composeShowcaseVndbReleaseContext({
          bindings: currentReleaseClassifications.bindings,
          preservedBindings: result.bindings,
          groups: currentReleaseClassifications.groups,
          ...(vndbReleaseStateBindings ? { configuredGroups: vndbReleaseStateBindings.groups } : {}),
        });
        recordImportProgress = new SeedFinalization('record-import');
        recordImportProgress.enter('plan-copy');
        publicationPlan = structuredClone(plan);
        result = await seedShowcaseVndbReleases({
          seed: seedCrossMedia,
          tables: input,
          plan: publicationPlan,
          path: statePath,
          port,
          vocabulary: reviewedVocabulary,
          bindings: releaseContext.bindings,
          destination: { origin: api },
          ...(releaseContext.groups.length ? { groups: releaseContext.groups } : {}),
          extras: { ...seedExtras(initialCreditReferences), recordImportProgress },
          ...(characterBindings === undefined ? {} : { characterBindings }),
        });
        recordImportProgress.complete();
        recordImportProgress = undefined;
      }
      selectedReleaseContext = composeShowcaseVndbReleaseContext({
        bindings: result.bindings,
        groups: releaseClassificationPreparation.groups,
        ...(vndbReleaseStateBindings ? { configuredGroups: vndbReleaseStateBindings.groups } : {}),
      });
      releasePublicationProgress.complete();
      releasePublicationProgress = undefined;
    }
    finalization.enter('tag-publication');
    let publicTags: Awaited<ReturnType<typeof importShowcaseTags>> | Awaited<ReturnType<typeof prepareShowcaseTags>>;
    if (preparedPublicTags) {
      publicTags = preparedPublicTags;
    } else {
      let knownTagBindings = parseShowcaseTagKnownBindings({ schemes: [], concepts: [] });
      if (tagBindingsPath) {
        const bytes = await readFile(tagBindingsPath);
        ensure(bytes.byteLength <= 256 * 1024, 'VNDB public tag bindings exceed the configuration limit');
        knownTagBindings = parseShowcaseTagKnownBindings(JSON.parse(bytes.toString('utf8')));
      } else if (journal && publicClient) {
        const schemes = await prepareShowcaseVndbPublicTagVocabulary({
          tables: input,
          selectedVids,
          plan: publicationPlan,
          port,
          journal,
          stage: 'schemes',
        });
        if (schemes.requirements.length)
          await publishShowcaseVocabulary({
            plan: publicationPlan,
            result,
            aliases: crossMediaAliases,
            journal,
            review: importPort,
            publicClient,
            vocabularyRequirements: schemes.requirements,
          });
        const concepts = await prepareShowcaseVndbPublicTagVocabulary({
          tables: input,
          selectedVids,
          plan: publicationPlan,
          port,
          journal,
          stage: 'concepts',
        });
        if (concepts.requirements.length)
          await publishShowcaseVocabulary({
            plan: publicationPlan,
            result,
            aliases: crossMediaAliases,
            journal,
            review: importPort,
            publicClient,
            vocabularyRequirements: concepts.requirements,
          });
        tagVocabularyRequirements = concepts.requirements;
        knownTagBindings = knownShowcaseTagBindings(
          await readShowcaseVndbPublicTagVocabulary({
            tables: input,
            selectedVids,
            plan: publicationPlan,
            port,
            journal,
          }),
        );
      }
      publicTags = await importShowcaseTags({
        seed: seedCrossMedia,
        tables: input,
        selectedVids,
        path: statePath,
        port,
        known: knownTagBindings,
        ...(journal ? { journal } : {}),
        destination: { origin: api },
      });
    }
    let tagParentAcknowledgements: ShowcaseAcknowledgement[] = [];
    let tagParentPublicationGaps: CrossMediaGap[] = [];
    let tagParentRefreshes = publicTags.tagParentRefreshes;
    if (journal && publicClient) {
      const parentPublication = await prepareShowcaseTagParentPublications({
        evidence: publicTags.tagParentEvidence,
        port,
        journal,
      });
      tagParentAcknowledgements = parentPublication.acknowledgements;
      tagParentPublicationGaps = parentPublication.gaps;
      if (parentPublication.gaps.length) tagParentRefreshes = [];
      if (parentPublication.unavailableTagCodes.length) {
        const unavailable = new Set(parentPublication.unavailableTagCodes);
        publicTags = {
          ...publicTags,
          associationBindings: publicTags.associationBindings.filter((item) => !unavailable.has(item.tagId)),
          tagAssociationWithdrawals: [
            ...publicTags.tagAssociationWithdrawals,
            ...publicTags.associationBindings
              .filter((item) => unavailable.has(item.tagId))
              .map((item) => ({ workId: item.workId, sourceKey: item.sourceKey, tagId: item.tagId })),
          ],
          gaps: [...publicTags.gaps, ...parentPublication.gaps],
          status:
            publicTags.gaps.length || parentPublication.gaps.length
              ? 'imported-with-gaps'
              : 'status' in publicTags
                ? publicTags.status
                : 'imported',
        };
      }
    }
    finalization.enter('credit-vocabulary');
    if (journal && publicClient && !explicitCreditBindingsPath) {
      const schemes = await prepareShowcaseVndbCreditVocabulary({
        plan: publicationPlan,
        port,
        journal,
        stage: 'schemes',
      });
      vndbCreditVocabularyIssues.push(...schemes.issues);
      if (schemes.requirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: schemes.requirements,
        });
      const concepts = await prepareShowcaseVndbCreditVocabulary({
        plan: publicationPlan,
        port,
        journal,
        stage: 'concepts',
      });
      vndbCreditVocabularyRequirements = concepts.requirements;
      vndbCreditVocabularyIssues.push(...concepts.issues);
      let creditVocabularyPublication: ShowcasePublicationResult | undefined;
      if (concepts.requirements.length)
        creditVocabularyPublication = await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: concepts.requirements,
        });
      if (creditVocabularyPublication)
        autoVndbCreditReferences = publishedShowcaseVndbCreditReferences(
          creditVocabularyPublication,
          journal,
          concepts.requirements,
          priorShowcase,
        );
    }
    finalization.enter('character-profile-vocabulary');
    if (journal && publicClient && !explicitProfileBindingsPath) {
      const schemes = await prepareShowcaseVndbCharacterProfileVocabulary({
        plan: publicationPlan,
        port,
        journal,
        stage: 'schemes',
      });
      if (schemes.requirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: schemes.requirements,
        });
      const concepts = await prepareShowcaseVndbCharacterProfileVocabulary({
        plan: publicationPlan,
        port,
        journal,
        stage: 'concepts',
      });
      vndbCharacterProfileVocabularyRequirements = concepts.requirements;
      if (concepts.requirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: concepts.requirements,
        });
      characterProfileBindings = await readShowcaseVndbCharacterProfileVocabulary({
        plan: publicationPlan,
        port,
        journal,
      });
    }
    finalization.enter('character-role-vocabulary');
    if (reviewedSelection && !vocabularyPath && journal && publicClient) {
      const { appearanceRoleTaxonomy } = await import('../showcase/vndb/vndb-character-traits.ts');
      const schemes = await prepareShowcaseCharacterVocabulary({
        tables: input,
        selectedPlan: publicationPlan,
        port,
        journal,
        stage: 'schemes',
        taxonomies: [appearanceRoleTaxonomy],
      });
      if (schemes.requirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: schemes.requirements,
        });
      const concepts = await prepareShowcaseCharacterVocabulary({
        tables: input,
        selectedPlan: publicationPlan,
        port,
        journal,
        stage: 'concepts',
        taxonomies: [appearanceRoleTaxonomy],
      });
      characterVocabularyRequirements = concepts.requirements;
      if (concepts.requirements.length)
        await publishShowcaseVocabulary({
          plan: publicationPlan,
          result,
          aliases: crossMediaAliases,
          journal,
          review: importPort,
          publicClient,
          vocabularyRequirements: concepts.requirements,
        });
      vndbVocabularyProfile = profileFromCharacterVocabularyBindings(
        await readShowcaseCharacterVocabulary({ tables: input, selectedPlan: publicationPlan, port, journal }),
      );
    }
    const currentVndbCreditReferences = autoVndbCreditReferences ?? vndbCreditReferences;
    let showcase: ShowcasePublicationResult | undefined;
    let bangumiVocabularyRequirements:
      | Awaited<ReturnType<typeof prepareShowcaseBangumiSelectedCharacterVocabulary>>['requirements']
      | undefined;
    finalization.enter('bangumi-character-vocabulary');
    if (journal && publicClient && !characterBindingsPath) {
      const schemes = await prepareShowcaseBangumiSelectedCharacterVocabulary({
        plan: publicationPlan,
        port,
        journal,
        stage: 'schemes',
      });
      await publishShowcaseVocabulary({
        plan: publicationPlan,
        result,
        aliases: crossMediaAliases,
        journal,
        review: importPort,
        publicClient,
        vocabularyRequirements: schemes.requirements,
      });
      const concepts = await prepareShowcaseBangumiSelectedCharacterVocabulary({
        plan: publicationPlan,
        port,
        journal,
        stage: 'concepts',
      });
      await publishShowcaseVocabulary({
        plan: publicationPlan,
        result,
        aliases: crossMediaAliases,
        journal,
        review: importPort,
        publicClient,
        vocabularyRequirements: concepts.requirements,
      });
      bangumiVocabularyRequirements = concepts.requirements;
    }
    if (
      journal &&
      publicClient &&
      (!characterBindingsPath ||
        autoVndbCreditReferences ||
        (!explicitProfileBindingsPath && characterProfileBindings.concepts.length > 0) ||
        (reviewedSelection && !vocabularyPath))
    ) {
      finalization.enter('reseed-reviewed-vocabulary');
      if (reviewedSelection) await refreshReviewedCharacterVocabulary();
      if (characterBindingsPath) {
        finalization.enter('reseed-career-bindings');
        characterBindings ??= { releaseDigest: bundledDigest, schemes: [], concepts: [] };
        bangumiCareerBindings = await currentBangumiCharacterVocabularyBindings(characterBindings, importPort);
      } else {
        finalization.enter('bangumi-character-binding-read');
        characterBindings = await readShowcaseBangumiSelectedCharacterVocabulary({
          plan: publicationPlan,
          port,
          journal,
        });
        bangumiCareerBindings = characterBindings;
      }
      finalization.enter('reseed-record-import');
      recordImportProgress = new SeedFinalization('record-import');
      recordImportProgress.enter('plan-copy');
      publicationPlan = structuredClone(plan);
      const releaseContext = selectedReleaseContext!;
      result = await seedShowcaseVndbReleases({
        seed: seedCrossMedia,
        tables: input,
        plan: publicationPlan,
        path: statePath,
        port,
        vocabulary: reviewedVocabulary,
        bindings: releaseContext.bindings,
        destination: { origin: api },
        ...(releaseContext.groups.length ? { groups: releaseContext.groups } : {}),
        extras: { ...seedExtras(currentVndbCreditReferences), recordImportProgress },
        characterBindings,
      });
      recordImportProgress.complete();
      recordImportProgress = undefined;
    }
    finalization.enter('creator-current-reads');
    if (journal && publicClient && creditResolution) {
      const current = await currentBangumiCreatorCreditBindings({
        resolution: creditResolution,
        acknowledgements: journal.acknowledgedCommands(),
        read: async (id) => {
          try {
            return await publicClient.readSubject(id, undefined, 'after-create');
          } catch {
            return null;
          }
        },
      });
      const currentCodes = new Set(current.roles.map((role) => role.code));
      for (const role of creditResolution.roles) {
        if (currentCodes.has(role.code)) continue;
        for (const draft of plan.credits) {
          if (draft.kind !== 'staff' || String(draft.roleCode) !== role.code) continue;
          result.creditGaps.push({
            provider: 'bangumi',
            path: draft.path,
            code: role.code,
            reason: 'missing_concept',
            property: role.property,
          });
        }
      }
      result.creditRoles = current.roles;
      result.creditVocabularyRequirements = current.requirements;
      if (result.creditGaps.length) result.status = 'imported-with-gaps';
    }
    finalization.enter('character-traits');
    let characterResult: Awaited<ReturnType<typeof importVndbCharacterTraits>> | undefined;
    if (!reviewedSelection) {
      if (!vocabularyPath && journal && publicClient) {
        const schemes = await prepareShowcaseCharacterVocabulary({
          tables: input,
          selectedPlan: publicationPlan,
          port,
          journal,
          stage: 'schemes',
        });
        if (schemes.requirements.length)
          await publishShowcaseVocabulary({
            plan: publicationPlan,
            result,
            aliases: crossMediaAliases,
            journal,
            review: importPort,
            publicClient,
            vocabularyRequirements: schemes.requirements,
          });
        const concepts = await prepareShowcaseCharacterVocabulary({
          tables: input,
          selectedPlan: publicationPlan,
          port,
          journal,
          stage: 'concepts',
        });
        if (concepts.requirements.length)
          await publishShowcaseVocabulary({
            plan: publicationPlan,
            result,
            aliases: crossMediaAliases,
            journal,
            review: importPort,
            publicClient,
            vocabularyRequirements: concepts.requirements,
          });
        characterVocabularyRequirements = concepts.requirements;
        vndbVocabularyProfile = profileFromCharacterVocabularyBindings(
          await readShowcaseCharacterVocabulary({
            tables: input,
            selectedPlan: publicationPlan,
            port,
            journal,
          }),
        );
      }
      vndbBindings = await composeVndbCharacterVocabularyBindings(
        port,
        vndbVocabularyProfile,
        characterVocabulary.requirements,
      );
      characterResult = await importVndbCharacterTraits({
        seed: seedCrossMedia,
        tables: input,
        path: statePath,
        port,
        bindings: vndbBindings,
        selectedWorkIds: characterVocabulary.requirements.selectedWorkIds,
        destination: { origin: api },
      });
    }
    ensure(vndbBindings, 'Selected VNDB character vocabulary bindings are missing');
    const finalCharacterVocabularyBindings = vndbBindings;
    const mergeSeparator = String.fromCharCode(0);
    const readings = new Map<string, (typeof result.readings)[number]>();
    for (const reading of [
      ...result.readings,
      ...('readings' in publicTags ? publicTags.readings : []),
      ...(characterResult?.readings ?? []),
    ])
      readings.set(reading.source + mergeSeparator + reading.externalId, reading);
    const members = new Map<string, (typeof result.members)[number]>();
    for (const member of [...result.members, ...(characterResult?.members ?? [])]) {
      const key = member.source + mergeSeparator + member.key;
      const previous = members.get(key);
      if (!previous || member.membership === 'family') members.set(key, member);
    }
    const gaps = [
      ...result.gaps,
      ...(characterResult?.gaps ?? []),
      ...characterVocabulary.plan.gaps,
      ...publicTags.gaps,
    ];
    const combinedResult = {
      ...result,
      status:
        result.status === 'imported-with-gaps' || characterResult?.status === 'imported-with-gaps' || gaps.length
          ? ('imported-with-gaps' as const)
          : ('imported' as const),
      readings: [...readings.values()],
      members: [...members.values()].sort(
        (left, right) => left.source.localeCompare(right.source) || left.key.localeCompare(right.key),
      ),
      gaps,
      characterDiagnostics: [...result.characterDiagnostics, ...(characterResult?.characterDiagnostics ?? [])],
      runs: {
        ...result.runs,
        ...(characterResult?.runs.vndb ? { vndbCharacterVocabulary: characterResult.runs.vndb } : {}),
      },
      publicTags: {
        admitted: publicTags.admitted,
        associationBindings: publicTags.associationBindings,
        associationRefreshes: publicTags.associationRefreshes,
        currentBindings: publicTags.bindings,
        vocabulary: publicTags.vocabulary,
        truncated: publicTags.truncated,
        adoptedConcepts: publicTags.bindings.concepts.map((item) => item.code),
        tagWeightObservations: publicTags.tagWeightObservations,
        tagWeightRefreshes: publicTags.tagWeightRefreshes,
        gaps: publicTags.gaps,
      },
      vndbCreditVocabularyDelivery: vndbCreditVocabularyIssues,
      characterVocabulary: {
        requirements: characterVocabulary.requirements,
        currentProfile: profileFromCharacterVocabularyBindings(finalCharacterVocabularyBindings),
        admittedConceptCodes: finalCharacterVocabularyBindings.concepts
          .map((concept) => concept.taxonomy + ':' + concept.code)
          .sort(),
        withheldConceptCodes: characterVocabulary.requirements.terms
          .filter(
            (term) =>
              !finalCharacterVocabularyBindings.concepts.some(
                (concept) => concept.taxonomy === term.taxonomy && concept.code === term.code,
              ),
          )
          .map((term) => term.taxonomy + ':' + term.code)
          .sort(),
      },
    };
    finalization.enter('books');
    const books = !plannedBooks
      ? undefined
      : await importShowcaseBooks({
          seed: seedCrossMedia,
          planned: plannedBooks,
          basePlan: publicationPlan,
          extras: seedExtras(currentVndbCreditReferences),
          ...(characterBindings === undefined ? {} : { characterBindings }),
          tables: input,
          path: statePath,
          port,
          destination: { origin: api },
          ...(journal && publicClient
            ? {
                journal,
                review: importPort,
                publicClient,
                ...(creditPreparation.publication ? { prior: creditPreparation.publication } : {}),
                readPublicSubject: (subjectId: string) => publicClient.readSubject(subjectId),
              }
            : {}),
        });
    if (books) {
      const bookCross = showcaseBooksToCrossMediaPlan(books.planned);
      for (const target of [plan, publicationPlan]) {
        const existingRecordKeys = new Set(
          [...target.records.bangumi, ...target.entities.bangumi].map((row) => `${row.source}\0${row.key}`),
        );
        target.records.bangumi.push(
          ...bookCross.records.bangumi.filter((row) => !existingRecordKeys.has(`${row.source}\0${row.key}`)),
        );
        target.entities.bangumi.push(
          ...bookCross.entities.bangumi.filter((row) => !existingRecordKeys.has(`${row.source}\0${row.key}`)),
        );
        const existingMemberKeys = new Set(target.members.map((row) => `${row.source}\0${row.key}`));
        target.members.push(...bookCross.members.filter((row) => !existingMemberKeys.has(`${row.source}\0${row.key}`)));
        const existingCreditKeys = new Set(
          target.credits.map((row) => `${row.kind}\0${row.work}\0${row.person}\0${row.roleCode}`),
        );
        target.credits.push(
          ...bookCross.credits.filter(
            (row) => !existingCreditKeys.has(`${row.kind}\0${row.work}\0${row.person}\0${row.roleCode}`),
          ),
        );
        const existingEdgeKeys = new Set(
          target.edges.map((row) => `${row.source}\0${row.holder}\0${row.target}\0${row.property}`),
        );
        target.edges.push(
          ...bookCross.edges.filter(
            (row) => !existingEdgeKeys.has(`${row.source}\0${row.holder}\0${row.target}\0${row.property}`),
          ),
        );
      }
    }
    if (books) {
      combinedResult.runs = { ...combinedResult.runs, ...books.runs };
      combinedResult.mediaOutcomes = books.mediaOutcomes;
      combinedResult.creditGaps.push(...books.creditGaps);
      combinedResult.characterDiagnostics = [
        ...combinedResult.characterDiagnostics.filter((gap) => gap.provider !== 'bangumi'),
        ...books.characterDiagnostics,
      ];
    }
    combinedResult.workRelations = [...(combinedResult.workRelations ?? []), ...(books?.workRelations ?? [])];
    const separator = String.fromCharCode(0);
    const publicationReadings = [...combinedResult.readings];
    const seenReadings = new Set(publicationReadings.map((row) => row.source + separator + row.externalId));
    for (const reading of books?.readings ?? []) {
      const key = reading.source + separator + reading.externalId;
      if (seenReadings.has(key)) continue;
      seenReadings.add(key);
      publicationReadings.push(reading);
    }
    const vocabularyRequirements = [
      ...(result.creditVocabularyRequirements ?? []),
      ...(books?.creditVocabularyRequirements ?? []),
      ...releaseClassificationRequirements,
      ...(bangumiVocabularyRequirements ?? []),
      ...tagVocabularyRequirements,
      ...characterVocabularyRequirements,
      ...vndbCreditVocabularyRequirements,
      ...vndbCharacterProfileVocabularyRequirements,
    ];
    finalization.enter('showcase-publication');
    if (journal && publicClient)
      showcase = await publishShowcase({
        plan: publicationPlan,
        result: {
          ...combinedResult,
          readings: publicationReadings,
          creditRoles: [...(combinedResult.creditRoles ?? []), ...(books?.creditRoles ?? [])],
          ...(vocabularyRequirements.length ? { creditVocabularyRequirements: vocabularyRequirements } : {}),
        },
        aliases: crossMediaAliases,
        journal,
        review: importPort,
        transport: importPort,
        publicClient,
        ...(vocabularyRequirements.length ? { vocabularyRequirements } : {}),
        tagWeightObservations: publicTags.tagWeightObservations,
        tagWeightRefreshes: publicTags.tagWeightRefreshes,
        tagAssociations: publicTags.associationBindings,
        tagAssociationWithdrawals: publicTags.tagAssociationWithdrawals,
        tagAssociationRefreshes: publicTags.associationRefreshes,
        tagParentEvidence: publicTags.tagParentEvidence,
        tagParentGaps: [...publicTags.parentBindingGaps, ...tagParentPublicationGaps],
        tagParentAcknowledgements,
        tagParentRefreshes,
        traceFinalManifest: process.env.REZICS_SHOWCASE_PUBLICATION_TRACE === '1',
      });
    // Curated genre assertions depend on both the reviewed Concept and the publicly adopted work identifier.
    const genreId = reviewedSubjects?.['game-genre-visual-novel'];
    const publishedGames = new Map<string, ReviewedSubjectRead>();
    const gameGenres =
      showcase && journal && publicClient && genreId
        ? await publishShowcaseGameGenres({
            records: showcase.manifest.records,
            genreId,
            journal,
            publicClient,
            review: importPort,
            onPublished: (read) => publishedGames.set(read.subject.id, read),
          })
        : [];
    // The reviewed endpoints exist only after the preceding showcase adoption has committed.
    finalization.enter('person-merge');
    const personMerge =
      options.publishReviewedPersonMerge !== false &&
      journal &&
      publicClient &&
      combinedResult.personReview?.pair.state === 'selected'
        ? await publishReviewedPersonMerge({
            pair: combinedResult.personReview.pair.sources,
            transport: importPort,
            readPublic: (id) => publicClient.readSubject(id),
            journal,
            continuationSignal: () => AbortSignal.timeout(MAX_IMPORT_DEADLINE_MS),
          })
        : undefined;
    finalization.enter('person-current-reads');
    const afterMerge =
      personMerge?.state === 'published' && publicClient
        ? await rereadCanonicalPersonIdentities({
            identities: [
              ...combinedResult.personIdentities.filter(
                (entry) =>
                  !personMerge.identities.some(
                    (original) =>
                      original.identity.source === entry.identity.source &&
                      original.identity.externalId === entry.identity.externalId,
                  ),
              ),
              ...personMerge.identities.map((entry) => ({ ...entry, state: 'current' as const })),
            ],
            readPublic: (id) => publicClient.readSubject(id),
          })
        : undefined;
    const adoptedCharacters = publicClient
      ? combinedResult.readings.flatMap((reading) => {
          const identity = characterIdentityForSource(
            reading.source,
            reading.externalId,
            (reading.subject.subject as { type?: string }).type,
          );
          const bound = reading.boundSubjectId ?? reading.subject.subject.id;
          return identity ? [{ identity, boundSubjectId: bound }] : [];
        })
      : [];
    finalization.enter('character-current-reads');
    const characterCurrents =
      publicClient && adoptedCharacters.length
        ? await readAdoptedCharacters({
            characters: adoptedCharacters,
            readPublic: (id) => publicClient.readSubject(id),
            authorizeMediaVariant: (mediaId, variant) => importPort.authorizeMediaVariant(mediaId, variant),
          })
        : undefined;
    finalization.enter('credit-current-reads');
    const combinedCredits =
      publicClient && personMerge?.state === 'published'
        ? await readCombinedPersonCredits({
            canonicalPersonId: personMerge.survivor,
            originals: personMerge.identities.map((entry) => ({
              boundPersonId: entry.boundSubjectId,
              personExternalId: entry.identity.externalId,
            })),
            works: combinedResult.readings.flatMap((reading) =>
              reading.externalId === showcasePersonCreditWorks[reading.source]
                ? [
                    {
                      externalId: reading.externalId,
                      boundSubjectId: reading.boundSubjectId ?? reading.subject.subject.id,
                    },
                  ]
                : [],
            ),
            readPublic: (id) => publicClient.readSubject(id),
          })
        : undefined;
    // A cold seed may have had only a proposal when the original reading list was assembled.
    // Promote only the independently confirmed public identifiers on the game we just read.
    for (const record of showcase?.manifest.records ?? []) {
      if (!record.subjectId || record.kind !== 'work' || record.nativeType !== 'schema:VideoGame') continue;
      const current = publishedGames.get(record.subjectId);
      if (
        !current ||
        currentProviderIdentity(current, {
          provider: record.provider,
          externalId: record.sourceKey,
          nativeSubjectId: record.subjectId,
          expectedType: record.nativeType,
          allowCanonicalRedirect: false,
        }) !== 'current'
      )
        continue;
      readings.set(record.provider + mergeSeparator + record.sourceKey, {
        source: record.provider,
        externalId: record.sourceKey,
        boundSubjectId: record.subjectId,
        selection: 'selected',
        subject: current,
        route: subjectRoute(current),
      });
    }
    const { bangumiGenrePublication, bangumiGameGenrePublication, ...publicCombinedResultFields } = combinedResult;
    const publicCombinedResult = {
      ...publicCombinedResultFields,
      readings: [...readings.values()],
      vndbWorkRelations: showcase?.vndbWorkRelations ?? combinedResult.vndbWorkRelations,
      ...(afterMerge
        ? {
            personIdentities: afterMerge.identities,
            canonicalPersons: { ...combinedResult.canonicalPersons, ...afterMerge.canonicalPersons },
            ...(afterMerge.unconfirmed.length ? { status: 'imported-with-gaps' as const } : {}),
          }
        : {}),
      ...(characterCurrents
        ? {
            characterCurrents: characterCurrents.currents,
            ...(characterCurrents.unconfirmed.length ? { status: 'imported-with-gaps' as const } : {}),
          }
        : {}),
      ...(combinedCredits && !('state' in combinedCredits) ? { combinedCredits } : {}),
    };
    finalization.enter('persona');
    const persona =
      options.composePersona && journal && options.selection
        ? await options.composePersona({ result: publicCombinedResult, selection: options.selection, journal })
        : undefined;
    const report = {
      ...publicCombinedResult,
      ...(gameGenres.length ? { gameGenres } : {}),
      ...(gameGenres.some((entry) => entry.status === 'withheld') ? { status: 'imported-with-gaps' as const } : {}),
      ...(persona ? { persona } : {}),
      ...(personMerge
        ? {
            personMerge,
            // A pending, unconfirmed or withheld merge is a resumable gap; the next run replays its journal.
            ...(personMerge.state === 'published' ? {} : { status: 'imported-with-gaps' as const }),
          }
        : {}),
      facts: {
        works: Object.fromEntries(result.facts.works),
        releases: Object.fromEntries(result.facts.releases),
      },
      ...(bangumiGenrePublication ? { bangumiGenreDiagnostics: bangumiGenrePublication.diagnostics } : {}),
      ...(bangumiGameGenrePublication ? { bangumiGameGenreDiagnostics: bangumiGameGenrePublication.diagnostics } : {}),
      ...(showcase ? { showcase } : {}),
      ...(books
        ? {
            books: {
              family: books.family,
              families: books.families,
              selected: books.selected,
              conversions: books.conversions,
              identities: books.identities,
              status: books.status,
              gaps: books.gaps,
              creditGaps: books.creditGaps,
              creditRoles: books.creditRoles ?? [],
              creditVocabularyRequirements: books.creditVocabularyRequirements ?? [],
            },
          }
        : {}),
      sourceDigests: Object.fromEntries(input.digests),
    };
    await finalizeSeedResult({
      resultPath,
      report,
      ...(showcase ? { publication: showcase } : {}),
      progress: finalization,
      onWritten: () => {
        process.stdout.write(
          showcase
            ? 'Imported ' +
                (publicCombinedResult.readings.length + (books?.readings.length ?? 0)) +
                ' records; publication ' +
                showcase.status +
                '; ' +
                showcase.omissions.length +
                ' bounded omissions. Result: ' +
                resultPath +
                '\n'
            : 'Imported ' +
                (publicCombinedResult.readings.length + (books?.readings.length ?? 0)) +
                ' records; ' +
                (combinedResult.gaps.length +
                  combinedResult.characterDiagnostics.length +
                  combinedResult.vndbCreditDiagnostics.length +
                  combinedResult.episodeDiagnostics.length +
                  publicTags.gaps.length +
                  (books?.gaps.length ?? 0)) +
                ' review gaps. Result: ' +
                resultPath +
                '\n',
        );
      },
    });
    return report;
  } catch (error) {
    recordImportProgress?.failed(error);
    releasePublicationProgress?.failed(error);
    finalization.failed(error);
    throw error;
  } finally {
    journal?.close();
  }
}
