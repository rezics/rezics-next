import { isDeepStrictEqual } from 'node:util';
import { bangumiPublicTagScheme, reviewedReferenceKey } from '@rezics/conversion/support';
import type { BatchCommand } from '@rezics/definitions/bulk';
import {
  createReviewedCatalogueLookup,
  inspectReviewedBangumiBinding,
} from '../../../ops/review/reviewed-catalogue.ts';
import type { ReviewedCataloguePort } from '../../../ops/review/reviewed-catalogue.ts';
import { reviewedCatalogueSource } from '../../../ops/review/reviewed-catalogue.ts';
import { releasedReviewedVocabulary } from '../../../ops/review/reviewed-vocabulary-port.ts';
import type { Candidate, Owner, RecordBindings } from '../../../runtime/record-bindings.ts';
import type { ImportIdentifierLookup, ImportIdentifierResolution } from '../../../runtime/importer.ts';
import { ImportTransportError, type ReviewedCandidatePage } from '../../../api/import-client.ts';
import { readCurrentCandidatePages, relationSlot } from '../showcase-current-reads.ts';
import type { ShowcaseJournal } from '../showcase-journal.ts';
import { createSelectedFamilySourceRegistration } from '../../../providers/source-registry.ts';
import {
  type ShowcaseAcknowledgement,
  type ShowcaseAssertion,
  type ShowcaseVocabularyRecord,
} from '../showcase-contract.ts';
import { showcaseDigest, showcaseLimits } from '../showcase-contract.ts';

const HAREM_EDITOR_TAG = '后宫';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const bindingKeys = new Set(['source-scheme', 'source-harem', 'canonical-scheme', 'canonical-harem']);
type CurrentReviewedCandidate = Extract<ReviewedCandidatePage['candidates'][number], { statement: unknown }>;

export type BangumiGenreDiagnostic = Readonly<{
  sourceKey: string;
  code: 'reviewed-binding-unavailable' | 'reviewed-binding-withdrawn' | 'source-claim-unavailable';
}>;

export type BangumiGenrePublication = Readonly<{
  acknowledgements: readonly ShowcaseAcknowledgement[];
  candidateIds: readonly string[];
  ownerKeys: readonly string[];
  vocabulary: readonly ShowcaseVocabularyRecord[];
  diagnostics: readonly BangumiGenreDiagnostic[];
}>;

type BangumiSourceRecord = Readonly<{ key: string; revision: string | null; payload: Record<string, unknown> }>;

function hasReviewedTag(record: BangumiSourceRecord): boolean {
  const tags = record.payload.meta_tags;
  return Array.isArray(tags) && tags.includes(HAREM_EDITOR_TAG);
}

function citations(statement: ShowcaseAssertion['statement']): string[] {
  const result = new Set<string>();
  for (const reference of statement.references ?? [])
    for (const part of reference.parts)
      if (part.property.id === 'schema:url' && part.value.type === 'value' && typeof part.value.content === 'string')
        result.add(part.value.content);
  return [...result].sort();
}

function assertion(candidateId: string, command: Extract<BatchCommand, { op: 'propose' }>): ShowcaseAssertion {
  return {
    commandKey: command.key,
    candidateId,
    candidateDigest: showcaseDigest({ source: command.source, statement: command.statement }),
    property: command.statement.property.id,
    source: command.source,
    statement: command.statement,
    citations: citations(command.statement),
  };
}

function toVocabularyRecords(
  evidence: Awaited<ReturnType<typeof inspectReviewedBangumiBinding>> & { state: 'bound' },
): { records: ShowcaseVocabularyRecord[]; acknowledgements: ShowcaseAcknowledgement[] } {
  const schemes = new Map(evidence.evidence.vocabulary.map((row) => [row.key, row.subjectId]));
  const records = evidence.evidence.vocabulary
    .filter((row) => bindingKeys.has(row.key))
    .map((row) => ({
      provider: 'bangumi' as const,
      sourceAlias: reviewedCatalogueSource,
      sourceKey: row.owner.external_id,
      sourceUri: row.sourceUri,
      subjectId: row.subjectId,
      nativeType: row.nativeType,
      schemeId: row.schemeKey ? (schemes.get(row.schemeKey) ?? null) : null,
      schemeUri: row.schemeURI,
      provenance: 'reviewed-catalogue' as const,
      assertions: row.facts.map((fact) => assertion(fact.candidateId, fact.command)),
    }));
  const acknowledgements = evidence.evidence.vocabulary
    .filter((row) => bindingKeys.has(row.key))
    .flatMap((row) =>
      row.facts.map(({ candidateId, command }) => ({
        command,
        subjectId: row.subjectId,
        candidateId,
        commandDigest: showcaseDigest(command),
      })),
    );
  return { records, acknowledgements };
}

