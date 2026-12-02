import { reviewedSchemeIndex, type ReviewedVocabularyPort } from '../../../ops/review/reviewed-vocabulary-port.ts';
import type { BatchCommand } from '@rezics/definitions/bulk';
import {
  bangumiGameSourceGenreReference,
  bangumiGameSourceGenreScheme,
  bangumiGameSourceGenres,
} from '@rezics/conversion/bangumi';
import type { Owner, RecordBindings } from '../../../runtime/record-bindings.ts';
import { ImportTransportError, type ReviewedSubjectRead } from '../../../api/import-client.ts';
import {
  isUnavailableIdentifierResolution,
  type ImportIdentifierLookup,
  type ImportIdentifierResolution,
} from '../../../runtime/importer.ts';
import { createSelectedFamilySourceRegistration } from '../../../providers/source-registry.ts';
import {
  proposalIdentity,
  showcaseDigest,
  showcaseLimits,
  showcaseSourceMatches,
  type ShowcaseAcknowledgement,
} from '../showcase-contract.ts';
import { readCurrentCandidatePages, relationSlot, type CandidatePage } from '../showcase-current-reads.ts';
import type { ReviewedCataloguePort } from '../../../ops/review/reviewed-catalogue.ts';
import { sameStatementProvenance } from '../../../runtime/statement-provenance.ts';

const globalContext = '00000000-0000-8000-8000-000000000000';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const conceptLimit = 256;
const diagnosticLimit = 256;

export type BangumiGameGenreConcept = Readonly<{
  literal: string;
  id: string;
  sourceUri: string;
}>;

/** IDs are lookup hints only; the current Scheme and every used Concept are read before proposal. */
export type BangumiGameGenreBindings = Readonly<{
  schemeId: string;
  schemeUri: typeof bangumiGameSourceGenreScheme;
  concepts: readonly BangumiGameGenreConcept[];
}>;

export type BangumiGameGenreDiagnostic = Readonly<{
  sourceKey: string;
  path: string;
  code:
    | 'source-field-unsupported'
    | 'missing-binding'
    | 'wrong-scheme'
    | 'retracted-binding'
    | 'refused-binding'
    | 'concealed-binding'
    | 'binding-unavailable'
    | 'source-claim-unavailable'
    | 'candidate-unavailable'
    | 'candidate-not-current';
}>;

export type BangumiGameGenrePublication = Readonly<{
  acknowledgements: readonly ShowcaseAcknowledgement[];
  candidateIds: readonly string[];
  ownerKeys: readonly string[];
  diagnostics: readonly BangumiGameGenreDiagnostic[];
}>;

/** Preserve independent Bangumi lookups while retaining only the properties an unavailable lookup owns. */
export function composeBangumiImportIdentifierLookups(
  ...lookups: readonly ImportIdentifierLookup[]
): ImportIdentifierLookup {
  return {
    async resolve(input) {
      const results = await Promise.all(lookups.map((lookup) => lookup.resolve(input)));
      const resolvedReferences: Record<string, string> = {};
      const preserveProperties = new Set<string>();
      let unavailable = false;
      for (const result of results) {
        if (isUnavailableIdentifierResolution(result)) {
          unavailable = true;
          for (const property of result.preserveProperties) preserveProperties.add(property);
          Object.assign(resolvedReferences, result.resolvedReferences ?? {});
        } else Object.assign(resolvedReferences, result);
      }
      return unavailable
        ? {
            status: 'unavailable' as const,
            preserveProperties: [...preserveProperties],
            ...(Object.keys(resolvedReferences).length ? { resolvedReferences } : {}),
          }
        : resolvedReferences;
    },
  };
}

type CurrentSubject = {
  id: string;
  type: string;
  context: string;
  statements: Record<
    string,
    readonly { rank?: 'normal' | 'preferred' | 'deprecated'; value?: { type?: string; content?: unknown } }[]
  >;
};
type CurrentSubjectRead = { subject: CurrentSubject | null } | { error: unknown };
type AssociationRead = { page: CandidatePage } | { error: unknown };
type LookupRun = {
  currentReads: Map<string, Promise<CurrentSubjectRead>>;
  associationReads: Map<string, Promise<AssociationRead>>;
  verified: Map<string, BangumiGameGenreConcept>;
  diagnostics: Map<string, BangumiGameGenreDiagnostic>;
};
type BindingState =
  | { state: 'bound'; binding: BangumiGameGenreConcept }
  | {
      state:
        | 'missing-binding'
        | 'wrong-scheme'
        | 'retracted-binding'
        | 'refused-binding'
        | 'concealed-binding'
        | 'binding-unavailable';
    };
