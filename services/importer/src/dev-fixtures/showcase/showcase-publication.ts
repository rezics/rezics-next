import { showcaseBookFamilies } from './showcase-book-series.ts';
import { graphEdgeCommandKey, isVndbCreditEdge } from '../seed/cross-media-bindings.ts';
import { SeedFinalization } from '../seed/seed-cli.ts';
import { showcaseFranchiseFence } from './showcase-franchise.ts';
import { showcaseTagParentSourceFence } from './showcase-cross-provider-tags.ts';
import type { BatchCommand, BatchStatement } from '@rezics/definitions/bulk';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { MAX_SLOT_SELECTION } from '@rezics/definitions/contract';
import { ImportTransportError, importCommandPages, type ReviewedSubjectRead } from '../../api/import-client.ts';
import { MAX_IMPORT_DEADLINE_MS } from '../../api/import-fetch.ts';
import type { CrossMediaSeedResult, VndbWorkRelationOutcome } from '../seed/cross-media-seed.ts';
import {
  proposalIdentity,
  showcaseDigest,
  showcaseLimits,
  showcaseSubjectRoute,
  showcaseSourceMatches,
  showcaseVocabularyExternalId,
  type CrossMediaPlan,
  type CrossMediaPort,
  type ShowcaseAcknowledgement,
  type ShowcaseAssertion,
  type ShowcaseManifest,
  type ShowcaseRecord,
  type ShowcaseReviewPort,
  type ShowcaseTagAssociation,
  type ShowcaseTagAssociationWithdrawal,
  type ShowcaseTagParentBinding,
  type ShowcaseTagParentPublication,
  type ShowcaseTagParentRefresh,
  type ShowcaseVocabularyRecord,
  type ShowcaseVocabularyRequirement,
} from './showcase-contract.ts';
import { buildShowcaseManifest, showcaseStatementMatches, showcaseMediaContext } from './showcase-manifest.ts';
import { ShowcaseManifestTrace } from './showcase-manifest-trace.ts';
import type { PublicBulkClient } from '../../api/public-bulk-client.ts';
import {
  GLOBAL_CONTEXT,
  admitSelectedSynopsisSupport,
  publicRelationPageSize,
  selectedSynopsisQueryFromPublic,
  SUBJECT_NOT_READY_TYPE,
} from '../../api/public-bulk-client.ts';
import {
  createSourceRegistration,
  crossMediaBangumiRevision,
  isBookSeriesSourceTuple,
} from '../../providers/source-registry.ts';
import {
  bangumiRecordUrl,
  bangumiCharacterKind,
  converter_revision as entityRevision,
  crossMediaCoverDigest,
  mapSourceEnumeration,
} from '@rezics/conversion/cross-media-entities';
import { admitBoundProposals, createSelectedFamilySourceRegistration } from '../../providers/source-registry.ts';
import { safeSourceUrl } from '@rezics/conversion/support';
import type { CrossMediaMediaOutcome } from './showcase-media.ts';
import { validAvailableCover } from './showcase-media.ts';
import { vndbPublicTagConceptUri, vndbPublicTagScheme } from '@rezics/conversion/support';
import { vndbTagsRatingMetric, vndbPublicTagParentRevision } from '@rezics/conversion/vndb-vocabulary';
import type {
  VndbTagRatingBinding,
  VndbTagRatingObservation,
  VndbTagRatingSnapshot,
} from './vndb/showcase-vndb-tag-ratings.ts';
import { captureShowcaseCommands, type ShowcaseJournal } from './showcase-journal.ts';
import type {
  ShowcaseAdoptBody as AdoptBody,
  ShowcaseRelationSlot,
  ShowcasePublicationResult,
} from './showcase-publication-contract.ts';
import {
  errorCode,
  permanentReviewRefusal,
  sendDurableAdopt,
  sendSealedShowcaseAction,
  showcaseReviewActionKey as actionKey,
  staleReviewHead,
} from './showcase-adoption.ts';
import {
  adoptionSnapshot,
  relationSlot,
  currentSourceRead,
  publicHasCitation,
  publicHasValue,
  publicStatements,
  publicValueStatementCites,
  publicValueStatementCurrent,
  publicValueStatementMatches,
  readCurrentCandidatePages,
  sameAdoptionSelection,
  selectedStatementOnPublicRead,
  servedCoverVariants,
  servedVariantDecisionCurrent,
  statementOnPublicRead,
  subjectId,
  subjectType,
  type AdoptionSnapshot,
  type CandidateRank,
  type CandidatePage,
  type CandidateRead,
  type CoverVariant,
  type ServedVariantReview,
} from './showcase-current-reads.ts';
export { ShowcaseJournal, captureShowcaseCommands } from './showcase-journal.ts';
export type { ShowcaseActionDecision } from './showcase-journal.ts';
export { adoptResumeKeys, sendDurableAdopt, showcaseAdoptInvocationBound } from './showcase-adoption.ts';
export { servedCoverVariants, servedVariantDecisionCurrent } from './showcase-current-reads.ts';
export type { ShowcasePublicationResult } from './showcase-publication-contract.ts';

export type { ShowcaseReviewPort };

function groupKey(subject: string, property: string, slot?: ShowcaseRelationSlot): string {
  if (slot?.sameAs !== undefined) return `${subject}\0${property}\0external\0${slot.sameAs}`;
  return slot ? `${subject}\0${property}\0${slot.target}\0${slot.key ?? ''}` : `${subject}\0${property}`;
}

type CurrentEvidenceState = 'current' | 'retired' | 'unavailable';

const adoptionSubjectConcurrency = 4;

function sourceIdentity(record: ShowcaseRecord): { property: string; value: string } | null {
  if (record.provider === 'vndb') return { property: 'wdt:P3180', value: record.sourceKey };
  if (record.kind === 'work' && !isBookSeriesSourceTuple(record.sourceKey, record.nativeType ?? undefined))
    return { property: 'wdt:P5732', value: record.sourceKey };
  if (record.kind === 'character' && record.sourceKey.startsWith('character:'))
    return { property: 'wdt:P6296', value: record.sourceKey.slice('character:'.length) };
  if (record.kind === 'person' && record.sourceKey.startsWith('person:'))
    return { property: 'wdt:P6298', value: record.sourceKey.slice('person:'.length) };
  if (record.kind === 'episode' && record.sourceUri) return { property: 'schema:url', value: record.sourceUri };
  return null;
}

/** Bangumi Organizations have no provider identifier. BookSeries still uses its durable source tuple and cited name as identity; the released profile also admits wdt:P5732 as a statement on that subject. */
function nameIdentified(record: ShowcaseRecord): boolean {
  return (
    record.provider === 'bangumi' &&
    ((record.kind === 'organization' && /^person:[1-9][0-9]*$/u.test(record.sourceKey)) ||
      isBookSeriesSourceTuple(record.sourceKey, record.nativeType ?? undefined))
  );
}

function sourceIdentityProperty(record: ShowcaseRecord): string | null {
  const identity = sourceIdentity(record);
  if (identity) return identity.property;
  return nameIdentified(record) ? 'schema:name' : null;
}

export function publishedShowcaseSourceKeys(
  publication: ShowcasePublicationResult,
  provider: ShowcaseRecord['provider'],
): ReadonlySet<string> {
  const records = new Map(
    publication.manifest.records
      .filter((record) => record.provider === provider)
      .map((record) => [record.sourceKey, record]),
  );
  return new Set(
    publication.published
      .filter((row) => {
        if (row.provider !== provider) return false;
        const record = records.get(row.sourceKey);
        if (!record || record.subjectId !== row.subjectId) return false;
        const property = sourceIdentityProperty(record);
        return row.assertions.some(
          (assertion) => assertion.property === property && assertion.adoption.rank !== 'deprecated',
        );
      })
      .map((row) => row.sourceKey),
  );
}

function phase(record: ShowcaseRecord, property: string): number {
  if (record.kind === 'source-vocabulary' && record.nativeType === 'skos:ConceptScheme') return 0;
  if (record.kind === 'source-vocabulary' && record.nativeType === 'skos:Concept') return 1;
  if (property === sourceIdentityProperty(record)) return 2;
  return 3;
}

function recordSource(record: ShowcaseRecord, assertion: ShowcaseAssertion): boolean {
  const externalId =
    record.kind === 'source-vocabulary' ? showcaseVocabularyExternalId(record.sourceKey) : record.sourceKey;
  const exactTagParent =
    record.kind === 'source-vocabulary' &&
    assertion.property === 'skos:broader' &&
    assertion.ownerKey === record.sourceKey &&
    assertion.tagParentPath === assertion.source.external_id &&
    ['vndb-public-tag-vocabulary@1', vndbPublicTagParentRevision].includes(assertion.source.converter_revision) &&
    assertion.source.field_group === 'facts' &&
    /^\/tags_parents\/g[1-9][0-9]{0,9}\/g[1-9][0-9]{0,9}$/u.test(assertion.tagParentPath);
  return (
    assertion.source.source === record.sourceAlias &&
    (assertion.source.external_id === externalId ||
      exactTagParent ||
      (record.kind !== 'source-vocabulary' && assertion.ownerKey === record.sourceKey))
  );
}

function managedSourceTagParent(candidate: CandidateRead, alias: string): boolean {
  return (
    candidate.source?.source === alias &&
    ['vndb-public-tag-vocabulary@1', vndbPublicTagParentRevision].includes(candidate.source.converter_revision) &&
    candidate.source.field_group === 'facts' &&
    /^\/tags_parents\/g[1-9][0-9]{0,9}\/g[1-9][0-9]{0,9}$/u.test(candidate.source.external_id) &&
    candidate.statement.property.id === 'skos:broader'
  );
}

const bangumiCharacterKindsUri = 'https://rezics.com/schemes/bangumi/character-kinds';
const bangumiAppearanceRolesUri = 'https://rezics.com/schemes/bangumi/appearance-roles';
const bangumiPersonCareersUri = 'https://rezics.com/schemes/bangumi/careers';
const bangumiCharacterKindsSource =
  'https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#/components/schemas/CharacterType';
const bangumiAppearanceRolesSource =
  'https://github.com/bangumi/Archive/blob/959474a4fcb833f6dabe8dd2f4fe192f82a71140/README.md';
const bangumiPersonCareersSource =
  'https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#/components/schemas/PersonCareer';

function vndbParentDictionaryCitation(record: ShowcaseRecord, assertion: ShowcaseAssertion, uri: string): boolean {
  if (
    record.provider !== 'vndb' ||
    record.kind !== 'source-vocabulary' ||
    assertion.property !== 'skos:broader' ||
    !assertion.tagParentPath
  )
    return false;
  try {
    const parsed = new URL(uri);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'rezics.com' &&
      parsed.pathname.startsWith('/schemes/vndb/public-tags/')
    );
  } catch {
    return false;
  }
}

function sourceVocabularyCitation(record: ShowcaseRecord, uri: string): boolean {
  if (record.provider !== 'bangumi' || record.kind !== 'source-vocabulary' || !record.sourceUri) return false;
  if (/^https:\/\/rezics\.com\/schemes\/bangumi\/character-kinds(?:\/[1-4])?$/u.test(record.sourceUri))
    return uri === record.sourceUri || uri === bangumiCharacterKindsSource;
  if (/^https:\/\/rezics\.com\/schemes\/bangumi\/appearance-roles(?:\/[1-3])?$/u.test(record.sourceUri))
    return uri === record.sourceUri || uri === bangumiAppearanceRolesSource;
  if (
    record.sourceUri === bangumiPersonCareersUri ||
    /^https:\/\/rezics\.com\/schemes\/bangumi\/careers\/(?:producer|mangaka|artist|seiyu|writer|illustrator|actor)$/u.test(
      record.sourceUri,
    )
  )
    return uri === record.sourceUri || uri === bangumiPersonCareersSource;
  return false;
}

function proseOrImage(property: string): boolean {
  return (
    property === 'schema:image' ||
    property === 'schema:abstract' ||
    property === 'schema:description' ||
    property === 'schema:comment' ||
    property === 'schema:text' ||
    property === 'schema:articleBody'
  );
}

function admittedCoverMedia(
  plan: CrossMediaPlan,
  outcomes: readonly CrossMediaMediaOutcome[],
  record: ShowcaseRecord,
  assertion: ShowcaseAssertion,
): CrossMediaMediaOutcome | undefined {
  const creator =
    /^person:[1-9][0-9]*$/u.test(record.sourceKey) &&
    (record.kind === 'person' || record.kind === 'organization') &&
    (record.nativeType === 'schema:Person' || record.nativeType === 'schema:Organization');
  const work = record.kind === 'work' && /^[1-9][0-9]*$/u.test(record.sourceKey);
  const character = record.kind === 'character' && /^character:[1-9][0-9]*$/u.test(record.sourceKey);
  if (
    record.provider !== 'bangumi' ||
    (!work && !creator && !character) ||
    assertion.property !== 'schema:image' ||
    !record.subjectId ||
    record.sourceUri !== bangumiRecordUrl(record.sourceKey) ||
    assertion.statement.value.type !== 'value'
  )
    return undefined;
  const outcome = outcomes.find(
    (item) => item.sourceAlias === record.sourceAlias && item.externalId === record.sourceKey,
  );
  const receipt = [...(plan.coverSources ?? []), ...(plan.creatorImageSources ?? [])].find(
    (item) => item.sourceAlias === record.sourceAlias && item.externalId === record.sourceKey,
  );
  const imageRows = creator || character ? plan.entities.bangumi : plan.records.bangumi;
  const imageUrl = (
    imageRows.find((row) => row.key === record.sourceKey)?.payload as { images?: { large?: unknown } } | undefined
  )?.images?.large;
  const coverDigest =
    character && typeof imageUrl === 'string'
      ? crossMediaCoverDigest(record.semanticDigest, imageUrl)
      : record.semanticDigest;
  if (
    !outcome ||
    !receipt ||
    outcome.status !== 'available' ||
    outcome.sourceStatus !== 'available' ||
    outcome.containerId !== record.subjectId ||
    !validAvailableCover({
      source: outcome,
      recordKey: record.sourceKey,
      sourceAlias: record.sourceAlias,
      sourceRevision: record.sourceRevision,
      archiveDigest: receipt.archiveDigest,
      containerId: record.subjectId,
      ...(outcome.mediaId ? { mediaId: outcome.mediaId } : {}),
      ...(typeof imageUrl === 'string' ? { sourceUrl: imageUrl } : {}),
    }) ||
    receipt.endpoint !== outcome.endpoint ||
    receipt.responseDigest !== outcome.responseDigest ||
    receipt.sourceUrl !== outcome.sourceUrl ||
    assertion.source.source !== record.sourceAlias ||
    assertion.source.external_id !== record.sourceKey ||
    assertion.source.record_revision !== record.sourceRevision ||
    assertion.source.digest !== coverDigest ||
    assertion.source.converter_revision !== record.converterRevision ||
    assertion.source.field_group !== 'cover' ||
    assertion.statement.value.type !== 'value' ||
    assertion.statement.value.content !== outcome.mediaId ||
    outcome.provenance?.source !== record.sourceAlias ||
    outcome.provenance.external_id !== record.sourceKey ||
    outcome.provenance.record_revision !== record.sourceRevision ||
    outcome.provenance.converter_revision !== record.converterRevision ||
    outcome.provenance.digest !== coverDigest ||
    outcome.provenance.field_group !== 'cover' ||
    outcome.credit?.rightsHolder !== '(c) rights holder' ||
    outcome.credit.via.name !== 'Bangumi' ||
    outcome.credit.via.url !== record.sourceUri ||
    outcome.credit.license !== 'LicenseRef-unknown' ||
    outcome.credit.obligations.length !== 0 ||
    !assertion.citations.includes(record.sourceUri) ||
    !assertion.citations.includes(outcome.sourceUrl!) ||
    !outcome.provenance.references.some((reference) =>
      reference.parts.some((part) => part.value.type === 'value' && part.value.content === record.sourceUri),
    ) ||
    !outcome.provenance.references.some((reference) =>
      reference.parts.some((part) => part.value.type === 'value' && part.value.content === outcome.sourceUrl),
    )
  )
    return undefined;
  return outcome;
}