/** Adapts only the trusted cross-media registration alias to the existing Bangumi lookup. */
export function createShowcaseBangumiGenreLookup(
  sourceAlias: string,
  bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
  port: ReviewedCataloguePort,
) {
  const reviewedLookup = createReviewedCatalogueLookup(bindings, port, {
    preserveKeywordOnUnavailable: true,
    vocabulary: releasedReviewedVocabulary(),
  });
  const diagnostics = new Map<string, BangumiGenreDiagnostic>();
  const reference = reviewedReferenceKey(bangumiPublicTagScheme, HAREM_EDITOR_TAG);
  const lookup: ImportIdentifierLookup = {
    async resolve({ owner, conversion, signal }) {
      if (owner.source !== sourceAlias || conversion.source !== 'bangumi') return {};
      const record = conversion.normalized as { meta_tags?: unknown };
      if (!Array.isArray(record.meta_tags) || !record.meta_tags.includes(HAREM_EDITOR_TAG)) return {};
      const adapted = { ...conversion, source: 'bangumi' } as typeof conversion;
      const result: ImportIdentifierResolution = await reviewedLookup.resolve({
        owner,
        conversion: adapted,
        signal,
      });
      if ('status' in result && result.status === 'unavailable') {
        diagnostics.set(owner.external_id, { sourceKey: owner.external_id, code: 'reviewed-binding-unavailable' });
      } else if (Object.hasOwn(result, reference)) diagnostics.delete(owner.external_id);
      else diagnostics.set(owner.external_id, { sourceKey: owner.external_id, code: 'reviewed-binding-withdrawn' });
      return result;
    },
  };
  return {
    lookup,
    diagnostics: () => [...diagnostics.values()].sort((a, b) => a.sourceKey.localeCompare(b.sourceKey)).slice(0, 256),
  };
}

/** A partial owner/facts history cannot establish a unique exact keyword candidate. */
function readOwnedKeywordCandidates(bindings: Pick<RecordBindings, 'candidates'>, owner: Owner): Candidate[] | null {
  const candidates: Candidate[] = [];
  const pageCount = Math.ceil(showcaseLimits.candidates / showcaseLimits.reviewPage);
  let after: string | undefined;
  for (let index = 0; index < pageCount; index += 1) {
    const page = bindings.candidates(owner, 'facts', {
      limit: showcaseLimits.reviewPage,
      ...(after === undefined ? {} : { after }),
    });
    if (candidates.length + page.length > showcaseLimits.candidates) return null;
    candidates.push(...page);
    if (page.length < showcaseLimits.reviewPage) return candidates;
    after = page[page.length - 1]!.candidate;
  }
  return null;
}