type BindingFailure = Exclude<BindingState, { state: 'bound' }>;

function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new TypeError(message);
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function publicUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** The released inventory supplies lookup IDs, which the ordinary lookup independently reads before use. */
export function reviewedBangumiGameGenreBindings(
  vocabulary: ReviewedVocabularyPort,
  subjects: Readonly<Record<string, string>>,
): BangumiGameGenreBindings | undefined {
  const { scheme, concepts } = reviewedSchemeIndex(vocabulary.inventory, bangumiGameSourceGenreScheme);
  const schemeId = scheme && subjects[scheme.key];
  if (!schemeId) return undefined;
  return parseBangumiGameGenreBindings({
    schemeId,
    schemeUri: bangumiGameSourceGenreScheme,
    concepts: concepts.flatMap((seed) => {
      const id = subjects[seed.key];
      const url = seed.facts.find((fact) => fact.property === 'schema:url' && 'value' in fact);
      return id && url && 'value' in url ? [{ literal: seed.literalMember, id, sourceUri: url.value }] : [];
    }),
  });
}

export function parseBangumiGameGenreBindings(value: unknown): BangumiGameGenreBindings {
  const input = object(value);
  const schemeId = input?.schemeId;
  const schemeUri = input?.schemeUri;
  const rows = input?.concepts;
  ensure(
    typeof schemeId === 'string' && uuid.test(schemeId) && schemeUri === bangumiGameSourceGenreScheme,
    'Invalid Bangumi Game genre Scheme binding',
  );
  ensure(Array.isArray(rows) && rows.length <= conceptLimit, 'Bangumi Game genre bindings exceed their concept cap');
  const literals = new Set<string>();
  const ids = new Set<string>();
  const concepts: BangumiGameGenreConcept[] = [];
  for (const value of rows) {
    const row = object(value);
    const literal = row?.literal;
    const id = row?.id;
    const sourceUri = row?.sourceUri;
    ensure(
      typeof literal === 'string' &&
        literal.length > 0 &&
        literal.length <= 200 &&
        literal.isWellFormed() &&
        !/[\u0000-\u001f\u007f]/u.test(literal) &&
        typeof id === 'string' &&
        uuid.test(id) &&
        publicUrl(sourceUri) &&
        !literals.has(literal) &&
        !ids.has(id),
      'Invalid or duplicate Bangumi Game genre Concept binding',
    );
    literals.add(literal);
    ids.add(id);
    concepts.push({ literal, id, sourceUri });
  }
  return { schemeId, schemeUri, concepts };
}

function currentSubject(read: ReviewedSubjectRead, id: string): CurrentSubject | null {
  const subject = (read as { subject?: unknown }).subject;
  if (!subject || typeof subject !== 'object' || Array.isArray(subject)) return null;
  const candidate = subject as Record<string, unknown>;
  if (
    candidate.id !== id ||
    typeof candidate.type !== 'string' ||
    candidate.context !== globalContext ||
    !object(candidate.statements)
  )
    return null;
  return candidate as unknown as CurrentSubject;
}

function hasCurrentValue(subject: CurrentSubject, property: string, content?: string): boolean {
  const values = subject.statements[property];
  return (
    Array.isArray(values) &&
    values.some(
      (statement) =>
        (statement.rank === 'normal' || statement.rank === 'preferred') &&
        statement.value?.type === 'value' &&
        (content === undefined || statement.value.content === content),
    )
  );
}

function failure(error: unknown): BindingFailure['state'] {
  if (error instanceof ImportTransportError) {
    if (error.status === 403) return 'concealed-binding';
    if (error.status === 404) return 'retracted-binding';
    return 'binding-unavailable';
  }
  if (error instanceof TypeError) return 'binding-unavailable';
  throw error;
}

function uniqueDiagnostics(rows: readonly BangumiGameGenreDiagnostic[]): BangumiGameGenreDiagnostic[] {
  const result = new Map<string, BangumiGameGenreDiagnostic>();
  for (const row of rows) result.set(`${row.sourceKey}\0${row.path}`, row);
  return [...result.values()]
    .sort((left, right) => left.sourceKey.localeCompare(right.sourceKey) || left.path.localeCompare(right.path))
    .slice(0, diagnosticLimit);
}