async function currentCoverFence(
  review: Pick<ShowcaseReviewPort, 'fence'>,
  source: Pick<CrossMediaMediaOutcome, 'sourceAlias' | 'externalId'>,
): Promise<'open' | 'fenced' | 'unavailable'> {
  if (!review.fence) return 'unavailable';
  try {
    const current = await review.fence({
      source: source.sourceAlias,
      externalId: source.externalId,
      fieldGroup: 'cover',
    });
    if (current.fenced) return 'fenced';
    return current.securityRevision === null ? 'open' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

async function currentFactsFence(
  review: ShowcaseReviewPort,
  source: string,
  externalId: string,
): Promise<'open' | 'fenced' | 'unavailable'> {
  if (!review.fence) return 'unavailable';
  const current = await review.fence({ source, externalId, fieldGroup: 'facts' });
  if (current.fenced) return 'fenced';
  return current.securityRevision === null ? 'open' : 'unavailable';
}

/** Independent served-variant read: one decision per admitted format at its smallest width, so two requests at most. */
async function servedCoverCurrent(
  review: ServedVariantReview,
  read: ReviewedSubjectRead,
  mediaId: string,
): Promise<boolean> {
  const variants = servedCoverVariants(read, mediaId);
  const authorize = review.authorizeMediaVariant;
  if (!variants || !authorize) return false;
  const smallest = new Map<CoverVariant['format'], CoverVariant>();
  for (const variant of variants) if (!smallest.has(variant.format)) smallest.set(variant.format, variant);
  try {
    for (const variant of smallest.values()) {
      const decision = await authorize(mediaId, `${variant.format}-${variant.width}`);
      if (!servedVariantDecisionCurrent(decision, variant)) return false;
    }
    return true;
  } catch (error) {
    // A refused or unavailable served read withholds only the image; other failures are programming errors.
    if (error instanceof ImportTransportError) return false;
    throw error;
  }
}

async function currentCoverOutcomes(
  result: CrossMediaSeedResult,
  review: ShowcaseReviewPort,
): Promise<CrossMediaMediaOutcome[]> {
  const output: CrossMediaMediaOutcome[] = [];
  for (const outcome of result.mediaOutcomes) {
    if (outcome.status !== 'available') {
      output.push(outcome);
      continue;
    }
    const state = await currentCoverFence(review, outcome);
    if (state === 'open') output.push(outcome);
    else {
      const { mediaId: _mediaId, mediaKey: _mediaKey, credit: _credit, provenance: _provenance, ...source } = outcome;
      output.push({
        ...source,
        status: state === 'fenced' ? 'fenced' : 'unavailable',
        ...(state === 'fenced' ? {} : { code: 'cover-fence-unavailable' as const }),
      });
    }
  }
  return output;
}

function admittedTextRights(record: ShowcaseRecord, assertion: ShowcaseAssertion): boolean {
  const rights = assertion.rights;
  return (
    record.provider === 'bangumi' &&
    assertion.property === 'schema:abstract' &&
    assertion.source.field_group === 'summary' &&
    rights?.license === 'CC-BY-SA-3.0' &&
    rights.obligations.includes('cc:Attribution') &&
    rights.obligations.includes('cc:ShareAlike') &&
    !!record.sourceUri &&
    rights.attribution.includes(record.sourceUri) &&
    assertion.citations.includes(record.sourceUri)
  );
}

function sourceTagWeight(statement: BatchStatement): boolean {
  return (
    statement.qualifiers?.some(
      (term) =>
        term.property.id === 'rezics:sourceTagWeightMetric' &&
        term.value.type === 'value' &&
        term.value.content === vndbTagsRatingMetric,
    ) ?? false
  );
}

function sourceTagId(statement: BatchStatement): string | undefined {
  for (const reference of statement.references ?? [])
    for (const part of reference.parts)
      if (
        part.property.id === 'rezics:sourceTagId' &&
        part.value.type === 'value' &&
        typeof part.value.content === 'string'
      )
        return part.value.content;
  return undefined;
}

function tagAssociationKey(association: ShowcaseTagAssociation): string {
  return [
    association.workId,
    association.sourceKey,
    association.tagId,
    association.category,
    association.conceptId ?? '',
    association.schemeId ?? '',
  ].join('\0');
}

function vndbTagMembership(record: ShowcaseRecord, assertion: ShowcaseAssertion): boolean {
  return (
    record.provider === 'vndb' &&
    record.kind === 'work' &&
    assertion.property === 'schema:genre' &&
    !sourceTagWeight(assertion.statement)
  );
}

function tagAssociationFor(
  record: ShowcaseRecord,
  assertion: ShowcaseAssertion,
  associations: readonly ShowcaseTagAssociation[],
): ShowcaseTagAssociation | undefined {
  const identity = tagAssociationPath(record, assertion.source, assertion.statement);
  if (!identity) return;
  return associations.find(
    (association) =>
      association.workId === record.sourceKey &&
      association.sourceKey === identity.sourceKey &&
      association.tagId === identity.tagId,
  );
}

function tagAssociationWithdrawn(
  record: ShowcaseRecord,
  assertion: ShowcaseAssertion,
  withdrawals: readonly ShowcaseTagAssociationWithdrawal[],
): boolean {
  const identity = tagAssociationPath(record, assertion.source, assertion.statement);
  return (
    !!identity &&
    withdrawals.some(
      (item) =>
        item.workId === record.sourceKey && item.sourceKey === identity.sourceKey && item.tagId === identity.tagId,
    )
  );
}

function tagAssociationPath(
  record: ShowcaseRecord,
  source: BatchCommand['source'] | null,
  statement: BatchStatement,
): { sourceKey: string; tagId: string } | undefined {
  if (
    record.provider !== 'vndb' ||
    record.kind !== 'work' ||
    !record.sourceUri ||
    !source ||
    source.source !== record.sourceAlias ||
    source.external_id !== record.sourceKey ||
    source.field_group !== 'facts' ||
    statement.property.id !== 'schema:genre' ||
    sourceTagWeight(statement)
  )
    return;
  for (const reference of statement.references ?? []) {
    for (const part of reference.parts) {
      if (part.property.id !== 'schema:url' || part.value.type !== 'value' || typeof part.value.content !== 'string')
        continue;
      const citation = part.value.content;
      // Prior reviewed candidates cite their own exact Work revision, including
      // when the latest complete source snapshot omits that target.
      const sourceUri =
        /^v[1-9][0-9]*$/u.test(record.sourceKey) && /^[1-9][0-9]*$/u.test(source.record_revision)
          ? `https://vndb.org/${record.sourceKey}.${source.record_revision}`
          : record.sourceUri;
      if (!sourceCitationMatchesRecord({ ...record, sourceUri }, statement.property.id, citation)) continue;
      const match = /^#\/tags_vn\/(v[1-9][0-9]*)\/(g[1-9][0-9]{0,9})\/tag$/u.exec(new URL(citation).hash);
      if (!match || match[1] !== record.sourceKey) continue;
      return { sourceKey: `/tags_vn/${match[1]}/${match[2]}/tag`, tagId: match[2]! };
    }
  }
  return;
}

function tagAssociationStatementMatches(association: ShowcaseTagAssociation, statement: BatchStatement): boolean {
  if (statement.value.type !== 'value' || statement.value.content !== association.conceptId) return false;
  const spoiler = statement.qualifiers?.find((term) => term.property.id === 'rezics:spoilerLevel');
  if (!spoiler || spoiler.value.type !== 'value' || !spoiler.value.content || typeof spoiler.value.content !== 'object')
    return false;
  const quantity = spoiler.value.content as { amount?: unknown; unit?: unknown };
  return quantity.amount === `+${association.spoiler}` && quantity.unit === '1';
}

function managedSourceTagMembership(candidate: CandidateRead, alias: string, record: ShowcaseRecord): boolean {
  return !!tagAssociationPath(record, candidate.source, candidate.statement) && candidate.source?.source === alias;
}

function managedSourceTagWeight(candidate: CandidateRead, alias: string, workId: string): boolean {
  return (
    candidate.source?.source === alias &&
    candidate.source.external_id === workId &&
    candidate.source.field_group === 'facts' &&
    candidate.statement.property.id === 'schema:genre' &&
    sourceTagWeight(candidate.statement) &&
    sourceTagId(candidate.statement) !== undefined
  );
}

function tagParentBindingFor(
  assertion: ShowcaseAssertion,
  evidence: readonly ShowcaseTagParentBinding[],
): ShowcaseTagParentBinding | undefined {
  return assertion.tagParentPath ? evidence.find((binding) => binding.path === assertion.tagParentPath) : undefined;
}

function publicVocabularySourceEvidence(read: ReviewedSubjectRead, record: ShowcaseVocabularyRecord): boolean {
  if (record.provenance !== 'reviewed-catalogue')
    return !!record.sourceUri && publicHasValue(read, 'schema:url', record.sourceUri);
  if (!record.sourceUri) return false;
  if (record.nativeType === 'skos:ConceptScheme')
    return !!record.schemeUri && publicHasValue(read, 'schema:sameAs', record.schemeUri);
  return publicHasCitation(read, record.sourceUri);
}

function publicHasSourceIdentity(read: ReviewedSubjectRead, record: ShowcaseRecord): boolean {
  if (nameIdentified(record) && record.sourceUri) {
    return record.assertions.some(
      (assertion) =>
        assertion.property === 'schema:name' &&
        assertion.source.digest === record.semanticDigest &&
        assertion.statement.value.type === 'value' &&
        assertion.citations.includes(record.sourceUri!) &&
        publicStatements(read, 'schema:name').some(
          (entry) =>
            publicValueStatementCurrent(entry, 'schema:name') && statementOnPublicRead(entry, assertion.statement),
        ),
    );
  }
  const identity = sourceIdentity(record);
  if (!identity || !record.sourceUri) return false;
  return publicStatements(read, identity.property).some((entry) => {
    return (
      publicValueStatementMatches(entry, identity.property, identity.value) &&
      publicValueStatementCites(entry, identity.property, record.sourceUri!)
    );
  });
}

function recordHasSourceIdentity(record: ShowcaseRecord): boolean {
  if (nameIdentified(record) && record.sourceUri) {
    return record.assertions.some(
      (assertion) =>
        assertion.property === 'schema:name' &&
        assertion.source.digest === record.semanticDigest &&
        assertion.statement.value.type === 'value' &&
        assertion.citations.includes(record.sourceUri!),
    );
  }
  const identity = sourceIdentity(record);
  if (!record.sourceUri || !identity) return false;
  return record.assertions.some(
    (assertion) =>
      assertion.property === identity.property &&
      assertion.source.digest === record.semanticDigest &&
      assertion.statement.value.type === 'value' &&
      assertion.statement.value.content === identity.value &&
      assertion.citations.includes(record.sourceUri!),
  );
}

/** Source vocabulary proposals cite the converted record and its exact field path. */
export function sourceCitationMatchesRecord(
  record: Pick<ShowcaseRecord, 'sourceUri' | 'sourceKey' | 'provider' | 'kind'>,
  property: string,
  citation: string,
): boolean {
  const { sourceUri, sourceKey, provider, kind } = record;
  if (!sourceUri) return false;
  if (citation === sourceUri) return true;
  if (
    provider === 'bangumi' &&
    kind === 'person' &&
    property === 'wdt:P106' &&
    /^person:[1-9][0-9]*$/u.test(sourceKey)
  ) {
    const id = sourceKey.slice('person:'.length);
    return citation === `https://api.bgm.tv/v0/persons/${id}#/career` || citation === `${sourceUri}#/career`;
  }
  if (!citation.startsWith(`${sourceUri}#/`)) return false;
  const path = citation.slice(sourceUri.length + 1);
  const [, table, owner, field, extra] = path.split('/');
  if (provider === 'bangumi') {
    if (kind === 'character' && property === 'schema:keywords' && sourceKey === `character:${owner}`)
      return path === `/character/${owner}/type` || path === `/character/${owner}/role`;
    if (kind === 'episode' && property === 'schema:keywords' && sourceKey === `episode:${owner}`)
      return path === `/episode/${owner}/type`;
    if (kind !== 'work') return false;
    if (owner !== sourceKey) return false;
    return (
      (table === 'subject-persons' && /^\/subject-persons\/[1-9][0-9]*\/[1-9][0-9]*\/position$/u.test(path)) ||
      (table === 'person-characters' && /^\/person-characters\/[1-9][0-9]*\/[1-9][0-9]*\/[1-9][0-9]*$/u.test(path))
    );
  }
  if (kind === 'character' && property === 'wdt:P1853') return path === '/chars/bloodt';
  if (kind === 'work' && property === 'schema:character') {
    return field === sourceKey && /^\/chars_vns\/c[1-9][0-9]*\/v[1-9][0-9]*(?:\/r[1-9][0-9]*)?$/u.test(path);
  }
  if (owner !== sourceKey) return false;
  if (kind === 'work' && table === 'tags_vn')
    return path === `/tags_vn/${owner}/${field}/tag` && /^g[1-9][0-9]{0,9}$/u.test(field ?? '');
  if (extra !== undefined) return false;
  if (kind === 'work' && property === 'schema:keywords') return table === 'vn' && field === 'devstatus';
  if (kind === 'character' && property === 'schema:keywords')
    return table === 'chars_traits' && /^i[1-9][0-9]*$/u.test(field ?? '');
  if (kind !== 'release') return false;
  switch (property) {
    case 'schema:keywords':
    case 'schema:datePublished':
      return table === 'releases' && field === 'released';
    case 'schema:exampleOfWork':
      return table === 'releases_vn' && /^v[1-9][0-9]*$/u.test(field ?? '');
    case 'schema:gamePlatform':
      return table === 'releases_platforms' && field === 'platform';
    case 'wdt:P437':
      return table === 'releases_media' && field === 'medium';
    default:
      return false;
  }
}

function metadataOnlyPublicationGap(
  gap: CrossMediaSeedResult['creditGaps'][number],
  plan: CrossMediaPlan,
  manifest: ShowcaseManifest,
): boolean {
  const requiredProfile = 'requiredProfile' in gap ? gap.requiredProfile : undefined;
  if (gap.reason === 'property_not_admitted') {
    const draft = plan.credits.find((row) => row.kind === 'staff' && row.path === gap.path);
    const record = manifest.records.find((row) => row.provider === gap.provider && row.sourceKey === draft?.work);
    const profile = requiredProfile && bundledRelease.types[requiredProfile];
    const mappedCredit =
      gap.provider === 'bangumi' &&
      draft?.workType === 1 &&
      gap.code === String(draft.roleCode) &&
      gap.endpoint === draft.person &&
      record?.nativeType === requiredProfile &&
      profile &&
      gap.property &&
      !profile.properties.includes(gap.property) &&
      mapSourceEnumeration('bangumi', 'staff.1', draft.roleCode!)?.term === gap.property;
    if (!mappedCredit) return false;
    // Edition publishers stay off a Book work; pinned series have no individual author/illustrator slot.
    return (
      (requiredProfile === 'schema:Book' && gap.property === 'schema:publisher') ||
      (requiredProfile === 'schema:BookSeries' &&
        (gap.property === 'schema:author' || gap.property === 'schema:illustrator') &&
        showcaseBookFamilies.some((family) => family.seriesId === draft!.work))
    );
  }
  // A native admission failure cannot become optional because the record has other published facts.
  if (requiredProfile !== undefined || gap.property?.includes(':')) return false;
  const mapping = gap.property && gap.code ? mapSourceEnumeration(gap.provider, gap.property, gap.code) : undefined;
  if (gap.reason === 'unknown_code') return !mapping || mapping.status === 'omitted';
  if (gap.reason === 'unsupported_source_case') return true;
  if (gap.reason === 'invalid_row' || gap.reason === 'invalid_source_value')
    return gap.property !== undefined && !mapping?.term && !mapping?.concept;
  return false;
}

async function candidatePage(
  input: {
    review: Pick<ShowcaseReviewPort, 'reviewedCandidates'>;
    id: string;
    property: string;
    slot?: ShowcaseRelationSlot | undefined;
    journal?: ShowcaseJournal;
  },
  cache: Map<string, CandidatePage>,
  trace?: ShowcaseManifestTrace,
): Promise<CandidatePage> {
  const key = groupKey(input.id, input.property, input.slot);
  const cached = cache.get(key);
  if (cached) return cached;
  const read = () =>
    readCurrentCandidatePages(input.review, input.id, input.property, {
      ...(input.journal ? { journal: input.journal } : {}),
      ...(input.slot ? { slot: input.slot } : {}),
      intent: 'showcase-publication-current-candidates-v1',
    });
  const page = await (trace ? trace.candidateListingMiss(read) : read());
  if (cache.size >= showcaseLimits.reviewPage) cache.delete(cache.keys().next().value!);
  cache.set(key, page);
  return page;
}

/** Resume exact selected source proposals whose native receipt was not durably observed.
 * Prepared commands always replay their sealed body. Acknowledged commands replay only
 * after a complete current listing proves their sealed candidate is absent.
 */
export async function replayMissingSelectedProposalCommands(input: {
  plan: CrossMediaPlan;
  aliases: Readonly<Record<'bangumi' | 'vndb', string>>;
  journal: ShowcaseJournal;
  review: Pick<ShowcaseReviewPort, 'reviewedCandidates'>;
  transport: CrossMediaPort;
}): Promise<BatchCommand[]> {
  const selectedSources = new Set<string>();
  for (const [provider, rows] of [
    ['bangumi', [...input.plan.records.bangumi, ...input.plan.entities.bangumi]],
    ['vndb', [...input.plan.records.vndb, ...input.plan.entities.vndb]],
  ] as const)
    for (const row of rows) selectedSources.add(`${input.aliases[provider]}\0${row.key}`);

  const prepared = input.journal.preparedCommands();
  const preparedKeys = new Set(prepared.map((entry) => entry.command.key));
  const acknowledged = input.journal.acknowledgedCommands();
  const pageCache = new Map<string, CandidatePage>();
  const replay = new Map<string, BatchCommand>();
  for (const entry of [...prepared, ...acknowledged]) {
    const command = entry.command;
    if (
      command.op !== 'propose' ||
      entry.commandDigest !== showcaseDigest(command) ||
      !selectedSources.has(`${command.source.source}\0${command.source.external_id}`)
    )
      continue;
    if (preparedKeys.has(command.key) || !entry.candidateId) {
      replay.set(command.key, command);
      continue;
    }
    const page = await candidatePage(
      {
        review: input.review,
        id: command.subject,
        property: command.statement.property.id,
        slot: relationSlot(command.statement),
        journal: input.journal,
      },
      pageCache,
    );
    if (page.complete && !page.candidates.some((candidate) => candidate.id === entry.candidateId))
      replay.set(command.key, command);
  }

  const commands = [...replay.values()];
  const captured = captureShowcaseCommands(input.transport, input.journal);
  for (const page of importCommandPages(commands, (command) => command)) await captured.batch({ commands: page });
  return commands;
}

/** Conflicting request receipts do not decide which citation the native candidate actually owns. */
export async function preferCurrentCandidateAcknowledgements(
  acknowledgements: readonly ShowcaseAcknowledgement[],
  review: Pick<ShowcaseReviewPort, 'reviewedCandidates'>,
  pageCache: Map<string, CandidatePage>,
  journal?: ShowcaseJournal,
): Promise<ShowcaseAcknowledgement[]> {
  const groups = new Map<string, ShowcaseAcknowledgement[]>();
  for (const acknowledgement of acknowledgements) {
    const key = acknowledgement.candidateId ?? acknowledgement.command.key;
    const group = groups.get(key);
    if (group) group.push(acknowledgement);
    else groups.set(key, [acknowledgement]);
  }
  const selected: ShowcaseAcknowledgement[] = [];
  for (const group of groups.values()) {
    const fallback = group.at(-1)!;
    const { candidateId, command } = fallback;
    let exact: ShowcaseAcknowledgement | undefined;
    if (
      candidateId &&
      command.op === 'propose' &&
      group.some((entry) => proposalIdentity(entry.command) !== proposalIdentity(command))
    ) {
      try {
        const page = await candidatePage(
          {
            review,
            id: command.subject,
            property: command.statement.property.id,
            slot: relationSlot(command.statement),
            ...(journal ? { journal } : {}),
          },
          pageCache,
        );
        const current = page.candidates.find((candidate) => candidate.id === candidateId);
        if (current)
          exact = group.find(
            ({ command: proposed }) =>
              proposed.op === 'propose' &&
              proposed.subject === command.subject &&
              showcaseSourceMatches(current.source, proposed.source) &&
              showcaseStatementMatches(current.statement, proposed.statement),
          );
      } catch {
        // The normal publication validation below still owns unavailable/mismatched readback diagnostics.
      }
    }
    const current = proposalIdentity((exact ?? fallback).command);
    selected.push(...group.filter((entry) => proposalIdentity(entry.command) === current));
  }
  // One exact fact can have several receipts after a retract and repropose. Resolve those
  // generations before the manifest charges its candidate budget, preserving every live key.
  const generations = new Map<string, Map<string, Extract<BatchCommand, { op: 'propose' }>>>();
  for (const { candidateId, command, commandDigest } of selected) {
    if (
      !candidateId ||
      command.op !== 'propose' ||
      command.source.field_group !== 'facts' ||
      commandDigest !== showcaseDigest(command)
    )
      continue;
    const identity = proposalIdentity(command);
    const receipts = generations.get(identity) ?? new Map();
    receipts.set(candidateId, command);
    generations.set(identity, receipts);
  }
  const superseded = new Set<string>();
  for (const receipts of generations.values()) {
    if (receipts.size < 2) continue;
    const command = receipts.values().next().value!;
    try {
      const page = await candidatePage(
        {
          review,
          id: command.subject,
          property: command.statement.property.id,
          slot: relationSlot(command.statement),
          ...(journal ? { journal } : {}),
        },
        pageCache,
      );
      const exact = page.candidates.filter(
        (candidate) =>
          receipts.has(candidate.id) &&
          showcaseSourceMatches(candidate.source, command.source) &&
          showcaseStatementMatches(candidate.statement, command.statement),
      );
      if (exact.some((row) => row.retracted === null && row.decision !== 'rejected' && row.rank !== 'deprecated'))
        for (const row of exact)
          if (typeof row.retracted === 'number' && row.retracted > 0 && row.rank === null) superseded.add(row.id);
    } catch {
      // Leave uncertain receipts for the ordinary current validation and diagnostics.
    }
  }
  return superseded.size
    ? selected.filter(({ candidateId }) => !candidateId || !superseded.has(candidateId))
    : selected;
}

export async function resolveLegacyCandidates(input: {
  plan: CrossMediaPlan;
  result: Pick<CrossMediaSeedResult, 'readings' | 'mediaOutcomes'>;
  aliases: Readonly<Record<'bangumi' | 'vndb', string>>;
  review: Pick<ShowcaseReviewPort, 'reviewedCandidates'>;
  existing: readonly ShowcaseAcknowledgement[];
}): Promise<{
  acknowledgements: ShowcaseAcknowledgement[];
  omissions: { provider: 'bangumi' | 'vndb'; sourceKey: string }[];
}> {
  const acknowledgements = [...input.existing];
  const known = new Set(
    acknowledgements.flatMap((ack) =>
      ack.candidateId && ack.command.op === 'propose' && ack.commandDigest === showcaseDigest(ack.command)
        ? [proposalIdentity(ack.command)]
        : [],
    ),
  );
  const readings = new Map(
    input.result.readings.map((reading) => [`${reading.source}\0${reading.externalId}`, reading]),
  );
  const omissions: { provider: 'bangumi' | 'vndb'; sourceKey: string }[] = [];
  const pageCache = new Map<string, CandidatePage>();
  const rows = [
    ...input.plan.records.bangumi.map((row) => ({ provider: 'bangumi' as const, row })),
    ...input.plan.entities.bangumi.map((row) => ({ provider: 'bangumi' as const, row })),
    ...input.plan.records.vndb.map((row) => ({ provider: 'vndb' as const, row })),
    ...input.plan.entities.vndb.map((row) => ({ provider: 'vndb' as const, row })),
  ];
  let visited = 0;
  rowLoop: for (const { provider, row } of rows) {
    const reading = readings.get(`${provider}\0${row.key}`);
    const id = reading && (reading.boundSubjectId ?? subjectId(reading.subject));
    if (!id) continue;
    const alias = input.aliases[provider];
    const created = createSelectedFamilySourceRegistration(provider, alias);
    const registration =
      provider === 'bangumi' ? admitBoundProposals(created, () => subjectType(reading!.subject) ?? undefined) : created;
    const mediaContext =
      provider === 'bangumi'
        ? showcaseMediaContext({
            plan: input.plan,
            outcomes: input.result.mediaOutcomes,
            alias,
            externalId: row.key,
            containerId: id,
          })
        : undefined;
    const converted = registration.convert(
      { external_id: row.key, record_revision: row.revision ?? 'unversioned', record: row.payload },
      { source: alias, subjectId: id, ...(mediaContext ?? {}) },
    );
    for (const command of converted.proposals) {
      if (command.op !== 'propose' || known.has(proposalIdentity(command))) continue;
      if (visited >= showcaseLimits.candidates) {
        omissions.push({ provider, sourceKey: row.key });
        break rowLoop;
      }
      visited += 1;
      const property = command.statement.property.id;
      const page = await candidatePage(
        { review: input.review, id, property, slot: relationSlot(command.statement) },
        pageCache,
      );
      const exact = page.candidates.filter(
        (candidate) =>
          showcaseSourceMatches(candidate.source, command.source) &&
          showcaseStatementMatches(candidate.statement, command.statement),
      );
      if (!page.complete || exact.length !== 1) {
        omissions.push({ provider, sourceKey: row.key });
        continue;
      }
      const candidate = exact[0]!;
      acknowledgements.push({
        command,
        commandDigest: showcaseDigest(command),
        subjectId: id,
        candidateId: candidate.id,
      });
      known.add(proposalIdentity(command));
    }
  }
  return { acknowledgements, omissions };
}

/** Recover publication targets from original create acknowledgements, independently
 * checking the native ID/type. A fresh source identifier is itself an unadopted
 * candidate, so current source-identity readings cannot be a prerequisite for
 * publishing that identifier. These readings are local publication intent only;
 * retained identity consumers still receive the seed's independently current reads.
 */
async function publicationTargetReadings(input: {
  plan: CrossMediaPlan;
  result: CrossMediaSeedResult;
  aliases: Readonly<Record<'bangumi' | 'vndb', string>>;
  acknowledgements: readonly ShowcaseAcknowledgement[];
  review: ShowcaseReviewPort;
}): Promise<CrossMediaSeedResult['readings']> {
  const readings = [...input.result.readings];
  const present = new Set(readings.map((reading) => `${reading.source}\0${reading.externalId}`));
  const creates = new Map<string, ShowcaseAcknowledgement[]>();
  for (const entry of input.acknowledgements) {
    if (entry.command.op !== 'create') continue;
    const key = `${entry.command.source.source}\0${entry.command.source.external_id}`;
    const entries = creates.get(key) ?? [];
    entries.push(entry);
    creates.set(key, entries);
  }
  const rows = [
    ...input.plan.records.bangumi,
    ...input.plan.entities.bangumi,
    ...input.plan.records.vndb,
    ...input.plan.entities.vndb,
  ];
  if (rows.length > showcaseLimits.records) throw new RangeError('Selected showcase record limit exceeded');
  for (const row of rows) {
    const provider = row.source === 'vndb' ? 'vndb' : 'bangumi';
    const key = `${provider}\0${row.key}`;
    if (present.has(key)) continue;
    const alias = input.aliases[provider];
    const registration = createSelectedFamilySourceRegistration(provider, alias);
    const converted = registration.convert(
      { external_id: row.key, record_revision: row.revision ?? 'unversioned', record: row.payload },
      { source: alias },
    );
    const bootstrap = converted.proposals.find((command) => command.op === 'create');
    if (!bootstrap) continue;
    const initial = createSourceRegistration(provider, {
      source: alias,
      ...(provider === 'bangumi'
        ? { converterRevision: crossMediaBangumiRevision }
        : { converterRevision: entityRevision }),
    }).convert(
      { external_id: row.key, record_revision: row.revision ?? 'unversioned', record: row.payload },
      { source: alias },
    );
    const initialBootstrap = initial.proposals.find((command) => command.op === 'create');
    const bootstraps = [bootstrap, ...(initialBootstrap ? [initialBootstrap] : [])];
    const exact = (creates.get(`${alias}\0${row.key}`) ?? []).filter(
      (entry) =>
        showcaseDigest(entry.command) === entry.commandDigest &&
        bootstraps.some((expected) => showcaseDigest({ ...expected, key: entry.command.key }) === entry.commandDigest),
    );
    if (exact.length !== 1 || !exact[0]!.subjectId) continue;
    const id = exact[0]!.subjectId!;
    let read: ReviewedSubjectRead;
    try {
      read = await input.review.readReviewedSubject(id);
    } catch (error) {
      // Known native read refusal/unavailability withholds publication, never a new identity.
      if (typeof (error as { status?: unknown }).status === 'number') continue;
      throw error;
    }
    if (subjectId(read) !== id || subjectType(read) !== bootstrap.subject.type) continue;
    readings.push({
      source: provider,
      externalId: row.key,
      boundSubjectId: id,
      subject: read,
      route: `/subjects/${id}/subject`,
      selection: 'proposed',
    });
    present.add(key);
  }
  return readings;
}

type ShowcasePublicationInput = {
  plan: CrossMediaPlan;
  result: CrossMediaSeedResult;
  aliases: Readonly<Record<'bangumi' | 'vndb', string>>;
  journal: ShowcaseJournal;
  review: ShowcaseReviewPort & ServedVariantReview;
  /** Raw source transport used only to resume this selection's sealed proposal commands. */
  transport?: CrossMediaPort;
  publicClient: PublicBulkClient;
  vocabularyRequirements?: readonly ShowcaseVocabularyRequirement[];
  tagWeightObservations?: ShowcaseManifest['tagWeightObservations'];
  tagWeightRefreshes?: ShowcaseManifest['tagWeightRefreshes'];
  tagAssociations?: ShowcaseManifest['tagAssociations'];
  tagAssociationWithdrawals?: readonly ShowcaseTagAssociationWithdrawal[];
  tagAssociationRefreshes?: ShowcaseManifest['tagAssociationRefreshes'];
  tagParentEvidence?: readonly ShowcaseTagParentBinding[];
  tagParentGaps?: ShowcaseManifest['tagParentGaps'];
  tagParentAcknowledgements?: readonly ShowcaseAcknowledgement[];
  tagParentRefreshes?: readonly ShowcaseTagParentRefresh[];
  /** Defaults to bounded stderr phase diagnostics. */
  onProgress?: (line: string) => void;
  /** Set by the cross-media seed at its final combined publication call. */
  traceFinalManifest?: boolean;
};

/** Intermediate stages publish only their dependency vocabulary. Every invocation
 * still performs current review and public reads through the ordinary owner. */
export function publishShowcaseVocabulary(
  input: Pick<
    ShowcasePublicationInput,
    'plan' | 'result' | 'aliases' | 'journal' | 'review' | 'publicClient' | 'vocabularyRequirements' | 'onProgress'
  >,
): Promise<ShowcasePublicationResult> {
  const result: CrossMediaSeedResult = {
    ...input.result,
    status: 'imported',
    readings: [],
    mediaOutcomes: [],
    gaps: [],
    unresolved: [],
    creditGaps: [],
    characterDiagnostics: [],
    vndbWorkRelations: [],
  };
  delete result.workRelations;
  delete result.vndbCreditCandidateDigests;
  delete result.bangumiGenrePublication;
  delete result.bangumiGameGenrePublication;
  return runShowcasePublication({ ...input, result }, true);
}

/** Accept exact acknowledged candidates, adopt only those selections, then check them as a public viewer. */
export function publishShowcase(input: ShowcasePublicationInput): Promise<ShowcasePublicationResult> {
  return runShowcasePublication(input, false);
}

async function runShowcasePublication(
  input: ShowcasePublicationInput,
  vocabularyOnly: boolean,
): Promise<ShowcasePublicationResult> {
  const progress = new SeedFinalization('publication', input.onProgress);
  try {
    const result = await publishShowcasePhases(input, progress, vocabularyOnly);
    progress.complete();
    return result;
  } catch (error) {
    progress.failed(error);
    throw error;
  }
}

async function publishShowcasePhases(
  input: ShowcasePublicationInput,
  progress: SeedFinalization<'publication'>,
  vocabularyOnly: boolean,
): Promise<ShowcasePublicationResult> {
  progress.enter('cover-current-reads');
  const mediaOutcomes = await currentCoverOutcomes(input.result, input.review);
  progress.enter('target-current-reads');
  let acknowledgements = input.journal.acknowledgedCommands(
    vocabularyOnly ? (input.vocabularyRequirements ?? []).map((requirement) => requirement.source) : undefined,
  );
  const readings = vocabularyOnly
    ? []
    : await publicationTargetReadings({
        ...input,
        acknowledgements,
      });
  const result = { ...input.result, readings, mediaOutcomes };
  const pageCache = new Map<string, CandidatePage>();
  progress.enter('candidate-recovery');
  let recovered: Awaited<ReturnType<typeof resolveLegacyCandidates>>;
  if (vocabularyOnly) recovered = { acknowledgements, omissions: [] };
  else {
    if (input.transport) {
      await replayMissingSelectedProposalCommands({
        plan: input.plan,
        aliases: input.aliases,
        journal: input.journal,
        review: input.review,
        transport: input.transport,
      });
      acknowledgements = input.journal.acknowledgedCommands();
    }
    // Exact current graph operations cannot fall out of the historical journal's bounded page.
    const graphKeys = new Set([
      ...input.plan.edges.flatMap((edge) => {
        if (isVndbCreditEdge(edge)) return [];
        const key = graphEdgeCommandKey(edge);
        return [key, `${edge.alias}:${edge.holder}:${key}`];
      }),
      ...(input.result.workRelations ?? []).flatMap((entry) => (entry.command ? [entry.command.key] : [])),
    ]);
    const byCommandKey = new Map(acknowledgements.map((entry) => [entry.command.key, entry]));
    for (const key of graphKeys) {
      const exact = input.journal.acknowledgedCommand(key);
      if (exact) byCommandKey.set(key, exact);
    }
    acknowledgements = [...byCommandKey.values()];
    recovered = await resolveLegacyCandidates({
      plan: input.plan,
      result,
      aliases: input.aliases,
      review: input.review,
      existing: acknowledgements,
    });
  }
  const genre = input.result.bangumiGenrePublication;
  const gameGenre = input.result.bangumiGameGenrePublication;
  const tagParentCommandKeys = new Set((input.tagParentAcknowledgements ?? []).map((entry) => entry.command.key));
  let parentPublicationOutcomes: ShowcaseTagParentPublication[] = [];
  progress.enter('candidate-current-reads');
  let manifestAcknowledgements = await preferCurrentCandidateAcknowledgements(
    [
      ...recovered.acknowledgements,
      ...(genre?.acknowledgements ?? []),
      ...(gameGenre?.acknowledgements ?? []),
      ...(input.tagParentAcknowledgements ?? []),
    ],
    input.review,
    pageCache,
    input.journal,
  );
  const trace = !vocabularyOnly && input.traceFinalManifest ? new ShowcaseManifestTrace(input.onProgress) : undefined;
  const buildManifest = (
    phase: 'initial-build' | 'validated-build' | 'membership-build' | 'final-build',
    acknowledgements: readonly ShowcaseAcknowledgement[],
    outcomes: readonly CrossMediaMediaOutcome[] = mediaOutcomes,
  ) => {
    const started = trace?.start(phase);
    const manifest = buildShowcaseManifest({
      plan: input.plan,
      vocabularyOnly,
      readings: result.readings,
      acknowledgements,
      aliases: input.aliases,
      mediaOutcomes: outcomes,
      ...(input.result.workRelations ? { workRelations: input.result.workRelations } : {}),
      ...(input.result.vndbCreditCandidateDigests
        ? { vndbCreditCandidateDigests: input.result.vndbCreditCandidateDigests }
        : {}),
      ...(input.tagWeightObservations ? { tagWeightObservations: input.tagWeightObservations } : {}),
      ...(input.tagWeightRefreshes ? { tagWeightRefreshes: input.tagWeightRefreshes } : {}),
      ...(input.tagAssociations ? { tagAssociations: input.tagAssociations } : {}),
      ...(input.tagAssociationWithdrawals ? { tagAssociationWithdrawals: input.tagAssociationWithdrawals } : {}),
      ...(input.tagAssociationRefreshes ? { tagAssociationRefreshes: input.tagAssociationRefreshes } : {}),
      ...(input.tagParentEvidence ? { tagParentEvidence: input.tagParentEvidence } : {}),
      ...(input.tagParentGaps ? { tagParentGaps: input.tagParentGaps } : {}),
      ...(input.tagParentAcknowledgements
        ? {
            tagParentAcknowledgements: acknowledgements.filter((entry) => tagParentCommandKeys.has(entry.command.key)),
          }
        : {}),
      ...(input.tagParentRefreshes ? { tagParentRefreshes: input.tagParentRefreshes } : {}),
      ...(parentPublicationOutcomes.length ? { tagParentPublicationOutcomes: parentPublicationOutcomes } : {}),
      ...(input.vocabularyRequirements ? { vocabularyRequirements: input.vocabularyRequirements } : {}),
      ...(genre
        ? {
            reviewedVocabulary: genre.vocabulary,
            currentBangumiGenreCandidateIds: genre.candidateIds,
            bangumiGenreOwnerKeys: genre.ownerKeys,
          }
        : {}),
      ...(gameGenre
        ? {
            currentBangumiGameGenreCandidateIds: gameGenre.candidateIds,
            bangumiGameGenreOwnerKeys: gameGenre.ownerKeys,
          }
        : {}),
    });
    trace?.complete(phase, started!);
    return manifest;
  };
  const sealIntent = (phase: 'validated-seal' | 'membership-seal' | 'final-seal', manifest: ShowcaseManifest) => {
    const started = trace?.start(phase);
    input.journal.sealIntent(manifest);
    trace?.complete(phase, started!);
  };
  progress.enter('manifest-validation');
  let manifest = buildManifest('initial-build', manifestAcknowledgements);

  const setupStarted = trace?.start('validation-setup');
  const omissions = [
    ...manifest.omissions.map((item) => ({ ...item, code: item.code })),
    ...recovered.omissions.map((item) => ({ ...item, code: 'legacy-candidate-not-exact' })),
  ].slice(0, showcaseLimits.omissions);
  if (!manifest.records.length && !manifest.vocabulary.length)
    omissions.push({ provider: 'bangumi', sourceKey: 'selected-family', code: 'source-read-missing' });
  // Acquisition limits and unsupported source metadata remain on result.gaps.
  // The manifest independently checks every selected identity and delivered assertion.
  for (const unresolved of result.unresolved.slice(0, showcaseLimits.omissions))
    omissions.push({ provider: 'bangumi', sourceKey: unresolved.holder, code: 'source-claim-withheld' });
  for (const gap of [...result.creditGaps, ...result.vndbCreditDiagnostics, ...result.characterDiagnostics]) {
    if (metadataOnlyPublicationGap(gap, input.plan, manifest)) continue;
    omissions.push({
      provider: gap.provider,
      sourceKey: ('endpoint' in gap ? gap.endpoint : undefined) ?? 'selected-family',
      code: 'source-claim-withheld',
    });
  }
  if (result.vndbCreditVocabularyUnavailable.length)
    omissions.push({ provider: 'vndb', sourceKey: 'selected-family', code: 'vocabulary-binding-missing' });
  for (const item of genre?.diagnostics ?? [])
    omissions.push({ provider: 'bangumi', sourceKey: item.sourceKey, code: 'source-claim-withheld' });
  for (const item of gameGenre?.diagnostics ?? [])
    if (item.code !== 'source-field-unsupported')
      omissions.push({ provider: 'bangumi', sourceKey: item.sourceKey, code: 'source-claim-withheld' });
  const assertionsFor = (selectedManifest: ShowcaseManifest) =>
    [
      ...selectedManifest.records.flatMap((record) => record.assertions.map((assertion) => ({ record, assertion }))),
      ...selectedManifest.vocabulary.flatMap((record) =>
        record.assertions.map((assertion) => ({
          record: {
            provider: record.provider,
            sourceAlias: record.sourceAlias,
            sourceKey: record.sourceKey,
            sourceUri: record.sourceUri,
            sourceRevision: 'unversioned',
            rawDigest: record.assertions[0]?.source.digest ?? '',
            semanticDigest: record.assertions[0]?.source.digest ?? '',
            converterRevision: record.assertions[0]?.source.converter_revision ?? '',
            kind: 'source-vocabulary' as const,
            subjectId: record.subjectId,
            nativeType: record.nativeType,
            readerRoute: null,
            assertions: record.assertions,
          },
          assertion,
        })),
      ),
    ].sort(
      (left, right) =>
        phase(left.record, left.assertion.property) - phase(right.record, right.assertion.property) ||
        left.assertion.candidateId.localeCompare(right.assertion.candidateId),
    );
  let assertions = assertionsFor(manifest);
  // Validation sees one reviewed listing per Subject/property before any acceptance or adoption.
  // Keep only rows the bounded manifest will validate, even when intervening reads evict the full page.
  const validationGroups = new Map<string, { selected: Set<string>; completeRows?: Map<string, CandidateRead> }>();
  for (const { record, assertion } of assertions) {
    if (!record.subjectId) continue;
    const key = groupKey(record.subjectId, assertion.property, relationSlot(assertion.statement, record.nativeType));
    let group = validationGroups.get(key);
    if (!group) {
      group = { selected: new Set() };
      validationGroups.set(key, group);
    }
    group.selected.add(assertion.candidateId);
  }
  const currentSubjectCache = new Map<string, ReviewedSubjectRead | null>();
  const validated = new Map<string, CandidateRead>();
  const unavailableParentAssertions = new Map<string, string>();
  const retainUnavailableParent = (assertion: ShowcaseAssertion) => {
    if (assertion.tagParentPath) unavailableParentAssertions.set(assertion.tagParentPath, assertion.candidateId);
  };
  const currentTagMembershipCandidateDigests = new Set<string>();
  const blockedSubjects = new Set<string>();
  const blockedCoverCandidates = new Set<string>();
  let vocabularyById = new Map(manifest.vocabulary.map((record) => [record.subjectId, record]));
  trace?.complete('validation-setup', setupStarted!);
  const bindingStarted = trace?.start('bindings');
  const validationReview = trace?.review(input.review) ?? input.review;
  const observedTagBindings = new Map<string, VndbTagRatingBinding>();
  for (const observation of manifest.tagWeightObservations)
    if (observation.responseDigest)
      for (const binding of observation.bindings)
        observedTagBindings.set(`${observation.workId}\0${binding.tagId}\0${binding.conceptId}`, binding);
  const currentTagBindings = new Set<string>();
  const currentMembershipBindings = new Set<string>();
  const currentTagBindingStates = new Map<string, CurrentEvidenceState>();
  const currentMembershipBindingStates = new Map<string, CurrentEvidenceState>();
  const bindingReadIds = new Set<string>();
  for (const binding of observedTagBindings.values()) {
    bindingReadIds.add(binding.conceptId);
    bindingReadIds.add(binding.schemeId);
  }
  for (const association of manifest.tagAssociations ?? []) {
    if (!association.conceptId || !association.schemeId) continue;
    bindingReadIds.add(association.conceptId);
    bindingReadIds.add(association.schemeId);
  }
  const readCurrentSubject = async (
    id: string,
    review: Pick<ShowcaseReviewPort, 'readReviewedSubject'> = input.review,
  ): Promise<ReviewedSubjectRead | null> => {
    if (currentSubjectCache.has(id)) return currentSubjectCache.get(id) ?? null;
    let read: ReviewedSubjectRead | null = null;
    try {
      read = await review.readReviewedSubject(id);
    } catch {
      read = null;
    }
    currentSubjectCache.set(id, read);
    return read;
  };
  const bindingReadIdsList = [...bindingReadIds];
  for (let offset = 0; offset < bindingReadIdsList.length; offset += 16)
    await Promise.all(
      bindingReadIdsList.slice(offset, offset + 16).map((id) => readCurrentSubject(id, validationReview)),
    );
  const currentBindingMatches = (
    binding: Pick<VndbTagRatingBinding, 'category' | 'tagId' | 'conceptUri' | 'schemeUri'> & {
      conceptId: string | null;
      schemeId: string | null;
    },
  ): CurrentEvidenceState => {
    if (!binding.conceptId || !binding.schemeId) return 'unavailable';
    const conceptRead = currentSubjectCache.get(binding.conceptId) ?? null;
    const schemeRead = currentSubjectCache.get(binding.schemeId) ?? null;
    if (!conceptRead || !schemeRead) return 'unavailable';
    const current = !!(
      conceptRead &&
      schemeRead &&
      subjectId(conceptRead) === binding.conceptId &&
      subjectType(conceptRead) === 'skos:Concept' &&
      binding.conceptUri === vndbPublicTagConceptUri(binding.category, binding.tagId) &&
      publicHasValue(conceptRead, 'schema:url', binding.conceptUri) &&
      publicHasValue(conceptRead, 'skos:inScheme', binding.schemeId) &&
      subjectId(schemeRead) === binding.schemeId &&
      subjectType(schemeRead) === 'skos:ConceptScheme' &&
      binding.schemeUri === vndbPublicTagScheme(binding.category) &&
      publicHasValue(schemeRead, 'schema:url', binding.schemeUri)
    );
    return current ? 'current' : 'retired';
  };
  for (const [key, binding] of observedTagBindings) {
    const state = currentBindingMatches(binding);
    currentTagBindingStates.set(key, state);
    if (state === 'current') currentTagBindings.add(key);
  }
  for (const association of manifest.tagAssociations ?? []) {
    const state = association.releaseDigest === bundledDigest ? currentBindingMatches(association) : 'retired';
    currentMembershipBindingStates.set(tagAssociationKey(association), state);
    if (state === 'current') currentMembershipBindings.add(tagAssociationKey(association));
  }
  trace?.complete('bindings', bindingStarted!);
  trace?.assertions('started', 0, assertions.length);
  for (const record of manifest.records) {
    if (!record.subjectId || recordHasSourceIdentity(record)) continue;
    blockedSubjects.add(record.subjectId);
    omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'source-uri-not-current' });
  }
  for (const record of manifest.vocabulary) {
    const sourceUri = record.sourceUri;
    const sourceParentEndpoint =
      record.provenance === 'source-parent-binding' &&
      record.sourceAlias === input.aliases.vndb &&
      (record.nativeType === 'skos:ConceptScheme'
        ? (manifest.tagParentEvidence ?? []).some(
            (binding) => binding.schemeId === record.subjectId && binding.schemeUri === sourceUri,
          ) ||
          (manifest.tagParentRefreshes ?? []).some(
            (refresh) => refresh.schemeId === record.subjectId && refresh.schemeUri === sourceUri,
          )
        : (manifest.tagParentEvidence ?? []).some(
            (binding) =>
              binding.schemeId === record.schemeId &&
              binding.schemeUri === record.schemeUri &&
              ((binding.childId === record.subjectId && binding.childUri === sourceUri) ||
                (binding.parentId === record.subjectId && binding.parentUri === sourceUri)),
          ) ||
          (manifest.tagParentRefreshes ?? []).some(
            (refresh) =>
              refresh.schemeId === record.schemeId &&
              refresh.schemeUri === record.schemeUri &&
              refresh.childId === record.subjectId &&
              refresh.childUri === sourceUri,
          ));
    const sourceAssertion = record.assertions.find(
      (assertion) =>
        assertion.property === 'schema:url' &&
        assertion.statement.value.type === 'value' &&
        assertion.statement.value.content === sourceUri &&
        !!sourceUri &&
        assertion.citations.includes(sourceUri),
    );
    const reviewedSourceAssertion =
      record.provenance === 'reviewed-catalogue' &&
      (record.nativeType === 'skos:ConceptScheme'
        ? record.assertions.some(
            (assertion) =>
              assertion.property === 'schema:sameAs' &&
              assertion.statement.value.type === 'value' &&
              assertion.statement.value.content === record.schemeUri,
          )
        : record.assertions.some((assertion) => assertion.citations.includes(record.sourceUri!)));
    if (
      (!sourceAssertion && !reviewedSourceAssertion && !sourceParentEndpoint) ||
      (record.nativeType === 'skos:Concept' &&
        (!record.schemeId ||
          !vocabularyById.has(record.schemeId) ||
          record.schemeId === record.subjectId ||
          (!sourceParentEndpoint &&
            !record.assertions.some(
              (assertion) =>
                assertion.property === 'skos:inScheme' &&
                assertion.statement.value.type === 'value' &&
                assertion.statement.value.content === record.schemeId,
            ))))
    ) {
      blockedSubjects.add(record.subjectId);
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'vocabulary-binding-missing' });
    }
  }

  const milestones = [25, 50, 75] as const;
  let nextMilestone = 0;
  for (let completed = 0; completed < assertions.length; completed += 1) {
    if (trace) {
      while (
        nextMilestone < milestones.length &&
        completed >= Math.ceil((milestones[nextMilestone]! * assertions.length) / 100)
      ) {
        trace.assertions(milestones[nextMilestone]!, completed, assertions.length);
        nextMilestone += 1;
      }
    }
    const { record, assertion } = assertions[completed]!;
    const id = record.subjectId;
    if (!id || !recordSource(record, assertion)) continue;
    let currentMembership = false;
    let current = currentSubjectCache.get(id);
    if (current === undefined) {
      try {
        current = await validationReview.readReviewedSubject(id);
      } catch {
        current = null;
      }
      currentSubjectCache.set(id, current);
    }
    if (!current || !currentSourceRead(current, record)) {
      if (!current) retainUnavailableParent(assertion);
      omissions.push({
        provider: record.provider,
        sourceKey: record.sourceKey,
        code: 'current-source-identity-mismatch',
      });
      continue;
    }
    if (blockedSubjects.has(id)) continue;
    if (sourceTagWeight(assertion.statement)) {
      const tagId = sourceTagId(assertion.statement);
      const content = assertion.statement.value.type === 'value' ? assertion.statement.value.content : null;
      const bindingKey = tagId && typeof content === 'string' ? `${record.sourceKey}\0${tagId}\0${content}` : '';
      const bindingState = currentTagBindingStates.get(bindingKey);
      if (!tagId || typeof content !== 'string' || !currentTagBindings.has(bindingKey)) {
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: bindingState === 'unavailable' ? 'public-view-unavailable' : 'vocabulary-binding-missing',
        });
        continue;
      }
    }
    if (vndbTagMembership(record, assertion)) {
      const association = tagAssociationFor(record, assertion, manifest.tagAssociations ?? []);
      const content = assertion.statement.value.type === 'value' ? assertion.statement.value.content : null;
      if (
        !association ||
        !association.conceptId ||
        !association.schemeId ||
        association.releaseDigest !== bundledDigest ||
        content !== association.conceptId ||
        !tagAssociationStatementMatches(association, assertion.statement) ||
        !currentMembershipBindings.has(tagAssociationKey(association))
      ) {
        const bindingState = association
          ? currentMembershipBindingStates.get(tagAssociationKey(association))
          : undefined;
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: bindingState === 'unavailable' ? 'public-view-unavailable' : 'vocabulary-binding-missing',
        });
        continue;
      }
      currentMembership = true;
    }
    if (assertion.graphTarget) {
      if (assertion.graphTarget.factsFence) {
        const state = await showcaseFranchiseFence(validationReview, record.sourceAlias, [
          record.sourceKey,
          assertion.graphTarget.sourceKey,
        ]);
        if (state !== 'open') {
          omissions.push({
            provider: record.provider,
            sourceKey: record.sourceKey,
            code: state === 'fenced' ? 'graph-source-facts-fenced' : 'graph-source-facts-unavailable',
          });
          continue;
        }
      }
      const target = manifest.records.find(
        (candidate) =>
          candidate.provider === assertion.graphTarget!.provider &&
          candidate.sourceKey === assertion.graphTarget!.sourceKey,
      );
      const targetId = assertion.graphTarget.subjectId;
      let targetCurrent = currentSubjectCache.get(targetId);
      if (targetCurrent === undefined) {
        try {
          targetCurrent = await validationReview.readReviewedSubject(targetId);
        } catch {
          targetCurrent = null;
        }
        currentSubjectCache.set(targetId, targetCurrent);
      }
      if (
        !target ||
        target.subjectId !== targetId ||
        target.nativeType !== assertion.graphTarget.nativeType ||
        !recordHasSourceIdentity(target) ||
        blockedSubjects.has(targetId) ||
        !targetCurrent ||
        !currentSourceRead(targetCurrent, target)
      ) {
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: 'graph-endpoint-current-read-unavailable',
        });
        continue;
      }
    }
    if (assertion.property === 'schema:image') {
      const outcome = admittedCoverMedia(input.plan, mediaOutcomes, record, assertion);
      if (!outcome) {
        omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'cover-source-unavailable' });
        blockedCoverCandidates.add(assertion.candidateId);
        continue;
      }
      const state = await currentCoverFence(validationReview, outcome);
      if (state !== 'open') {
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: state === 'fenced' ? 'cover-fenced' : 'cover-fence-unavailable',
        });
        blockedCoverCandidates.add(assertion.candidateId);
        continue;
      }
    } else if (proseOrImage(assertion.property) && !admittedTextRights(record, assertion)) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'content-rights-not-admitted' });
      continue;
    }
    if (
      !assertion.citations.length ||
      assertion.citations.some((uri) => {
        try {
          const parsed = new URL(uri);
          if (parsed.protocol !== 'https:') return true;
          const host = parsed.hostname.toLowerCase();
          const exactVocabularySource =
            record.kind === 'source-vocabulary' &&
            input.vocabularyRequirements?.some(
              (requirement) =>
                requirement.provider === record.provider &&
                requirement.sourceKey === record.sourceKey &&
                requirement.sourceUri === uri,
            );
          return exactVocabularySource
            ? false
            : record.provider === 'bangumi'
              ? host !== 'bgm.tv' &&
                host !== 'bangumi.tv' &&
                host !== 'www.bgm.tv' &&
                host !== 'www.bangumi.tv' &&
                !(
                  record.kind === 'person' &&
                  assertion.property === 'wdt:P106' &&
                  sourceCitationMatchesRecord(record, assertion.property, uri)
                ) &&
                !(assertion.property === 'schema:image' && host === 'lain.bgm.tv') &&
                !sourceVocabularyCitation(record, uri)
              : host !== 'vndb.org' &&
                !host.endsWith('.vndb.org') &&
                !vndbParentDictionaryCitation(record, assertion, uri);
        } catch {
          return true;
        }
      })
    ) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'source-uri-not-current' });
      continue;
    }
    if (
      record.kind !== 'source-vocabulary' &&
      assertion.source.digest === record.semanticDigest &&
      record.sourceUri &&
      !assertion.citations.some((citation) => sourceCitationMatchesRecord(record, assertion.property, citation))
    ) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'source-uri-not-current' });
      continue;
    }
    let candidate: CandidateRead | undefined;
    try {
      const slot = relationSlot(assertion.statement, record.nativeType);
      const group = validationGroups.get(groupKey(id, assertion.property, slot))!;
      candidate = group.completeRows?.get(assertion.candidateId);
      if (!candidate) {
        // A missing row, partial listing, or failed read keeps the ordinary lookup and retry behavior.
        delete group.completeRows;
        const page = await candidatePage(
          { review: validationReview, id, property: assertion.property, slot, journal: input.journal },
          pageCache,
          trace,
        );
        candidate = page.candidates.find((entry) => entry.id === assertion.candidateId);
        if (!candidate && !page.complete) retainUnavailableParent(assertion);
        if (page.complete && group.selected.size > 1) {
          const rows = new Map<string, CandidateRead>();
          for (const entry of page.candidates) if (group.selected.has(entry.id)) rows.set(entry.id, entry);
          group.completeRows = rows;
        }
      }
    } catch {
      retainUnavailableParent(assertion);
      omissions.push({
        provider: record.provider,
        sourceKey: record.sourceKey,
        code: 'candidate-current-read-unavailable',
      });
      continue;
    }
    if (
      !candidate ||
      !showcaseSourceMatches(candidate.source, assertion.source) ||
      !showcaseStatementMatches(candidate.statement, assertion.statement) ||
      showcaseDigest({ source: candidate.source, statement: assertion.statement }) !== assertion.candidateDigest
    ) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'candidate-digest-changed' });
      continue;
    }
    validated.set(assertion.candidateId, candidate);
    if (currentMembership) currentTagMembershipCandidateDigests.add(assertion.candidateDigest);
  }
  if (trace) {
    if (assertions.length)
      for (const milestone of milestones.slice(nextMilestone))
        trace.assertions(milestone, assertions.length, assertions.length);
    trace.assertions('completed', assertions.length, assertions.length);
  }
  validationGroups.clear();
  manifestAcknowledgements = manifestAcknowledgements.filter(
    (acknowledgement) => !acknowledgement.candidateId || validated.has(acknowledgement.candidateId),
  );
  manifest = buildManifest('validated-build', manifestAcknowledgements);
  sealIntent('validated-seal', manifest);
  const initialIntentDigest = manifest.digest;
  for (const omission of manifest.omissions) omissions.push({ ...omission, code: omission.code });
  assertions = assertionsFor(manifest);
  vocabularyById = new Map(manifest.vocabulary.map((record) => [record.subjectId, record]));
  for (const record of manifest.records)
    if (!record.subjectId || !recordHasSourceIdentity(record))
      if (record.subjectId) blockedSubjects.add(record.subjectId);

  progress.enter('acceptance');
  const blockedTagSubjects = new Set<string>();
  const tagFenceWorkIds = [
    ...new Set([
      ...manifest.tagWeightRefreshes,
      ...(manifest.tagAssociationRefreshes ?? []),
      ...(manifest.tagAssociationWithdrawals ?? []).map((item) => item.workId),
    ]),
  ];
  for (const workId of tagFenceWorkIds) {
    const record = manifest.records.find((item) => item.provider === 'vndb' && item.sourceKey === workId);
    if (!record?.subjectId) continue;
    const state = await currentFactsFence(input.review, input.aliases.vndb, workId);
    const code =
      state === 'open' ? undefined : state === 'fenced' ? 'tag-weight-fenced' : 'tag-weight-fence-unavailable';
    if (code) {
      blockedTagSubjects.add(record.subjectId);
      omissions.push({ provider: 'vndb', sourceKey: workId, code });
    }
  }
  // Acceptance is per candidate. Retain unresolved intent for replay while allowing accepted siblings
  // to form a complete selection under the current adoption head.
  const withheldAcceptanceCandidates = new Set<string>();
  const withholdAcceptance = (record: ShowcaseRecord, candidateId: string, code: string, output = omissions) => {
    withheldAcceptanceCandidates.add(candidateId);
    output.push({ provider: record.provider, sourceKey: record.sourceKey, code });
  };
  const refreshAcceptancePrerequisites = async (
    record: ShowcaseRecord,
    assertion: ShowcaseAssertion,
  ): Promise<string | null> => {
    const current = await input.review.readReviewedSubject(record.subjectId!);
    currentSubjectCache.set(record.subjectId!, current);
    if (!recordSource(record, assertion) || !currentSourceRead(current, record))
      return 'current-source-identity-mismatch';
    if (!input.review.fence) return 'source-claim-withheld';
    const fence = await input.review.fence({
      source: assertion.source.source,
      externalId: assertion.source.external_id,
      fieldGroup: assertion.source.field_group,
    });
    if (fence.fenced || fence.securityRevision !== null) return 'source-claim-withheld';
    if (assertion.property === 'schema:image') {
      const outcome = admittedCoverMedia(input.plan, mediaOutcomes, record, assertion);
      const state = outcome ? await currentCoverFence(input.review, outcome) : 'unavailable';
      if (state !== 'open') return state === 'fenced' ? 'cover-fenced' : 'cover-fence-unavailable';
    }
    if (assertion.graphTarget) {
      const target = manifest.records.find(
        (entry) =>
          entry.provider === assertion.graphTarget!.provider && entry.sourceKey === assertion.graphTarget!.sourceKey,
      );
      if (
        !target ||
        target.subjectId !== assertion.graphTarget.subjectId ||
        target.nativeType !== assertion.graphTarget.nativeType ||
        !recordHasSourceIdentity(target) ||
        blockedSubjects.has(target.subjectId) ||
        !currentSourceRead(await input.review.readReviewedSubject(target.subjectId), target)
      )
        return 'graph-endpoint-current-read-unavailable';
      if (assertion.graphTarget.factsFence) {
        const state = await showcaseFranchiseFence(input.review, record.sourceAlias, [
          record.sourceKey,
          assertion.graphTarget.sourceKey,
        ]);
        if (state !== 'open')
          return state === 'fenced' ? 'graph-source-facts-fenced' : 'graph-source-facts-unavailable';
      }
    }
    const value = assertion.statement.value;
    const tagId = sourceTagId(assertion.statement);
    const association = vndbTagMembership(record, assertion)
      ? tagAssociationFor(record, assertion, manifest.tagAssociations ?? [])
      : undefined;
    const binding = sourceTagWeight(assertion.statement)
      ? observedTagBindings.get(`${record.sourceKey}\0${tagId}\0${value.type === 'value' ? value.content : ''}`)
      : association;
    if (binding) {
      if (!binding.conceptId || !binding.schemeId) return 'vocabulary-binding-missing';
      for (const id of [binding.conceptId, binding.schemeId]) {
        currentSubjectCache.delete(id);
        await readCurrentSubject(id);
      }
      const state = currentBindingMatches(binding);
      const key = `${record.sourceKey}\0${binding.tagId}\0${binding.conceptId}`;
      if (sourceTagWeight(assertion.statement)) currentTagBindingStates.set(key, state);
      else if (association) currentMembershipBindingStates.set(tagAssociationKey(association), state);
      if (state !== 'current')
        return state === 'unavailable' ? 'public-view-unavailable' : 'vocabulary-binding-not-current';
    }
    return null;
  };
  // Three sends at most per candidate and invocation. A known stale response permits a new body;
  // an unknown delivery must settle its original sealed body/key before that decision is possible.
  const acceptAssertion = async (
    record: ShowcaseRecord,
    assertion: ShowcaseAssertion,
    refreshDependencies?: () => Promise<string | null>,
  ): Promise<string | null> => {
    const id = record.subjectId!;
    const slot = relationSlot(assertion.statement, record.nativeType);
    const listingKey = groupKey(id, assertion.property, slot);
    const key = actionKey('accept', assertion.candidateId, assertion.candidateDigest);
    let candidate = validated.get(assertion.candidateId)!;
    const original = input.journal.action(key);
    let refresh = original?.state === 'refused' && staleReviewHead(original.error_code);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (refresh) {
        pageCache.delete(listingKey);
        let page: CandidatePage;
        try {
          page = await candidatePage(
            { review: input.review, id, property: assertion.property, slot, journal: input.journal },
            pageCache,
          );
        } catch {
          return 'candidate-current-read-unavailable';
        }
        const current = page.candidates.find((entry) => entry.id === assertion.candidateId);
        if (!current && !page.complete) return 'candidate-page-bounded';
        if (
          !current ||
          !showcaseSourceMatches(current.source, assertion.source) ||
          !showcaseStatementMatches(current.statement, assertion.statement) ||
          showcaseDigest({ source: current.source, statement: assertion.statement }) !== assertion.candidateDigest
        )
          return 'candidate-digest-changed';
        candidate = current;
        validated.set(assertion.candidateId, candidate);
        try {
          const code = (await refreshAcceptancePrerequisites(record, assertion)) ?? (await refreshDependencies?.());
          if (code) return code;
        } catch {
          return 'acceptance-current-read-unavailable';
        }
      }
      const prior = input.journal.action(key);
      const unknown =
        prior?.state === 'prepared' || (prior?.state === 'refused' && !prior.error_code?.startsWith('review-http-4'));
      if (candidate.decision === 'rejected') return 'candidate-currently-rejected';
      if (candidate.decision === 'accepted' && !unknown) return null;
      const body = { context: GLOBAL_CONTEXT, expected_head: candidate.head ?? null };
      try {
        const sent = await sendSealedShowcaseAction({
          journal: input.journal,
          action: key,
          body,
          refusalDisposition: (code) =>
            staleReviewHead(code) ? 'stale' : permanentReviewRefusal(code) ? 'refused' : 'retry',
          send: (sealedBody, sealedKey) =>
            input.review.acceptReviewedCandidate(id, assertion.candidateId, sealedBody as typeof body, sealedKey),
        });
        if (sent.status === 'acknowledged') return null;
        pageCache.delete(listingKey);
        if (sent.status === 'sent') return null;
        if (sent.status === 'refused') return sent.code;
        // Do not resend a known-refused request when the current native head has not advanced.
        if (refresh && prior?.state === 'refused' && prior.body_digest === showcaseDigest(body)) return sent.code;
        refresh = true;
      } catch (error) {
        const code = errorCode(error);
        if (code.startsWith('review-http-4')) input.journal.refuseAction(key, code);
        return code;
      }
    }
    return 'candidate-acceptance-recovery-bound';
  };
  for (const { record, assertion } of assertions) {
    const id = record.subjectId;
    if (
      !id ||
      !validated.has(assertion.candidateId) ||
      assertion.tagParentPath !== undefined ||
      vndbTagMembership(record, assertion) ||
      (assertion.property === 'schema:genre' && blockedTagSubjects.has(id)) ||
      withheldAcceptanceCandidates.has(assertion.candidateId) ||
      blockedCoverCandidates.has(assertion.candidateId)
    )
      continue;
    if (assertion.property === 'schema:image') {
      const outcome = admittedCoverMedia(input.plan, mediaOutcomes, record, assertion);
      const state = outcome ? await currentCoverFence(input.review, outcome) : 'unavailable';
      if (state !== 'open') {
        blockedCoverCandidates.add(assertion.candidateId);
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: state === 'fenced' ? 'cover-fenced' : 'cover-fence-unavailable',
        });
        continue;
      }
    }
    if (
      record.provider === 'vndb' &&
      assertion.property === 'schema:genre' &&
      manifest.tagWeightRefreshes.includes(record.sourceKey)
    ) {
      const state = await currentFactsFence(input.review, input.aliases.vndb, record.sourceKey);
      if (state !== 'open') {
        blockedTagSubjects.add(id);
        omissions.push({
          provider: 'vndb',
          sourceKey: record.sourceKey,
          code: state === 'fenced' ? 'tag-weight-fenced' : 'tag-weight-fence-unavailable',
        });
        continue;
      }
    }
    const code = await acceptAssertion(record, assertion);
    if (code) withholdAcceptance(record, assertion.candidateId, code);
  }

  progress.enter('tag-parent-publication');
  type AdoptionGroup = { record: ShowcaseRecord; property: string; slot?: ShowcaseRelationSlot; ids: Set<string> };
  const grouped = new Map<string, AdoptionGroup>();
  for (const { record, assertion } of assertions) {
    const id = record.subjectId;
    if (
      !id ||
      !validated.has(assertion.candidateId) ||
      (assertion.property === 'schema:genre' && blockedTagSubjects.has(id)) ||
      withheldAcceptanceCandidates.has(assertion.candidateId) ||
      blockedCoverCandidates.has(assertion.candidateId)
    )
      continue;
    const slot = relationSlot(assertion.statement, record.nativeType);
    const key = groupKey(id, assertion.property, slot);
    const group = grouped.get(key) ?? {
      record,
      property: assertion.property,
      ...(slot ? { slot } : {}),
      ids: new Set<string>(),
    };
    group.ids.add(assertion.candidateId);
    grouped.set(key, group);
  }
  // A removed source tag is absent from the new manifest. Its sealed original
  // proposal still identifies the former target, including independently cited
  // candidate variants. The current native slot decides whether anything remains
  // selected and prevents this refresh from changing other producers' candidates.
  const addPriorTagSlots = (workIds: readonly string[]) => {
    const records = new Map(
      manifest.records.flatMap((record) =>
        record.provider === 'vndb' &&
        record.sourceAlias === input.aliases.vndb &&
        record.kind === 'work' &&
        workIds.includes(record.sourceKey)
          ? [[record.sourceKey, record] as const]
          : [],
      ),
    );
    for (const { command } of acknowledgements) {
      if (
        command.op !== 'propose' ||
        command.statement.property.id !== 'schema:genre' ||
        command.source.source !== input.aliases.vndb
      )
        continue;
      const record = records.get(command.source.external_id);
      if (!record?.subjectId || command.subject !== record.subjectId) continue;
      if (
        !tagAssociationPath(record, command.source, command.statement) &&
        !(sourceTagWeight(command.statement) && sourceTagId(command.statement))
      )
        continue;
      const slot = relationSlot(command.statement);
      if (!slot) continue;
      const key = groupKey(record.subjectId, 'schema:genre', slot);
      if (!grouped.has(key)) grouped.set(key, { record, property: 'schema:genre', slot, ids: new Set<string>() });
    }
  };
  addPriorTagSlots([...manifest.tagWeightRefreshes, ...(manifest.tagAssociationRefreshes ?? [])]);

  const publicSubjects = new Map<string, Promise<ReviewedSubjectRead | null>>();
  let finalPublicReadback = false;
  const publicVocabularyEvidenceCache = new Map<string, Promise<CurrentEvidenceState>>();
  const dependencyEvidenceByCandidate = new Map<string, CurrentEvidenceState>();
  const publicRead = (id: string): Promise<ReviewedSubjectRead | null> => {
    const cached = publicSubjects.get(id);
    if (cached) return cached;
    const pending = (async () => {
      const signal = finalPublicReadback ? AbortSignal.timeout(MAX_IMPORT_DEADLINE_MS) : undefined;
      try {
        return await input.publicClient.readSubject(
          id,
          signal,
          vocabularyById.has(id) ? 'after-create' : 'after-adoption',
        );
      } catch (error) {
        // An ordinary 503 has no projection retry. Observe once more within the same final read budget.
        if (
          signal &&
          !signal.aborted &&
          error instanceof ImportTransportError &&
          error.status === 503 &&
          error.type !== SUBJECT_NOT_READY_TYPE
        )
          return input.publicClient.readSubject(id, signal).catch(() => null);
        return null;
      }
    })();
    publicSubjects.set(id, pending);
    return pending;
  };
  const publicVocabularyEvidence = (dependency: ShowcaseVocabularyRecord): Promise<CurrentEvidenceState> => {
    const cached = publicVocabularyEvidenceCache.get(dependency.subjectId);
    if (cached) return cached;
    const pending = (async (): Promise<CurrentEvidenceState> => {
      const read = await publicRead(dependency.subjectId);
      if (!read) return 'unavailable';
      const current =
        subjectId(read) === dependency.subjectId &&
        subjectType(read) === dependency.nativeType &&
        !!dependency.sourceUri &&
        publicVocabularySourceEvidence(read, dependency) &&
        (dependency.nativeType !== 'skos:Concept' ||
          (!!dependency.schemeId && publicHasValue(read, 'skos:inScheme', dependency.schemeId)));
      return current ? 'current' : 'retired';
    })();
    publicVocabularyEvidenceCache.set(dependency.subjectId, pending);
    return pending;
  };

  const parentEvidence = manifest.tagParentEvidence ?? [];
  const adoptionSnapshots = new Map<string, AdoptionSnapshot | null>();
  const parentOutcomeByPath = new Map(
    (manifest.tagParentPublications ?? []).map((publication) => [publication.path, publication]),
  );
  const parentCandidateIds = new Set<string>();
  const blockedMembershipCandidateIds = new Set<string>();
  const parentGroups = new Map<
    string,
    {
      record: ShowcaseRecord;
      refresh: boolean;
      edges: { binding: ShowcaseTagParentBinding; assertion: ShowcaseAssertion }[];
    }
  >();
  const tagParentRefreshIds = new Set((manifest.tagParentRefreshes ?? []).map((refresh) => refresh.childId));
  const vocabularyAsRecord = (record: ShowcaseVocabularyRecord): ShowcaseRecord => ({
    provider: record.provider,
    sourceAlias: record.sourceAlias,
    sourceKey: record.sourceKey,
    sourceUri: record.sourceUri,
    sourceRevision: 'unversioned',
    rawDigest: '',
    semanticDigest: '',
    converterRevision: 'vndb-public-tag-vocabulary@1',
    kind: 'source-vocabulary',
    subjectId: record.subjectId,
    nativeType: record.nativeType,
    readerRoute: null,
    assertions: record.assertions,
  });
  const parentGroupFor = (childId: string, record?: ShowcaseRecord) => {
    const prior = parentGroups.get(childId);
    if (prior) {
      prior.refresh ||= tagParentRefreshIds.has(childId);
      return prior;
    }
    const vocabulary = vocabularyById.get(childId);
    const selectedRecord = record ?? (vocabulary ? vocabularyAsRecord(vocabulary) : undefined);
    if (!selectedRecord) return undefined;
    const group: {
      record: ShowcaseRecord;
      refresh: boolean;
      edges: { binding: ShowcaseTagParentBinding; assertion: ShowcaseAssertion }[];
    } = { record: selectedRecord, refresh: tagParentRefreshIds.has(childId), edges: [] };
    parentGroups.set(childId, group);
    return group;
  };
  for (const refresh of manifest.tagParentRefreshes ?? []) parentGroupFor(refresh.childId);
  const parentAssertions = assertions.filter(({ assertion }) => assertion.tagParentPath !== undefined);
  for (const { record, assertion } of parentAssertions) {
    parentCandidateIds.add(assertion.candidateId);
    const binding = tagParentBindingFor(assertion, parentEvidence);
    if (!binding) continue;
    parentGroupFor(binding.childId, record)?.edges.push({ binding, assertion });
  }
  const parentBindingEvidence = async (binding: ShowcaseTagParentBinding): Promise<CurrentEvidenceState> => {
    const child = vocabularyById.get(binding.childId);
    const parent = vocabularyById.get(binding.parentId);
    const scheme = vocabularyById.get(binding.schemeId);
    if (
      !child ||
      !parent ||
      !scheme ||
      child.nativeType !== 'skos:Concept' ||
      parent.nativeType !== 'skos:Concept' ||
      scheme.nativeType !== 'skos:ConceptScheme' ||
      child.schemeId !== binding.schemeId ||
      parent.schemeId !== binding.schemeId ||
      child.sourceUri !== binding.childUri ||
      parent.sourceUri !== binding.parentUri ||
      scheme.sourceUri !== binding.schemeUri
    )
      return 'retired';
    const [childRead, parentRead, schemeRead] = await Promise.all([
      publicRead(binding.childId),
      publicRead(binding.parentId),
      publicRead(binding.schemeId),
    ]);
    if (!childRead || !parentRead || !schemeRead) return 'unavailable';
    const current = !!(
      childRead &&
      parentRead &&
      schemeRead &&
      subjectId(childRead) === binding.childId &&
      subjectType(childRead) === 'skos:Concept' &&
      subjectId(parentRead) === binding.parentId &&
      subjectType(parentRead) === 'skos:Concept' &&
      subjectId(schemeRead) === binding.schemeId &&
      subjectType(schemeRead) === 'skos:ConceptScheme' &&
      publicHasValue(childRead, 'schema:url', binding.childUri) &&
      publicHasValue(childRead, 'skos:inScheme', binding.schemeId) &&
      publicHasValue(parentRead, 'schema:url', binding.parentUri) &&
      publicHasValue(parentRead, 'skos:inScheme', binding.schemeId) &&
      publicHasValue(schemeRead, 'schema:url', binding.schemeUri)
    );
    return current ? 'current' : 'retired';
  };
  const parentStatementCurrent = async (
    binding: ShowcaseTagParentBinding,
    assertion: ShowcaseAssertion,
  ): Promise<CurrentEvidenceState> => {
    const bindingState = await parentBindingEvidence(binding);
    if (bindingState !== 'current') return bindingState;
    const child = await publicRead(binding.childId);
    if (!child) return 'unavailable';
    return publicStatements(child, 'skos:broader').some((row) => statementOnPublicRead(row, assertion.statement))
      ? 'current'
      : 'retired';
  };
  const parentRefreshEvidence = async (refresh: ShowcaseTagParentRefresh): Promise<CurrentEvidenceState> => {
    const child = vocabularyById.get(refresh.childId);
    const scheme = vocabularyById.get(refresh.schemeId);
    if (
      !child ||
      !scheme ||
      child.nativeType !== 'skos:Concept' ||
      scheme.nativeType !== 'skos:ConceptScheme' ||
      child.schemeId !== refresh.schemeId ||
      child.sourceUri !== refresh.childUri ||
      scheme.sourceUri !== refresh.schemeUri
    )
      return 'retired';
    const [childRead, schemeRead] = await Promise.all([publicRead(refresh.childId), publicRead(refresh.schemeId)]);
    if (!childRead || !schemeRead) return 'unavailable';
    const current = !!(
      childRead &&
      schemeRead &&
      subjectId(childRead) === refresh.childId &&
      subjectType(childRead) === 'skos:Concept' &&
      subjectId(schemeRead) === refresh.schemeId &&
      subjectType(schemeRead) === 'skos:ConceptScheme' &&
      publicHasValue(childRead, 'schema:url', refresh.childUri) &&
      publicHasValue(childRead, 'skos:inScheme', refresh.schemeId) &&
      publicHasValue(schemeRead, 'schema:url', refresh.schemeUri)
    );
    return current ? 'current' : 'retired';
  };
  const setParentOutcome = (
    binding: ShowcaseTagParentBinding,
    status: ShowcaseTagParentPublication['status'],
    candidateId?: string,
    reason?: string,
  ) => {
    const prior = parentOutcomeByPath.get(binding.path);
    parentOutcomeByPath.set(binding.path, {
      path: binding.path,
      childId: binding.childId,
      parentId: binding.parentId,
      schemeId: binding.schemeId,
      status,
      ...((candidateId ?? prior?.candidateId) ? { candidateId: candidateId ?? prior!.candidateId } : {}),
      ...(reason ? { reason } : {}),
      ...(prior?.rights ? { rights: prior.rights } : {}),
    });
  };
  const parentAccepted = new Set<string>();
  const unavailableParentCandidateIds = new Set<string>();
  const unavailableParentPaths = new Set<string>();
  const withheldParentTags = new Set<string>();
  for (const binding of parentEvidence) {
    const edge = parentAssertions.find(({ assertion }) => assertion.tagParentPath === binding.path);
    const candidate = edge ? validated.get(edge.assertion.candidateId) : undefined;
    if (!edge || !candidate) {
      // The rebuilt manifest omits unverifiable proposals. Preserve uncertainty for their exact retained selections.
      const unavailable = unavailableParentAssertions.get(binding.path);
      if (unavailable) {
        unavailableParentCandidateIds.add(unavailable);
        unavailableParentPaths.add(binding.path);
      }
      setParentOutcome(binding, 'withheld', unavailable, 'exact parent candidate is unavailable');
      continue;
    }
    const fence = input.review.fence ? await showcaseTagParentSourceFence(input.review.fence, binding) : 'unavailable';
    if (fence !== 'open') {
      setParentOutcome(binding, 'withheld', edge.assertion.candidateId, `source-${fence}`);
      omissions.push({ provider: 'vndb', sourceKey: binding.path, code: 'source-claim-withheld' });
      continue;
    }
    const bindingState = await parentBindingEvidence(binding);
    if (bindingState !== 'current') {
      setParentOutcome(
        binding,
        'withheld',
        edge.assertion.candidateId,
        bindingState === 'unavailable'
          ? 'current child, parent or Scheme read is unavailable'
          : 'current child, parent or Scheme binding is retired',
      );
      if (bindingState === 'unavailable') {
        unavailableParentCandidateIds.add(edge.assertion.candidateId);
        unavailableParentPaths.add(binding.path);
      } else {
        withheldParentTags.add(binding.child);
      }
      omissions.push({
        provider: 'vndb',
        sourceKey: binding.path,
        code: bindingState === 'unavailable' ? 'public-view-unavailable' : 'vocabulary-binding-not-current',
      });
      continue;
    }
    if (candidate.decision === 'rejected') {
      setParentOutcome(binding, 'withheld', edge.assertion.candidateId, 'parent candidate is rejected');
      omissions.push({ provider: 'vndb', sourceKey: binding.path, code: 'candidate-currently-rejected' });
      continue;
    }
    const code = await acceptAssertion(edge.record, edge.assertion, async () => {
      const fence = input.review.fence
        ? await showcaseTagParentSourceFence(input.review.fence, binding)
        : 'unavailable';
      if (fence !== 'open') return 'source-claim-withheld';
      for (const id of [binding.childId, binding.parentId, binding.schemeId]) publicSubjects.delete(id);
      const state = await parentBindingEvidence(binding);
      if (state === 'unavailable') {
        unavailableParentCandidateIds.add(edge.assertion.candidateId);
        unavailableParentPaths.add(binding.path);
      }
      return state === 'current'
        ? null
        : state === 'unavailable'
          ? 'public-view-unavailable'
          : 'vocabulary-binding-not-current';
    });
    if (code) {
      omissions.push({ provider: 'vndb', sourceKey: binding.path, code });
      setParentOutcome(binding, 'withheld', edge.assertion.candidateId, code);
      continue;
    }
    parentAccepted.add(edge.assertion.candidateId);
  }
  const parentRefreshByChild = new Map(
    (manifest.tagParentRefreshes ?? []).map((refresh) => [refresh.childId, refresh]),
  );
  for (const [childId, group] of parentGroups) {
    const refresh = parentRefreshByChild.get(childId);
    const adoptionKey = groupKey(childId, 'skos:broader');
    let currentEdges: typeof group.edges = [];
    let observeParent = false;
    const adopted = await sendDurableAdopt({
      journal: input.journal,
      review: input.review,
      subjectId: childId,
      intent: manifest.digest,
      property: 'skos:broader',
      plan: async (recheck) => {
        currentEdges = [];
        observeParent = false;
        adoptionSnapshots.delete(adoptionKey);
        pageCache.delete(adoptionKey);
        publicSubjects.delete(childId);
        publicVocabularyEvidenceCache.delete(childId);
        if (recheck) {
          publicSubjects.clear();
          publicVocabularyEvidenceCache.clear();
        }
        if (group.refresh && refresh) {
          const refreshState = await parentRefreshEvidence(refresh);
          if (refreshState === 'unavailable') {
            for (const { binding, assertion } of group.edges) {
              setParentOutcome(
                binding,
                'withheld',
                assertion.candidateId,
                'current parent refresh read is unavailable',
              );
              unavailableParentCandidateIds.add(assertion.candidateId);
              unavailableParentPaths.add(binding.path);
            }
            omissions.push({ provider: 'vndb', sourceKey: refresh.tagId, code: 'public-view-unavailable' });
            return null;
          }
          if (refreshState === 'retired') {
            for (const { binding, assertion } of group.edges)
              setParentOutcome(binding, 'withheld', assertion.candidateId, 'current parent refresh binding is retired');
            withheldParentTags.add(refresh.tagId);
            omissions.push({ provider: 'vndb', sourceKey: refresh.tagId, code: 'vocabulary-binding-not-current' });
          }
        }
        const edges = group.edges.filter(({ assertion }) => parentAccepted.has(assertion.candidateId));
        let page: CandidatePage;
        try {
          page = await candidatePage(
            { review: input.review, id: childId, property: 'skos:broader', journal: input.journal },
            pageCache,
          );
        } catch {
          for (const { binding, assertion } of group.edges) {
            setParentOutcome(binding, 'withheld', assertion.candidateId, 'current parent adoption read is unavailable');
            unavailableParentCandidateIds.add(assertion.candidateId);
            unavailableParentPaths.add(binding.path);
          }
          return null;
        }
        if (!page.complete || (page.adoption && !Array.isArray(page.adoption.selection))) {
          for (const { binding, assertion } of group.edges) {
            setParentOutcome(binding, 'withheld', assertion.candidateId, 'current parent selection is incomplete');
            unavailableParentCandidateIds.add(assertion.candidateId);
            unavailableParentPaths.add(binding.path);
          }
          return null;
        }
        for (const edge of edges) {
          const fence = input.review.fence
            ? await showcaseTagParentSourceFence(input.review.fence, edge.binding)
            : 'unavailable';
          const candidate = page.candidates.find((item) => item.id === edge.assertion.candidateId);
          const bindingState = await parentBindingEvidence(edge.binding);
          if (
            fence !== 'open' ||
            bindingState !== 'current' ||
            !candidate ||
            candidate.decision !== 'accepted' ||
            !showcaseSourceMatches(candidate.source, edge.assertion.source) ||
            !showcaseStatementMatches(candidate.statement, edge.assertion.statement) ||
            showcaseDigest({ source: candidate.source, statement: edge.assertion.statement }) !==
              edge.assertion.candidateDigest
          ) {
            if (bindingState === 'unavailable') {
              unavailableParentCandidateIds.add(edge.assertion.candidateId);
              unavailableParentPaths.add(edge.binding.path);
            }
            setParentOutcome(
              edge.binding,
              'withheld',
              edge.assertion.candidateId,
              bindingState === 'unavailable'
                ? 'current child, parent or Scheme read is unavailable'
                : `parent-${fence === 'open' ? 'candidate-not-current' : fence}`,
            );
            continue;
          }
          currentEdges.push(edge);
        }
        const previous = page.adoption;
        const currentAdoption = adoptionSnapshot(previous);
        adoptionSnapshots.set(adoptionKey, currentAdoption);
        if (previous && previous.mode !== 'replace') {
          observeParent = true;
          return null;
        }
        const priorSelection = currentAdoption?.selection ?? [];
        const priorRanks = new Map(priorSelection.map((item) => [item.candidate, item.rank]));
        const selections = new Map<string, CandidateRank>();
        let parentRetirementUnavailable = false;
        for (const item of priorSelection) {
          if (!item?.candidate) continue;
          const selectedCandidate = page.candidates.find((candidate) => candidate.id === item.candidate);
          if (group.refresh && selectedCandidate && managedSourceTagParent(selectedCandidate, input.aliases.vndb)) {
            if (unavailableParentCandidateIds.has(selectedCandidate.id)) {
              selections.set(item.candidate, item.rank);
              continue;
            }
            const state = await currentFactsFence(
              input.review,
              input.aliases.vndb,
              selectedCandidate.source!.external_id,
            );
            if (state !== 'open') {
              parentRetirementUnavailable = true;
              continue;
            }
            continue;
          }
          selections.set(item.candidate, item.rank);
        }
        if (parentRetirementUnavailable) {
          for (const { binding, assertion } of group.edges)
            setParentOutcome(
              binding,
              'withheld',
              assertion.candidateId,
              'prior source parent tuple cannot be reconciled',
            );
          withheldParentTags.add(refresh?.tagId ?? group.edges[0]?.binding.child ?? '');
          return null;
        }
        for (const { assertion } of currentEdges)
          selections.set(assertion.candidateId, priorRanks.get(assertion.candidateId) ?? 'normal');
        if (selections.size > MAX_SLOT_SELECTION) {
          for (const { binding, assertion } of group.edges)
            setParentOutcome(binding, 'withheld', assertion.candidateId, 'parent selection exceeds the slot limit');
          withheldParentTags.add(refresh?.tagId ?? group.edges[0]?.binding.child ?? '');
          return null;
        }
        if (!group.refresh && !currentEdges.length) return null;
        const body: AdoptBody = {
          context: GLOBAL_CONTEXT,
          property: 'skos:broader',
          mode: 'replace',
          expected_head: previous?.head ?? null,
          selection: [...selections]
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([candidate, rank]) => ({ candidate, rank })),
        };
        observeParent = true;
        return { planned: body, current: currentAdoption };
      },
    });
    if (adopted.status !== 'complete') {
      adoptionSnapshots.delete(adoptionKey);
      const code = adopted.status === 'bound' ? 'adoption-generation-bound' : adopted.code;
      omissions.push({ provider: 'vndb', sourceKey: group.record.sourceKey, code });
      for (const { binding, assertion } of group.edges)
        setParentOutcome(binding, 'withheld', assertion.candidateId, code);
      withheldParentTags.add(refresh?.tagId ?? group.edges[0]?.binding.child ?? '');
      continue;
    }
    if (!observeParent) continue;
    if (adopted.snapshot) adoptionSnapshots.set(adoptionKey, adopted.snapshot);
    pageCache.delete(groupKey(childId, 'skos:broader'));
    publicSubjects.delete(childId);
    publicVocabularyEvidenceCache.delete(childId);
    for (const edge of currentEdges) {
      const state = input.review.fence
        ? await showcaseTagParentSourceFence(input.review.fence, edge.binding)
        : 'unavailable';
      const statementState =
        state === 'open' ? await parentStatementCurrent(edge.binding, edge.assertion) : 'unavailable';
      if (state === 'open' && statementState === 'current')
        setParentOutcome(edge.binding, 'public', edge.assertion.candidateId);
      else {
        setParentOutcome(
          edge.binding,
          'withheld',
          edge.assertion.candidateId,
          statementState === 'unavailable' ? 'parent public read is unavailable' : `parent-public-read-${state}`,
        );
        if (statementState === 'retired') withheldParentTags.add(edge.binding.child);
        if (statementState === 'unavailable') unavailableParentPaths.add(edge.binding.path);
        omissions.push({ provider: 'vndb', sourceKey: edge.binding.path, code: 'public-view-unavailable' });
      }
    }
  }
  for (const binding of parentEvidence) {
    const outcome = parentOutcomeByPath.get(binding.path);
    if (outcome?.status !== 'public' && !unavailableParentPaths.has(binding.path))
      withheldParentTags.add(binding.child);
  }
  const childrenByParent = new Map<string, string[]>();
  for (const binding of parentEvidence) {
    const children = childrenByParent.get(binding.parent) ?? [];
    children.push(binding.child);
    childrenByParent.set(binding.parent, children);
  }
  const parentQueue = [...withheldParentTags];
  for (let offset = 0; offset < parentQueue.length; offset += 1)
    for (const child of childrenByParent.get(parentQueue[offset]!) ?? [])
      if (!withheldParentTags.has(child)) {
        withheldParentTags.add(child);
        parentQueue.push(child);
      }
  for (const { record, assertion } of assertions) {
    if (!vndbTagMembership(record, assertion) || !validated.has(assertion.candidateId)) continue;
    const association = tagAssociationFor(record, assertion, manifest.tagAssociations ?? []);
    if (
      tagAssociationWithdrawn(record, assertion, manifest.tagAssociationWithdrawals ?? []) ||
      (association && withheldParentTags.has(association.tagId))
    ) {
      currentTagMembershipCandidateDigests.delete(assertion.candidateDigest);
      blockedMembershipCandidateIds.add(assertion.candidateId);
      omissions.push({
        provider: 'vndb',
        sourceKey:
          association?.sourceKey ??
          tagAssociationPath(record, assertion.source, assertion.statement)?.sourceKey ??
          record.sourceKey,
        code: 'vocabulary-binding-not-current',
      });
    }
  }
  parentPublicationOutcomes = [...parentOutcomeByPath.values()].sort((left, right) =>
    left.path.localeCompare(right.path),
  );
  manifest = buildManifest('membership-build', manifestAcknowledgements);
  sealIntent('membership-seal', manifest);
  assertions = assertionsFor(manifest);
  vocabularyById = new Map(manifest.vocabulary.map((record) => [record.subjectId, record]));

  const parentWithheldWithdrawals = (manifest.tagAssociations ?? [])
    .filter((association) => withheldParentTags.has(association.tagId))
    .map((association) => ({ workId: association.workId, sourceKey: association.sourceKey, tagId: association.tagId }));
  addPriorTagSlots([
    ...(manifest.tagAssociationWithdrawals ?? []).map((item) => item.workId),
    ...parentWithheldWithdrawals.map((item) => item.workId),
  ]);

  progress.enter('membership-acceptance');
  for (const { record, assertion } of assertions) {
    const id = record.subjectId;
    if (
      !id ||
      !vndbTagMembership(record, assertion) ||
      !validated.has(assertion.candidateId) ||
      blockedTagSubjects.has(id)
    )
      continue;
    const association = tagAssociationFor(record, assertion, manifest.tagAssociations ?? []);
    if (!association || withheldParentTags.has(association.tagId)) continue;
    const state = await currentFactsFence(input.review, input.aliases.vndb, record.sourceKey);
    if (state !== 'open') {
      blockedTagSubjects.add(id);
      omissions.push({ provider: 'vndb', sourceKey: record.sourceKey, code: 'tag-weight-fenced' });
      continue;
    }
    const code = await acceptAssertion(record, assertion, async () => {
      // Recheck only the saved association's admitted ancestry, never discover native graph roots.
      const pending = [association.tagId];
      const visited = new Set<string>();
      for (let offset = 0; offset < pending.length; offset += 1) {
        const child = pending[offset]!;
        if (visited.has(child)) continue;
        visited.add(child);
        for (const binding of parentEvidence.filter((entry) => entry.child === child)) {
          const edge = parentAssertions.find((entry) => entry.assertion.tagParentPath === binding.path);
          if (!edge) return 'vocabulary-binding-not-current';
          const fence = input.review.fence
            ? await showcaseTagParentSourceFence(input.review.fence, binding)
            : 'unavailable';
          if (fence !== 'open') return 'source-claim-withheld';
          for (const id of [binding.childId, binding.parentId, binding.schemeId]) publicSubjects.delete(id);
          const state = await parentStatementCurrent(binding, edge.assertion);
          if (state !== 'current')
            return state === 'unavailable' ? 'public-view-unavailable' : 'vocabulary-binding-not-current';
          pending.push(binding.parent);
        }
      }
      return null;
    });
    if (code) withholdAcceptance(record, assertion.candidateId, code);
  }
  for (const [key, group] of grouped) {
    for (const candidateId of group.ids)
      if (
        parentCandidateIds.has(candidateId) ||
        blockedMembershipCandidateIds.has(candidateId) ||
        withheldAcceptanceCandidates.has(candidateId)
      )
        group.ids.delete(candidateId);
    if (group.property === 'skos:broader' && group.ids.size === 0) grouped.delete(key);
  }
  progress.enter('adoption');
  const stoppedSubjects = new Set<string>();
  const stoppedGroups = new Set<string>();
  const assertionsByGroup = new Map<string, typeof assertions>();
  for (const entry of assertions) {
    if (!entry.record.subjectId) continue;
    const key = groupKey(entry.record.subjectId, entry.assertion.property, relationSlot(entry.assertion.statement, entry.record.nativeType));
    const entries = assertionsByGroup.get(key) ?? [];
    entries.push(entry);
    assertionsByGroup.set(key, entries);
  }
  type AdoptionEntry = [string, AdoptionGroup];
  const adoptionOmissions = new Map<string, typeof omissions>();
  const adoptGroup = async ([key, group]: AdoptionEntry) => {
    const id = group.record.subjectId;
    const groupAssertions = assertionsByGroup.get(key) ?? [];
    const groupOmissions: typeof omissions = [];
    adoptionOmissions.set(key, groupOmissions);
    const refreshWeights =
      group.record.provider === 'vndb' && manifest.tagWeightRefreshes.includes(group.record.sourceKey);
    const parentOrSourceWithdrawals = [
      ...(manifest.tagAssociationWithdrawals ?? []),
      ...parentWithheldWithdrawals,
    ].filter((item) => item.workId === group.record.sourceKey);
    const refreshMemberships =
      group.record.provider === 'vndb' &&
      ((manifest.tagAssociationRefreshes ?? []).includes(group.record.sourceKey) ||
        parentOrSourceWithdrawals.length > 0);
    if (
      !id ||
      (group.property === 'schema:genre' && blockedTagSubjects.has(id)) ||
      ((stoppedSubjects.has(id) || stoppedGroups.has(key)) && !(refreshWeights && group.ids.size === 0))
    )
      return;
    const adopted = await sendDurableAdopt({
      journal: input.journal,
      review: input.review,
      subjectId: id,
      intent: group.slot ? showcaseDigest({ manifest: manifest.digest, ...group.slot }) : manifest.digest,
      property: group.property,
      plan: async (recheck) => {
        adoptionSnapshots.delete(key);
        pageCache.delete(key);
        publicSubjects.delete(id);
        publicVocabularyEvidenceCache.delete(id);
        if (recheck) {
          publicSubjects.clear();
          publicVocabularyEvidenceCache.clear();
        }
        if (group.property === 'schema:image') {
          const assertion = groupAssertions.find((entry) => group.ids.has(entry.assertion.candidateId));
          const outcome = assertion && admittedCoverMedia(input.plan, mediaOutcomes, group.record, assertion.assertion);
          const state = outcome ? await currentCoverFence(input.review, outcome) : 'unavailable';
          if (state !== 'open') {
            groupOmissions.push({
              provider: group.record.provider,
              sourceKey: group.record.sourceKey,
              code: state === 'fenced' ? 'cover-fenced' : 'cover-fence-unavailable',
            });
            return null;
          }
        }
        let page: CandidatePage;
        try {
          page = await candidatePage(
            { review: input.review, id, property: group.property, slot: group.slot, journal: input.journal },
            pageCache,
          );
        } catch {
          groupOmissions.push({
            provider: group.record.provider,
            sourceKey: group.record.sourceKey,
            code: 'adoption-current-read-unavailable',
          });
          if (group.property !== 'schema:image') stoppedGroups.add(key);
          return null;
        }
        if (!page.complete) {
          groupOmissions.push({
            provider: group.record.provider,
            sourceKey: group.record.sourceKey,
            code: 'adoption-selection-bounded',
          });
          if (group.property !== 'schema:image') stoppedGroups.add(key);
          return null;
        }
        const previous = page.adoption;
        if (previous && !Array.isArray(previous.selection)) {
          groupOmissions.push({
            provider: group.record.provider,
            sourceKey: group.record.sourceKey,
            code: 'adoption-selection-unavailable',
          });
          if (group.property !== 'schema:image') stoppedGroups.add(key);
          return null;
        }
        const currentAdoption = adoptionSnapshot(previous);
        adoptionSnapshots.set(key, currentAdoption);
        if (previous && previous.mode !== 'replace') return null;
        const priorSelection = currentAdoption?.selection ?? [];
        const priorRanks = new Map(priorSelection.map((item) => [item.candidate, item.rank]));
        if (refreshWeights || refreshMemberships) {
          const state = await currentFactsFence(input.review, input.aliases.vndb, group.record.sourceKey);
          if (state !== 'open') {
            blockedTagSubjects.add(id);
            groupOmissions.push({
              provider: 'vndb',
              sourceKey: group.record.sourceKey,
              code: state === 'fenced' ? 'tag-weight-fenced' : 'tag-weight-fence-unavailable',
            });
            return null;
          }
        }
        const ownedCandidates = new Set<string>();
        for (const { record, assertion } of groupAssertions) {
          const candidate = page.candidates.find((item) => item.id === assertion.candidateId);
          const owned =
            candidate &&
            showcaseSourceMatches(candidate.source, assertion.source) &&
            showcaseStatementMatches(candidate.statement, assertion.statement) &&
            showcaseDigest({ source: candidate.source, statement: assertion.statement }) === assertion.candidateDigest;
          if (owned) ownedCandidates.add(assertion.candidateId);
          if (!group.ids.has(assertion.candidateId) || withheldAcceptanceCandidates.has(assertion.candidateId))
            continue;
          if (!owned) {
            withholdAcceptance(record, assertion.candidateId, 'candidate-digest-changed', groupOmissions);
            continue;
          }
          if (recheck) {
            try {
              const code = await refreshAcceptancePrerequisites(record, assertion);
              if (code) withholdAcceptance(record, assertion.candidateId, code, groupOmissions);
            } catch {
              withholdAcceptance(record, assertion.candidateId, 'acceptance-current-read-unavailable', groupOmissions);
            }
          }
        }
        const dependencyStateForAssertion = async (entry: (typeof groupAssertions)[number]) => {
          const dependencyIds = new Set<string>();
          const value = entry.assertion.statement.value;
          const content = value.type === 'value' ? value.content : undefined;
          if (typeof content === 'string' && vocabularyById.has(content)) dependencyIds.add(content);
          const concept = vocabularyById.get(id);
          if (concept?.nativeType === 'skos:Concept' && concept.schemeId) dependencyIds.add(concept.schemeId);
          let unavailable = false;
          for (const dependencyId of dependencyIds) {
            const dependency = vocabularyById.get(dependencyId);
            const state = dependency ? await publicVocabularyEvidence(dependency) : 'retired';
            if (state === 'retired') return 'retired' as const;
            if (state === 'unavailable') unavailable = true;
          }
          return unavailable ? ('unavailable' as const) : ('current' as const);
        };
        for (const entry of groupAssertions) {
          const state = await dependencyStateForAssertion(entry);
          dependencyEvidenceByCandidate.set(entry.assertion.candidateId, state);
          if (state !== 'current')
            groupOmissions.push({
              provider: entry.record.provider,
              sourceKey: entry.record.sourceKey,
              code: state === 'unavailable' ? 'public-view-unavailable' : 'vocabulary-binding-not-current',
            });
        }
        const selections = new Map<string, CandidateRank>();
        for (const item of priorSelection) {
          if (!item?.candidate) continue;
          const selectedCandidate = page.candidates.find((candidate) => candidate.id === item.candidate);
          const dependencyState = ownedCandidates.has(item.candidate)
            ? dependencyEvidenceByCandidate.get(item.candidate)
            : undefined;
          if (dependencyState === 'retired') continue;
          if (dependencyState === 'unavailable') {
            selections.set(item.candidate, item.rank);
            continue;
          }
          if (
            refreshWeights &&
            selectedCandidate &&
            managedSourceTagWeight(selectedCandidate, input.aliases.vndb, group.record.sourceKey)
          ) {
            const tagId = sourceTagId(selectedCandidate.statement);
            const value = selectedCandidate.statement.value;
            const bindingState =
              tagId && value.type === 'value' && typeof value.content === 'string'
                ? (currentTagBindingStates.get(`${group.record.sourceKey}\0${tagId}\0${value.content}`) ?? 'retired')
                : 'retired';
            if (bindingState === 'unavailable') {
              selections.set(item.candidate, item.rank);
              continue;
            }
            continue;
          }
          if (
            refreshMemberships &&
            selectedCandidate &&
            managedSourceTagMembership(selectedCandidate, input.aliases.vndb, group.record)
          ) {
            const identity = tagAssociationPath(group.record, selectedCandidate.source, selectedCandidate.statement);
            const explicitlyWithdrawn =
              identity &&
              parentOrSourceWithdrawals.some(
                (withdrawal) => withdrawal.sourceKey === identity.sourceKey && withdrawal.tagId === identity.tagId,
              );
            const parentWithheld = !!identity && withheldParentTags.has(identity.tagId);
            const association =
              identity &&
              (manifest.tagAssociations ?? []).find(
                (item) =>
                  item.workId === group.record.sourceKey &&
                  item.sourceKey === identity.sourceKey &&
                  item.tagId === identity.tagId,
              );
            const bindingState = association
              ? (currentMembershipBindingStates.get(tagAssociationKey(association)) ?? 'unavailable')
              : 'retired';
            if (!explicitlyWithdrawn && !parentWithheld && bindingState === 'unavailable') {
              selections.set(item.candidate, item.rank);
              continue;
            }
            const staleCurrentAssociation =
              (manifest.tagAssociationRefreshes ?? []).includes(group.record.sourceKey) &&
              !currentTagMembershipCandidateDigests.has(
                showcaseDigest({ source: selectedCandidate.source, statement: selectedCandidate.statement }),
              );
            if (explicitlyWithdrawn || parentWithheld || staleCurrentAssociation) continue;
          }
          selections.set(item.candidate, item.rank);
        }
        for (const candidateId of group.ids) {
          if (withheldAcceptanceCandidates.has(candidateId)) continue;
          const candidate = page.candidates.find((item) => item.id === candidateId);
          if (candidate?.decision !== 'accepted' || candidate.rank === 'deprecated') {
            withholdAcceptance(
              group.record,
              candidateId,
              candidate?.decision === 'rejected'
                ? 'candidate-currently-rejected'
                : candidate?.rank === 'deprecated'
                  ? 'candidate-not-currently-adopted'
                  : 'candidate-acceptance-not-current',
              groupOmissions,
            );
            continue;
          }
          const dependencyState = dependencyEvidenceByCandidate.get(candidateId);
          if (dependencyState === undefined || dependencyState === 'current')
            selections.set(candidateId, selections.get(candidateId) ?? priorRanks.get(candidateId) ?? 'normal');
        }
        if (selections.size > MAX_SLOT_SELECTION) {
          groupOmissions.push({
            provider: group.record.provider,
            sourceKey: group.record.sourceKey,
            code: 'adoption-selection-bounded',
          });
          if (group.property !== 'schema:image') stoppedGroups.add(key);
          return null;
        }
        const body: AdoptBody = {
          context: GLOBAL_CONTEXT,
          property: group.property,
          ...group.slot,
          mode: 'replace',
          expected_head: previous?.head ?? null,
          selection: [...selections]
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([candidate, rank]) => ({ candidate, rank })),
        };
        // Durable adoption settles sealed replays before planning and skips a fresh write for an exact selection.
        const unchanged = currentAdoption && sameAdoptionSelection(currentAdoption.selection, body.selection);
        if (
          !unchanged &&
          group.record.kind !== 'source-vocabulary' &&
          group.property !== sourceIdentityProperty(group.record)
        ) {
          const sourceRead = await publicRead(id);
          if (!sourceRead) {
            groupOmissions.push({
              provider: group.record.provider,
              sourceKey: group.record.sourceKey,
              code: 'public-view-unavailable',
            });
            return null;
          }
          if (!currentSourceRead(sourceRead, group.record) || !publicHasSourceIdentity(sourceRead, group.record)) {
            groupOmissions.push({
              provider: group.record.provider,
              sourceKey: group.record.sourceKey,
              code: 'source-uri-not-current',
            });
            stoppedSubjects.add(id);
            return null;
          }
        }
        return { planned: body, current: currentAdoption };
      },
    });
    if (adopted.status !== 'complete') {
      adoptionSnapshots.delete(key);
      groupOmissions.push({
        provider: group.record.provider,
        sourceKey: group.record.sourceKey,
        code: adopted.status === 'bound' ? 'adoption-generation-bound' : adopted.code,
      });
      if (group.property !== 'schema:image') stoppedGroups.add(key);
      return;
    }
    if (adopted.snapshot) {
      adoptionSnapshots.set(key, adopted.snapshot);
      pageCache.delete(key);
      publicSubjects.delete(id);
      publicVocabularyEvidenceCache.delete(id);
    }
  };

  const pendingBySubject = new Map<string, AdoptionEntry[]>();
  const settleAdoptions = async () => {
    const subjects = [...pendingBySubject.values()];
    pendingBySubject.clear();
    for (let offset = 0; offset < subjects.length; offset += adoptionSubjectConcurrency) {
      const settled = await Promise.allSettled(
        subjects.slice(offset, offset + adoptionSubjectConcurrency).map(async (entries) => {
          for (const entry of entries) await adoptGroup(entry);
        }),
      );
      for (const result of settled) if (result.status === 'rejected') throw result.reason;
    }
  };
  let adoptionPhase: number | undefined;
  for (const entry of grouped) {
    const [key, { record, property }] = entry;
    const nextPhase = phase(record, property);
    // Scheme, Concept and source-identity read dependencies cross phase boundaries.
    // A same-phase vocabulary dependency or a managed tag refresh keeps its original order.
    const ordered =
      (record.provider === 'vndb' && property === 'schema:genre') ||
      (assertionsByGroup.get(key) ?? []).some(({ record, assertion }) => {
        if (sourceTagWeight(assertion.statement) || vndbTagMembership(record, assertion)) return true;
        const value = assertion.statement.value;
        const dependency =
          value.type === 'value' && typeof value.content === 'string' ? vocabularyById.get(value.content) : undefined;
        return dependency && nextPhase === (dependency.nativeType === 'skos:ConceptScheme' ? 0 : 1);
      });
    if (adoptionPhase !== nextPhase || ordered) await settleAdoptions();
    adoptionPhase = nextPhase;
    if (ordered) {
      await adoptGroup(entry);
      continue;
    }
    const id = record.subjectId!;
    const entries = pendingBySubject.get(id) ?? [];
    entries.push(entry);
    pendingBySubject.set(id, entries);
  }
  await settleAdoptions();
  for (const key of grouped.keys()) omissions.push(...(adoptionOmissions.get(key) ?? []));

  progress.enter('public-readback');
  // Adoption-phase reads establish prerequisites. Start final evidence from the post-adoption state,
  // including endpoints whose earlier read was unavailable.
  publicSubjects.clear();
  finalPublicReadback = true;
  const published: {
    provider: 'bangumi' | 'vndb';
    sourceKey: string;
    subjectId: string;
    nativeType: string;
    readerRoute: string;
    kind: string;
    assertions: {
      candidateId: string;
      property: string;
      digest: string;
      citations?: readonly string[];
      qualifiers?: NonNullable<BatchStatement['qualifiers']>;
      rights?: Extract<BatchCommand, { op: 'propose' }>['rights'];
      target?: { sourceKey: string; subjectId: string; nativeType: string };
      adoption: { head: number; candidateId: string; rank: 'normal' | 'preferred' | 'deprecated' };
      readback: unknown;
    }[];
  }[] = [];
  const finalMediaOutcomes = [...mediaOutcomes];
  const readbacksByCandidate = new Map<string, unknown>();
  const adoptionsByCandidate = new Map<
    string,
    { head: number; candidateId: string; rank: 'normal' | 'preferred' | 'deprecated' }
  >();
  const readHandoffs = new Map<
    string,
    { subjectId: string; readerRoute: string; property: 'schema:image'; value: string }
  >();
  const publicRecords = [
    ...manifest.records,
    ...manifest.vocabulary
      .filter((record) => record.provenance !== 'source-parent-binding' || record.assertions.length > 0)
      .map((record) => ({
        provider: record.provider,
        sourceAlias: record.sourceAlias,
        sourceKey: record.sourceKey,
        sourceUri: record.sourceUri,
        sourceRevision: 'unversioned',
        rawDigest: '',
        semanticDigest: '',
        converterRevision: '',
        kind: 'source-vocabulary' as const,
        subjectId: record.subjectId,
        nativeType: record.nativeType,
        readerRoute: null,
        assertions: record.assertions,
      })),
  ];
  for (const record of publicRecords) {
    if (!record.subjectId || !record.nativeType) continue;
    const read = await publicRead(record.subjectId);
    if (!read || !currentSourceRead(read, record)) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'public-view-unavailable' });
      continue;
    }
    const relationPages = new Map<string, Map<string, unknown>>();
    const readRelations = async (property: string) => {
      const cached = relationPages.get(property);
      if (cached) return cached;
      const rows = new Map<string, unknown>();
      relationPages.set(property, rows);
      const id = subjectId(read);
      if (!id || !input.publicClient.readSubjectRelations) return rows;
      const cursors = new Set<string>();
      let cursor: string | undefined;
      // Allow enough pages for a full selected record even if one property holds all its candidates.
      const limit =
        record.provider === 'vndb' && record.kind === 'work' && property === 'schema:genre'
          ? showcaseLimits.vndbTagCandidatesPerWork
          : showcaseLimits.candidatesPerRecord;
      for (let count = 0; count < limit; count += publicRelationPageSize) {
        const page = await input.publicClient.readSubjectRelations(id, property, cursor).catch(() => null);
        if (!page) break;
        for (const statement of page.statements) {
          if (
            publicValueStatementCurrent(statement, property) &&
            typeof (statement as { id?: unknown }).id === 'string'
          )
            rows.set((statement as { id: string }).id, statement);
        }
        if (!page.next || cursors.has(page.next)) break;
        cursors.add(page.next);
        cursor = page.next;
      }
      return rows;
    };
    const withheldGraphCandidates = new Set<string>();
    const graphAssertions = record.assertions.filter((assertion) => assertion.graphTarget);
    const hasSourceIdentity =
      (record.kind !== 'source-vocabulary' || graphAssertions.length > 0) && publicHasSourceIdentity(read, record);
    if (graphAssertions.length && !hasSourceIdentity) {
      for (const assertion of graphAssertions) withheldGraphCandidates.add(assertion.candidateId);
      omissions.push({
        provider: record.provider,
        sourceKey: record.sourceKey,
        code: 'graph-endpoint-public-read-unavailable',
      });
    }
    for (const assertion of graphAssertions) {
      const endpoint = assertion.graphTarget!;
      if (endpoint.factsFence) {
        const state = await showcaseFranchiseFence(input.review, record.sourceAlias, [
          record.sourceKey,
          endpoint.sourceKey,
        ]);
        if (state !== 'open') {
          withheldGraphCandidates.add(assertion.candidateId);
          omissions.push({
            provider: record.provider,
            sourceKey: record.sourceKey,
            code: state === 'fenced' ? 'graph-source-facts-fenced' : 'graph-source-facts-unavailable',
          });
          continue;
        }
      }
      const target = manifest.records.find(
        (candidate) => candidate.provider === endpoint.provider && candidate.sourceKey === endpoint.sourceKey,
      );
      const targetRead = await publicRead(endpoint.subjectId);
      if (
        !target ||
        target.subjectId !== endpoint.subjectId ||
        target.nativeType !== endpoint.nativeType ||
        !targetRead ||
        !currentSourceRead(targetRead, target) ||
        !publicHasSourceIdentity(targetRead, target)
      ) {
        withheldGraphCandidates.add(assertion.candidateId);
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: 'graph-endpoint-public-read-unavailable',
        });
      }
    }
    const imageAssertion = record.assertions.find((assertion) => assertion.property === 'schema:image');
    let imagePublishable = false;
    let cover: CrossMediaMediaOutcome | undefined;
    if (imageAssertion) {
      cover = admittedCoverMedia(input.plan, finalMediaOutcomes, record, imageAssertion);
      const state = cover ? await currentCoverFence(input.review, cover) : 'unavailable';
      if (state === 'open' && cover) {
        // Served derivatives are read independently; without them only the image is withheld, not the record.
        if (await servedCoverCurrent(input.review, read, cover.mediaId ?? '')) imagePublishable = true;
        else
          omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'cover-variant-unavailable' });
      } else {
        const index = finalMediaOutcomes.findIndex(
          (outcome) => outcome.sourceAlias === record.sourceAlias && outcome.externalId === record.sourceKey,
        );
        if (index >= 0) {
          const {
            mediaId: _mediaId,
            mediaKey: _mediaKey,
            credit: _credit,
            provenance: _provenance,
            ...source
          } = finalMediaOutcomes[index]!;
          finalMediaOutcomes[index] = {
            ...source,
            status: state === 'fenced' ? 'fenced' : 'unavailable',
            ...(state === 'fenced' ? {} : { code: 'cover-fence-unavailable' }),
          };
        }
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: state === 'fenced' ? 'cover-fenced' : 'cover-source-unavailable',
        });
      }
    }
    if (record.kind !== 'source-vocabulary' && !hasSourceIdentity) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'source-uri-not-current' });
      continue;
    }
    const visible: ShowcaseAssertion[] = [];
    for (const assertion of record.assertions) {
      if (
        !validated.has(assertion.candidateId) ||
        withheldAcceptanceCandidates.has(assertion.candidateId) ||
        (dependencyEvidenceByCandidate.has(assertion.candidateId) &&
          dependencyEvidenceByCandidate.get(assertion.candidateId) !== 'current') ||
        withheldGraphCandidates.has(assertion.candidateId) ||
        blockedMembershipCandidateIds.has(assertion.candidateId)
      )
        continue;
      const slot = relationSlot(assertion.statement, record.nativeType);
      const adoption = adoptionSnapshots.get(groupKey(record.subjectId, assertion.property, slot));
      // A stopped or unread slot has no selection evidence, even if its statement is visible.
      if (adoption === undefined) {
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: 'adoption-current-read-unavailable',
        });
        continue;
      }
      const selected = adoption?.selection.find((selection) => selection.candidate === assertion.candidateId);
      const rows = publicStatements(read, assertion.property);
      let readback = rows.find((row) => selectedStatementOnPublicRead(row, assertion.statement, assertion.candidateId));
      if (!readback && slot && selected && selected.rank !== 'deprecated') {
        const relation = (await readRelations(assertion.property)).get(assertion.candidateId);
        if (selectedStatementOnPublicRead(relation, assertion.statement, assertion.candidateId)) readback = relation;
      }
      if (!readback && assertion.graphTarget) {
        withheldGraphCandidates.add(assertion.candidateId);
        omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'graph-relation-not-public' });
      }
      if (!readback) continue;
      if (!adoption || !selected) {
        omissions.push({
          provider: record.provider,
          sourceKey: record.sourceKey,
          code: 'candidate-not-currently-adopted',
        });
        continue;
      }
      readbacksByCandidate.set(assertion.candidateId, readback);
      adoptionsByCandidate.set(assertion.candidateId, {
        head: adoption.head,
        candidateId: assertion.candidateId,
        rank: selected.rank,
      });
      visible.push(assertion);
    }
    const imageVisible =
      imagePublishable &&
      !!imageAssertion &&
      visible.some((assertion) => assertion.candidateId === imageAssertion.candidateId);
    const reportable = visible.filter((assertion) => assertion.property !== 'schema:image' || imageVisible);
    let selectedSynopsisCurrent = true;
    for (const assertion of reportable.filter((item) => item.property === 'schema:abstract')) {
      const readback = readbacksByCandidate.get(assertion.candidateId);
      const statementId =
        readback &&
        typeof readback === 'object' &&
        !Array.isArray(readback) &&
        typeof (readback as { id?: unknown }).id === 'string'
          ? (readback as { id: string }).id
          : assertion.candidateId;
      const operands = selectedSynopsisQueryFromPublic(read, statementId);
      if (!operands) {
        selectedSynopsisCurrent = false;
        break;
      }
      try {
        const supportRead = await input.publicClient.readSelectedSynopsis(record.subjectId, operands.query);
        if (admitSelectedSynopsisSupport(supportRead, statementId, operands.document).kind !== 'matched')
          selectedSynopsisCurrent = false;
      } catch {
        selectedSynopsisCurrent = false;
      }
      if (!selectedSynopsisCurrent) break;
    }
    if (!selectedSynopsisCurrent) {
      omissions.push({
        provider: record.provider,
        sourceKey: record.sourceKey,
        code: 'selected-synopsis-not-current',
      });
      continue;
    }
    // Identity and vocabulary failures retain their dependent scope. Independent unresolved facts
    // remain in the manifest and omissions, without hiding the record's public accepted assertions.
    const required = record.assertions.filter(
      (assertion) =>
        (!withheldAcceptanceCandidates.has(assertion.candidateId) ||
          record.kind === 'source-vocabulary' ||
          assertion.property === sourceIdentityProperty(record)) &&
        (!dependencyEvidenceByCandidate.has(assertion.candidateId) ||
          dependencyEvidenceByCandidate.get(assertion.candidateId) === 'current') &&
        !withheldGraphCandidates.has(assertion.candidateId) &&
        !blockedMembershipCandidateIds.has(assertion.candidateId) &&
        (assertion.property !== 'schema:image' || imageVisible),
    );
    if (imageAssertion && imagePublishable && !imageVisible) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'cover-not-public' });
    }
    if (reportable.length !== required.length) {
      omissions.push({ provider: record.provider, sourceKey: record.sourceKey, code: 'selected-facts-not-public' });
      continue;
    }
    const route = showcaseSubjectRoute(read.subject.id, read.subject.labels);
    if (imageVisible && imageAssertion && cover) {
      readHandoffs.set(`${record.sourceAlias}\0${record.sourceKey}`, {
        subjectId: record.subjectId,
        readerRoute: route,
        property: 'schema:image',
        value: cover.mediaId!,
      });
    }
    published.push({
      provider: record.provider,
      sourceKey: record.sourceKey,
      subjectId: record.subjectId,
      nativeType: record.nativeType,
      readerRoute: route,
      kind: record.kind,
      assertions: reportable.map(
        ({ candidateId, property, candidateDigest, citations: sourceCitations, statement, graphTarget, rights }) => ({
          candidateId,
          property,
          digest: candidateDigest,
          citations: sourceCitations,
          ...(statement.qualifiers?.length ? { qualifiers: statement.qualifiers } : {}),
          ...(rights ? { rights } : {}),
          ...(graphTarget
            ? {
                target: {
                  sourceKey: graphTarget.sourceKey,
                  subjectId: graphTarget.subjectId,
                  nativeType: graphTarget.nativeType,
                },
              }
            : {}),
          adoption: adoptionsByCandidate.get(candidateId)!,
          readback: readbacksByCandidate.get(candidateId)!,
        }),
      ),
    });
  }

  progress.enter('manifest-finalization');
  const finalManifest = buildManifest('final-build', manifestAcknowledgements, finalMediaOutcomes);
  const finalMedia = finalManifest.media.map((item) => {
    const handoff = readHandoffs.get(`${item.sourceAlias}\0${item.sourceKey}`);
    if (handoff) {
      const { gap: _gap, ...record } = item;
      return { ...record, readHandoff: handoff };
    }
    if (item.status === 'available' && item.candidateId) return { ...item, gap: 'cover-not-public' };
    return item;
  });
  const finalOmissions = [
    ...finalManifest.omissions,
    ...finalMedia
      .filter((item) => item.gap === 'cover-not-public')
      .map((item) => ({ provider: 'bangumi' as const, sourceKey: item.sourceKey, code: 'cover-not-public' as const })),
  ].slice(0, showcaseLimits.omissions);
  manifest =
    JSON.stringify(finalMedia) === JSON.stringify(finalManifest.media)
      ? finalManifest
      : {
          ...finalManifest,
          digest: showcaseDigest({ baseDigest: finalManifest.digest, media: finalMedia }),
          media: finalMedia,
          omissions: finalOmissions,
        };
  if (manifest.digest !== initialIntentDigest) sealIntent('final-seal', manifest);
  for (const omission of manifest.omissions) omissions.push(omission);

  const uniqueOmissions = [
    ...new Map(omissions.map((item) => [`${item.provider}\0${item.sourceKey}\0${item.code}`, item])).values(),
  ].slice(0, showcaseLimits.omissions);
  const unresolvedCharacterDependencies = input.result.characterDiagnostics
    .slice(0, showcaseLimits.omissions)
    .flatMap((gap) => {
      const appearanceIndex = /^\/subject-characters\/([0-9]+)\/type$/u.exec(gap.path)?.[1];
      const appearance =
        appearanceIndex === undefined
          ? undefined
          : input.plan.characterAppearances?.find((row) => row.sourceIndex === Number(appearanceIndex));
      const characterCode = /^\/character\/([1-9][0-9]*)\/(?:role|type)$/u.exec(gap.path)?.[1];
      const characterKey = appearance
        ? `character:${appearance.characterId}`
        : characterCode
          ? `character:${characterCode}`
          : undefined;
      if (!characterKey) return [];
      const workKey = appearance?.subjectId ?? null;
      const work = workKey
        ? manifest.records.find((record) => record.provider === 'bangumi' && record.sourceKey === workKey)
        : undefined;
      const character = manifest.records.find(
        (record) => record.provider === 'bangumi' && record.sourceKey === characterKey,
      );
      const characterRecord = [...input.plan.records.bangumi, ...input.plan.entities.bangumi].find(
        (record) => record.key === characterKey,
      );
      const code =
        appearance?.roleCode ?? (characterRecord ? bangumiCharacterKind(characterRecord.payload) : undefined);
      const group = appearance ? 'subject-characters.type' : 'character.role';
      const enumeration =
        typeof code === 'number' || typeof code === 'string' ? mapSourceEnumeration('bangumi', group, code) : undefined;
      const conceptUri = enumeration?.concept?.id;
      const concept = conceptUri
        ? manifest.vocabulary.find(
            (record) =>
              record.provider === 'bangumi' && record.nativeType === 'skos:Concept' && record.sourceUri === conceptUri,
          )
        : undefined;
      return [
        {
          workKey,
          workSubjectId: work?.subjectId ?? null,
          characterKey,
          characterSubjectId: character?.subjectId ?? null,
          sourceIndex: appearance?.sourceIndex ?? null,
          ...(conceptUri ? { conceptUri } : {}),
          ...(concept?.subjectId ? { conceptId: concept.subjectId } : {}),
          ...(gap.code ? { code: gap.code.slice(0, 64) } : {}),
          reason: gap.reason,
          ...(gap.property ? { property: gap.property } : {}),
        },
      ];
    });
  for (const observation of manifest.tagWeightObservations) {
    if (
      observation.responseDigest &&
      published.some((record) => record.provider === 'vndb' && record.sourceKey === observation.workId) &&
      !uniqueOmissions.some((item) => item.provider === 'vndb' && item.sourceKey === observation.workId)
    )
      input.journal.completeVndbTagRatingSource(observation.workId, observation.responseDigest);
  }
  const vndbWorkRelations = input.result.vndbWorkRelations.map((relation) => {
    const publicRelation = published
      .find(
        (record) =>
          record.provider === 'vndb' &&
          record.sourceKey === relation.holderKey &&
          record.subjectId === relation.holderSubjectId,
      )
      ?.assertions.find(
        (assertion) =>
          assertion.candidateId === relation.candidateId &&
          assertion.property === relation.property &&
          assertion.target !== undefined &&
          assertion.target.sourceKey === relation.targetKey &&
          assertion.target.subjectId === relation.targetSubjectId,
      );
    if (relation.delivery === 'acknowledged' && publicRelation)
      return { ...relation, publication: 'published' as const };
    const omission = uniqueOmissions.find(
      (item) =>
        item.provider === 'vndb' && (item.sourceKey === relation.holderKey || item.sourceKey === relation.targetKey),
    );
    return {
      ...relation,
      publication: 'withheld' as const,
      ...(omission ? { publicationReason: omission.code } : {}),
    };
  });
  return {
    status:
      omissions.some((item) => item.code !== 'cover-source-absent') || published.length !== publicRecords.length
        ? 'incomplete'
        : 'published',
    manifest,
    published,
    vndbWorkRelations,
    omissions: uniqueOmissions,
    unresolvedCharacterDependencies,
  };
}