/** Compose only current tagged proposals and the finite reviewed inventory's exact journal candidates. */
export async function prepareShowcaseBangumiGenres(input: {
  sourceAlias: string;
  records: readonly BangumiSourceRecord[];
  bindings: Pick<RecordBindings, 'claim' | 'candidates'>;
  port: ReviewedCataloguePort;
  lookupDiagnostics: readonly BangumiGenreDiagnostic[];
  journal?: ShowcaseJournal;
}): Promise<BangumiGenrePublication> {
  const tagged = input.records.filter(hasReviewedTag);
  const ownerKeys = input.records.map((row) => row.key);
  const diagnostics = new Map(input.lookupDiagnostics.map((item) => [item.sourceKey, item]));
  if (!tagged.length)
    return {
      acknowledgements: [],
      candidateIds: [],
      ownerKeys,
      vocabulary: [],
      diagnostics: [...diagnostics.values()],
    };

  const current = await inspectReviewedBangumiBinding(
    input.bindings,
    input.port,
    undefined,
    releasedReviewedVocabulary(),
  );
  if (current.state !== 'bound') {
    const code = current.state === 'unavailable' ? 'reviewed-binding-unavailable' : 'reviewed-binding-withdrawn';
    for (const row of tagged) diagnostics.set(row.key, { sourceKey: row.key, code });
    return {
      acknowledgements: [],
      candidateIds: [],
      ownerKeys,
      vocabulary: [],
      diagnostics: [...diagnostics.values()].sort((a, b) => a.sourceKey.localeCompare(b.sourceKey)).slice(0, 256),
    };
  }

  const reference = reviewedReferenceKey(bangumiPublicTagScheme, HAREM_EDITOR_TAG);
  const registration = createSelectedFamilySourceRegistration('bangumi', input.sourceAlias);
  const acknowledgements: ShowcaseAcknowledgement[] = [];
  for (const row of tagged) {
    const owner = { source: input.sourceAlias, external_id: row.key };
    const claim = input.bindings.claim(owner);
    if (claim?.state !== 'bound' || !uuid.test(claim.subject)) {
      diagnostics.set(row.key, { sourceKey: row.key, code: 'source-claim-unavailable' });
      continue;
    }
    const conversion = registration.convert(
      { external_id: row.key, record_revision: row.revision ?? 'unversioned', record: row.payload },
      {
        source: input.sourceAlias,
        subjectId: claim.subject,
        resolvedReferences: { [reference]: current.evidence.binding.sourceConcept },
      },
    );
    const proposals = conversion.proposals.filter(
      (command): command is Extract<BatchCommand, { op: 'propose' }> =>
        command.op === 'propose' &&
        command.subject === claim.subject &&
        command.statement.property.id === 'schema:keywords' &&
        command.statement.value.type === 'value' &&
        command.statement.value.content === current.evidence.binding.sourceConcept,
    );
    if (!proposals.length) continue;
    const local = readOwnedKeywordCandidates(input.bindings, owner);
    if (!local) {
      diagnostics.set(row.key, { sourceKey: row.key, code: 'reviewed-binding-unavailable' });
      continue;
    }
    for (const proposal of proposals) {
      const exact = local.flatMap((candidate) => {
        if (candidate.subject !== claim.subject) return [];
        try {
          const command = (JSON.parse(candidate.bytes) as { commands?: BatchCommand[] }).commands?.[0];
          return command?.op === 'propose' &&
            command.source.source === proposal.source.source &&
            command.source.external_id === proposal.source.external_id &&
            isDeepStrictEqual(command.source, proposal.source) &&
            isDeepStrictEqual(command.statement, proposal.statement)
            ? [{ candidate, command }]
            : [];
        } catch {
          return [];
        }
      });
      if (!exact.length) continue;
      const slot = relationSlot(proposal.statement);
      if (!slot) continue;
      let page: Awaited<ReturnType<typeof readCurrentCandidatePages>>;
      try {
        page = await readCurrentCandidatePages(input.port, claim.subject, 'schema:keywords', {
          ...(input.journal ? { journal: input.journal } : {}),
          slot,
          intent: 'showcase-bangumi-genres-current-candidates-v1',
        });
      } catch (error) {
        if (error instanceof ImportTransportError || error instanceof TypeError) {
          diagnostics.set(row.key, { sourceKey: row.key, code: 'reviewed-binding-unavailable' });
          continue;
        }
        throw error;
      }
      if (!page.complete) {
        diagnostics.set(row.key, { sourceKey: row.key, code: 'reviewed-binding-unavailable' });
        continue;
      }
      const live = page.candidates.filter((candidate) => {
        const currentCandidate = candidate as CurrentReviewedCandidate;
        return (
          'statement' in currentCandidate &&
          exact.some((entry) => entry.candidate.candidate === candidate.id) &&
          isDeepStrictEqual(currentCandidate.source, proposal.source) &&
          isDeepStrictEqual(currentCandidate.statement, proposal.statement) &&
          currentCandidate.retracted === null &&
          currentCandidate.retraction === null &&
          currentCandidate.decision !== 'rejected' &&
          currentCandidate.rank !== 'deprecated'
        );
      });
      if (live.length !== 1) continue;
      const owned = exact.find((entry) => entry.candidate.candidate === live[0]!.id)!;
      acknowledgements.push({
        command: owned.command,
        subjectId: claim.subject,
        candidateId: live[0]!.id,
        commandDigest: showcaseDigest(owned.command),
      });
      diagnostics.delete(row.key);
    }
  }

  const candidateIds = [...new Set(acknowledgements.map((ack) => ack.candidateId!).filter(Boolean))].sort();
  const catalogue = toVocabularyRecords(current);
  return {
    acknowledgements: [...catalogue.acknowledgements, ...acknowledgements],
    candidateIds,
    ownerKeys,
    vocabulary: candidateIds.length ? catalogue.records : [],
    diagnostics: [...diagnostics.values()].sort((a, b) => a.sourceKey.localeCompare(b.sourceKey)).slice(0, 256),
  };
}