function diagnostic(
  sourceKey: string,
  path: string,
  code: BangumiGameGenreDiagnostic['code'],
): BangumiGameGenreDiagnostic {
  return { sourceKey, path, code };
}

export function createShowcaseBangumiGameGenreLookup(
  sourceAlias: string,
  profile: BangumiGameGenreBindings | undefined,
  port: Pick<ReviewedCataloguePort, 'readReviewedSubject' | 'reviewedCandidates'>,
): {
  lookup: ImportIdentifierLookup;
  diagnostics: () => readonly BangumiGameGenreDiagnostic[];
  bindingFor: (literal: string) => BangumiGameGenreConcept | undefined;
} {
  // The importer creates one signal per run (including resume). Keep shared
  // reads and verified bindings only for that run, then reread unchanged input.
  const runs = new WeakMap<AbortSignal, LookupRun>();
  let activeRun: LookupRun | undefined;
  const runFor = (signal: AbortSignal): LookupRun => {
    let run = runs.get(signal);
    if (!run) {
      run = {
        currentReads: new Map(),
        associationReads: new Map(),
        verified: new Map(),
        diagnostics: new Map(),
      };
      runs.set(signal, run);
      activeRun = run;
    }
    return run;
  };

  const read = (run: LookupRun, id: string): Promise<CurrentSubjectRead> => {
    let pending = run.currentReads.get(id);
    if (!pending) {
      pending = port.readReviewedSubject(id).then(
        (result) => ({ subject: currentSubject(result, id) }),
        (error) => ({ error }),
      );
      run.currentReads.set(id, pending);
    }
    return pending;
  };

  async function missingAssociation(
    run: LookupRun,
    id: string,
    property: string,
    value: string,
  ): Promise<BindingFailure['state']> {
    const key = `${id}\0${property}\0${value}`;
    let pending = run.associationReads.get(key);
    if (!pending) {
      pending = readCurrentCandidatePages(
        {
          reviewedCandidates: (subjectId, query) => port.reviewedCandidates(subjectId, { ...query, target: value }),
        },
        id,
        property,
      ).then(
        (page) => ({ page }),
        (error) => ({ error }),
      );
      run.associationReads.set(key, pending);
    }
    const read = await pending;
    if ('error' in read) return failure(read.error);
    if (!read.page.complete) return 'binding-unavailable';
    const exact = read.page.candidates.filter(
      (candidate) =>
        candidate.statement.property.id === property &&
        candidate.statement.value.type === 'value' &&
        candidate.statement.value.content === value,
    );
    if (exact.some((candidate) => 'decision' in candidate && candidate.decision === 'rejected'))
      return 'refused-binding';
    return 'retracted-binding';
  }

  async function inspect(run: LookupRun, binding: BangumiGameGenreConcept): Promise<BindingState> {
    if (!profile) return { state: 'missing-binding' };
    const schemeRead = await read(run, profile.schemeId);
    if ('error' in schemeRead) return { state: failure(schemeRead.error) };
    const scheme = schemeRead.subject;
    if (!scheme)
      return {
        state: await missingAssociation(run, profile.schemeId, 'schema:url', bangumiGameSourceGenreScheme),
      };
    if (scheme.type !== 'skos:ConceptScheme') return { state: 'wrong-scheme' };
    if (!hasCurrentValue(scheme, 'schema:url', bangumiGameSourceGenreScheme)) {
      if (hasCurrentValue(scheme, 'schema:url')) return { state: 'wrong-scheme' };
      return {
        state: await missingAssociation(run, profile.schemeId, 'schema:url', bangumiGameSourceGenreScheme),
      };
    }

    const conceptRead = await read(run, binding.id);
    if ('error' in conceptRead) return { state: failure(conceptRead.error) };
    const concept = conceptRead.subject;
    if (!concept) return { state: await missingAssociation(run, binding.id, 'schema:url', binding.sourceUri) };
    if (concept.type !== 'skos:Concept') return { state: 'wrong-scheme' };
    if (!hasCurrentValue(concept, 'skos:inScheme', profile.schemeId)) {
      if (hasCurrentValue(concept, 'skos:inScheme')) return { state: 'wrong-scheme' };
      return { state: await missingAssociation(run, binding.id, 'skos:inScheme', profile.schemeId) };
    }
    if (!hasCurrentValue(concept, 'schema:url', binding.sourceUri))
      return { state: await missingAssociation(run, binding.id, 'schema:url', binding.sourceUri) };
    return { state: 'bound', binding };
  }

  const lookup: ImportIdentifierLookup = {
    async resolve({ owner, conversion, signal }) {
      const run = runFor(signal);
      if (owner.source !== sourceAlias || conversion.source !== 'bangumi') return {};
      const record = conversion.normalized as { type?: unknown; infobox?: unknown };
      if (record.type !== 4 || typeof record.infobox !== 'string') return {};
      const mapping = bangumiGameSourceGenres({ type: 4, infobox: record.infobox });
      for (const item of mapping.diagnostics)
        run.diagnostics.set(
          `${owner.external_id}\0${item.pointer}`,
          diagnostic(owner.external_id, item.pointer, 'source-field-unsupported'),
        );
      if (!mapping.requirements.length) return {};

      const references: Record<string, string> = {};
      let unavailable = false;
      for (const requirement of mapping.requirements) {
        const key = `${owner.external_id}\0${requirement.pointer}`;
        const binding = profile?.concepts.find((item) => item.literal === requirement.literal);
        if (!binding) {
          run.diagnostics.set(key, diagnostic(owner.external_id, requirement.pointer, 'missing-binding'));
          continue;
        }
        const result = await inspect(run, binding);
        if (result.state === 'bound') {
          run.verified.set(binding.literal, binding);
          references[bangumiGameSourceGenreReference(binding.literal)] = binding.id;
          run.diagnostics.delete(key);
        } else {
          run.diagnostics.set(key, diagnostic(owner.external_id, requirement.pointer, result.state));
          if (result.state === 'binding-unavailable') unavailable = true;
        }
      }
      signal.throwIfAborted();
      if (unavailable)
        return { status: 'unavailable', preserveProperties: ['schema:genre'] } satisfies ImportIdentifierResolution;
      return references;
    },
  };
  return {
    lookup,
    diagnostics: () => uniqueDiagnostics([...(activeRun?.diagnostics.values() ?? [])]),
    bindingFor: (literal) => activeRun?.verified.get(literal),
  };
}

type SourceRecord = Readonly<{ key: string; revision: string | null; payload: Record<string, unknown> }>;
type GenreProposal = Extract<BatchCommand, { op: 'propose' }>;
type OwnedGenreProposal = { candidateId: string; command: GenreProposal };

/** Only a complete bounded owner/group listing can establish the exact saved proposal matches. */
function readOwnedGenreProposals(
  bindings: Pick<RecordBindings, 'candidates'>,
  owner: Owner,
  subjectId: string,
  proposals: readonly GenreProposal[],
): Map<string, OwnedGenreProposal[]> | null {
  const expected = new Set(proposals.map(proposalIdentity));
  const exact = new Map<string, OwnedGenreProposal[]>();
  const pageCount = Math.ceil(showcaseLimits.candidates / showcaseLimits.reviewPage);
  let after: string | undefined;
  let count = 0;
  for (let index = 0; index < pageCount; index += 1) {
    const page = bindings.candidates(owner, 'facts', {
      limit: showcaseLimits.reviewPage,
      ...(after === undefined ? {} : { after }),
    });
    count += page.length;
    if (count > showcaseLimits.candidates) return null;
    for (const candidate of page) {
      if (candidate.subject !== subjectId) continue;
      try {
        const command = (JSON.parse(candidate.bytes) as { commands?: BatchCommand[] }).commands?.[0];
        if (command?.op !== 'propose' || command.key !== candidate.key || command.subject !== subjectId) continue;
        const digest = proposalIdentity(command);
        if (!expected.has(digest)) continue;
        const matches = exact.get(digest) ?? [];
        matches.push({ candidateId: candidate.candidate, command });
        exact.set(digest, matches);
      } catch {
        continue;
      }
    }
    if (page.length < showcaseLimits.reviewPage) return exact;
    after = page[page.length - 1]!.candidate;
  }
  return null;
}

export async function prepareShowcaseBangumiGameGenres(input: {
  sourceAlias: string;
  records: readonly SourceRecord[];
  bindings: Pick<RecordBindings, 'claim' | 'candidates'>;
  port: Pick<ReviewedCataloguePort, 'reviewedCandidates'>;
  adapter: ReturnType<typeof createShowcaseBangumiGameGenreLookup>;
  lookupDiagnostics: readonly BangumiGameGenreDiagnostic[];
}): Promise<BangumiGameGenrePublication> {
  const gameRecords = input.records.filter((row) => {
    const type = row.payload.type;
    return type === 4 && typeof row.payload.infobox === 'string';
  });
  const ownerKeys = gameRecords.map((row) => row.key);
  const diagnostics = new Map(
    uniqueDiagnostics(input.lookupDiagnostics).map((item) => [`${item.sourceKey}\0${item.path}`, item]),
  );
  const acknowledgements: ShowcaseAcknowledgement[] = [];
  const registration = createSelectedFamilySourceRegistration('bangumi', input.sourceAlias);

  for (const row of gameRecords) {
    const mapping = bangumiGameSourceGenres({ type: 4, infobox: String(row.payload.infobox) });
    if (!mapping.requirements.length) continue;
    const owner = { source: input.sourceAlias, external_id: row.key };
    const claim = input.bindings.claim(owner);
    if (claim?.state !== 'bound' || !uuid.test(claim.subject)) {
      diagnostics.set(`${row.key}\0/claim`, diagnostic(row.key, '/claim', 'source-claim-unavailable'));
      continue;
    }
    const resolvedReferences: Record<string, string> = {};
    for (const requirement of mapping.requirements) {
      const binding = input.adapter.bindingFor(requirement.literal);
      if (binding) resolvedReferences[bangumiGameSourceGenreReference(requirement.literal)] = binding.id;
    }
    const conversion = registration.convert(
      { external_id: row.key, record_revision: row.revision ?? 'unversioned', record: row.payload },
      { source: input.sourceAlias, subjectId: claim.subject, resolvedReferences },
    );
    const proposals = conversion.proposals.filter(
      (command): command is GenreProposal =>
        command.op === 'propose' && command.statement.property.id === 'schema:genre',
    );
    if (!proposals.length) continue;
    const local = readOwnedGenreProposals(input.bindings, owner, claim.subject, proposals);
    if (!local) {
      diagnostics.set(`${row.key}\0/candidate`, diagnostic(row.key, '/candidate', 'candidate-unavailable'));
      continue;
    }
    for (const proposal of proposals) {
      const slot = relationSlot(proposal.statement);
      if (!slot) continue;
      let page: CandidatePage;
      try {
        page = await readCurrentCandidatePages(input.port, claim.subject, 'schema:genre', { slot });
      } catch (error) {
        if (error instanceof ImportTransportError || error instanceof TypeError) {
          diagnostics.set(`${row.key}\0/candidate`, diagnostic(row.key, '/candidate', 'candidate-unavailable'));
          continue;
        }
        throw error;
      }
      if (!page.complete) {
        diagnostics.set(`${row.key}\0/candidate`, diagnostic(row.key, '/candidate', 'candidate-unavailable'));
        continue;
      }
      const current = new Map(page.candidates.map((candidate) => [candidate.id, candidate]));
      const live = (local.get(proposalIdentity(proposal)) ?? []).filter((entry) => {
        const candidate = current.get(entry.candidateId);
        return (
          candidate !== undefined &&
          showcaseSourceMatches(candidate.source, proposal.source) &&
          sameStatementProvenance(candidate.statement, proposal.statement) &&
          'retracted' in candidate &&
          candidate.retracted === null &&
          'retraction' in candidate &&
          candidate.retraction === null &&
          candidate.decision !== 'rejected' &&
          candidate.rank !== 'deprecated'
        );
      });
      if (live.length !== 1) {
        const path = mapping.requirements.find(
          (item) =>
            proposal.statement.value.type === 'value' &&
            input.adapter.bindingFor(item.literal)?.id === proposal.statement.value.content,
        )?.pointer;
        diagnostics.set(
          `${row.key}\0${path ?? '/candidate'}`,
          diagnostic(row.key, path ?? '/candidate', 'candidate-not-current'),
        );
        continue;
      }
      const owned = live[0]!;
      acknowledgements.push({
        command: owned.command,
        subjectId: claim.subject,
        candidateId: owned.candidateId,
        commandDigest: showcaseDigest(owned.command),
      });
      for (const requirement of mapping.requirements)
        if (
          proposal.statement.value.type === 'value' &&
          proposal.statement.value.content === input.adapter.bindingFor(requirement.literal)?.id
        )
          diagnostics.delete(`${row.key}\0${requirement.pointer}`);
    }
  }

  return {
    acknowledgements,
    candidateIds: [...new Set(acknowledgements.map((ack) => ack.candidateId!).filter(Boolean))].sort(),
    ownerKeys,
    diagnostics: uniqueDiagnostics([...diagnostics.values()]),
  };
}
