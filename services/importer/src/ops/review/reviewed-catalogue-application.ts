import {
  observeSeedPreparation,
  seedPreparationFailure,
  type EnterSeedPreparation,
  type ReviewedBindingDetail,
  type ReviewedBindingStep,
} from '../../dev-fixtures/seed/seed-preparation.ts';
import type { Database } from 'bun:sqlite';
import type { BatchCommand, BatchStatement, BatchWriteRequest } from '@rezics/definitions/bulk';
import { bangumiPublicTagScheme, reviewedReferenceKey, sourceDigest } from '@rezics/conversion/support';
import { ImportTransportError, type ReviewedCandidatePage } from '../../api/import-client.ts';
import { ImportSession } from '../../runtime/import-session.ts';
import type { ImportIdentifierLookup } from '../../runtime/importer.ts';
import type { RecordBindings } from '../../runtime/record-bindings.ts';
import { RunStore, type Run } from '../../runtime/run-store.ts';
import { sameStatementProvenance } from '../../runtime/statement-provenance.ts';
import {
  replayInitialReviewedSelection,
  ReviewedCatalogueActions,
  reviewedCatalogueReviewAttemptBound,
} from './reviewed-catalogue-actions.ts';
import {
  assertReviewedCatalogue,
  currentReviewedCatalogueSource,
  preflightReviewedCatalogue,
  reviewedCatalogueEnvelope,
  reviewedCatalogueKey,
  reviewedCatalogueMetadata,
  reviewedCatalogueOwner,
  reviewedCatalogueRevision,
  reviewedCatalogueSeedOwner,
  reviewedCatalogueSlot,
  reviewedCatalogueSource,
  reviewedCatalogueStatement,
  sameReviewedCatalogueJson,
  type ReviewedBangumiBindingEvidence,
  type ReviewedBangumiBindingStatus,
  type ReviewedBangumiTagBinding,
  type ReviewedBangumiTagCurrentRead,
  type ReviewedCatalogueLedger,
  type ReviewedCataloguePort,
  type ReviewedCatalogueReceipt,
  type ReviewedCatalogueResult,
  throwReviewedCatalogueBatchFailure,
  type ReviewedCatalogueSeed,
  type ReviewedCatalogueSeedInput,
} from './reviewed-catalogue-contract.ts';
import type { ReviewedVocabularyPort } from './reviewed-vocabulary-port.ts';
import { remainingRequestFromPreparedCommand } from '../../dev-fixtures/seed/seed-remaining-request.ts';
import {
  currentCandidateSelection,
  readCurrentCandidatePages,
  sameAdoptionSelection,
} from '../../dev-fixtures/showcase/showcase-current-reads.ts';

type CurrentReviewedCandidate = Extract<ReviewedCandidatePage['candidates'][number], { statement: unknown }>;

function isCurrentReviewedRank(rank: unknown): rank is 'normal' | 'preferred' {
  return rank === 'normal' || rank === 'preferred';
}

async function readReviewedCandidateSelection(
  port: ReviewedCataloguePort,
  subject: string,
  property: string,
  signal?: AbortSignal,
) {
  const first = await port.reviewedCandidates(subject, reviewedCatalogueSlot(property), signal);
  if (first.next === null) {
    const candidates = first.candidates.filter(
      (candidate): candidate is CurrentReviewedCandidate => 'statement' in candidate,
    );
    return { candidates, complete: true, adoption: first.adoption, selection: currentCandidateSelection(candidates) };
  }
  let initialPage: ReviewedCandidatePage | null = first;
  const page = await readCurrentCandidatePages(
    {
      async reviewedCandidates(id, query) {
        if (initialPage) {
          const page = initialPage;
          initialPage = null;
          return page;
        }
        return port.reviewedCandidates(id, query, signal);
      },
    },
    subject,
    property,
  );
  return {
    complete: page.complete,
    adoption: page.adoption,
    // Complete listing preserves the native rows and removes deletion tombstones.
    candidates: page.candidates as CurrentReviewedCandidate[],
    selection: page.complete ? currentCandidateSelection(page.candidates) : [],
  };
}

export type ReviewedCatalogueApplication = Readonly<{
  seed(input: ReviewedCatalogueSeedInput): Promise<ReviewedCatalogueResult>;
  inspect(
    bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
    port: ReviewedCataloguePort,
    signal?: AbortSignal,
  ): Promise<ReviewedBangumiBindingStatus>;
  readBinding(
    bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
    port: ReviewedCataloguePort,
    signal?: AbortSignal,
  ): Promise<{ sourceConcept: string; canonicalConcept: string } | null>;
  resolveCurrentReviewedBangumiTagSubjects(
    port: Pick<ReviewedCataloguePort, 'readReviewedSubject'>,
    binding: ReviewedBangumiTagBinding,
    signal?: AbortSignal,
  ): Promise<ReviewedBangumiTagCurrentRead>;
  lookup(
    bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
    port: ReviewedCataloguePort,
    options?: { preserveKeywordOnUnavailable?: boolean },
  ): ImportIdentifierLookup;
}>;

class ReviewedBindingFencedError extends Error {
  constructor() {
    super('Reviewed catalogue source facts are fenced');
    this.name = 'ReviewedBindingFencedError';
  }
}

async function openFence(
  port: ReviewedCataloguePort,
  seed: { schemeURI: string; literalMember: string },
  signal?: AbortSignal,
): Promise<void> {
  const o = reviewedCatalogueOwner(seed.schemeURI, seed.literalMember);
  if ((await port.fence({ source: o.source, externalId: o.external_id, fieldGroup: 'facts' }, signal)).fenced)
    throw seedPreparationFailure(new ReviewedBindingFencedError(), 'reviewed-fence', 'source-fenced');
}

function openLedger(path: string | Database): ReviewedCatalogueLedger {
  const session = new ImportSession(path);
  return { session, store: new RunStore<BatchStatement[]>(session.store.database) };
}

async function readCurrentReviewedBangumiTagSubjects(
  port: Pick<ReviewedCataloguePort, 'readReviewedSubject'>,
  binding: ReviewedBangumiTagBinding,
  signal?: AbortSignal,
): Promise<ReviewedBangumiTagCurrentRead> {
  const read = async (requestedId: string) => {
    try {
      const subject = await port.readReviewedSubject(requestedId, signal);
      const currentId = (subject.subject as { id?: unknown }).id;
      return {
        requestedId,
        currentId: typeof currentId === 'string' ? currentId : requestedId,
        available: true,
      };
    } catch {
      return { requestedId, currentId: requestedId, available: false };
    }
  };
  return { source: await read(binding.sourceConcept), canonical: await read(binding.canonicalConcept) };
}

async function select(
  actions: ReviewedCatalogueActions,
  port: ReviewedCataloguePort,
  seed: ReviewedCatalogueSeed,
  subject: string,
  candidate: string,
  proposed: BatchStatement,
  revision: string,
  signal?: AbortSignal,
): Promise<ReviewedCatalogueReceipt> {
  assertReviewedCatalogue(proposed.value.type === 'value' && typeof proposed.value.content === 'string');
  const query = reviewedCatalogueSlot(proposed.property.id);
  const owner = reviewedCatalogueSeedOwner(seed);
  const identity = sourceDigest({
    source: reviewedCatalogueEnvelope(seed, revision),
    subject,
    candidate,
    statement: proposed,
    context: query.context,
  });
  let stale: ImportTransportError | undefined;
  let recovered: Pick<ReviewedCatalogueReceipt, 'acceptance' | 'adoption'> | undefined;
  for (let attempt = 0; attempt <= reviewedCatalogueReviewAttemptBound; attempt += 1) {
    signal?.throwIfAborted();
    await openFence(port, seed, signal);
    let action = actions.pending(identity);
    if (!action) {
      const page = await readReviewedCandidateSelection(port, subject, query.property, signal);
      assertReviewedCatalogue(page.complete, 'Reviewed catalogue candidate listing exceeds its bound');
      const row = page.candidates.find((c) => c.id === candidate);
      assertReviewedCatalogue(
        row &&
          currentReviewedCatalogueSource(row.source, seed, revision) &&
          sameStatementProvenance(row.statement, proposed) &&
          row.retracted === null &&
          row.retraction === null,
      );
      assertReviewedCatalogue(row.decision !== 'rejected' && row.rank !== 'deprecated');
      assertReviewedCatalogue(
        !page.selection.some((c) => c.candidate !== candidate),
        'Existing editorial selection must not be replaced',
      );
      assertReviewedCatalogue(
        !page.adoption || (page.adoption.mode === 'replace' && page.selection.some((c) => c.candidate === candidate)),
        'Existing editorial head requires an explicit operator decision',
      );
      const hasEditorialState =
        row.decision !== null || row.head !== null || row.rank !== null || page.adoption !== null;
      if (recovered || (hasEditorialState && !actions.hasHistory(identity))) {
        assertReviewedCatalogue(
          row.decision === 'accepted' &&
            row.head === 1 &&
            page.adoption?.mode === 'replace' &&
            page.adoption.head === 1 &&
            sameAdoptionSelection(page.selection, [{ candidate, rank: 'preferred' }]),
          'Reviewed catalogue journal recovery requires the exact initial acceptance and selection',
        );
        if (recovered) return { subject, candidate, statement: proposed, ...recovered };
        recovered = await replayInitialReviewedSelection(
          port,
          { identity, owner, subject, candidate, context: query.context, property: query.property },
          signal,
        );
        // Historical receipts still require a current source and selection read.
        continue;
      }
      const acceptance = actions.acceptance(identity);
      const adoption = actions.adoption(identity);
      if (
        acceptance &&
        row.decision === 'accepted' &&
        adoption &&
        page.adoption?.mode === 'replace' &&
        sameAdoptionSelection(page.selection, adoption.adoption.selection)
      )
        return { subject, candidate, statement: proposed, acceptance, adoption };
      if (attempt === reviewedCatalogueReviewAttemptBound) break;
      action = actions.prepare(
        identity,
        owner,
        !acceptance || row.decision !== 'accepted'
          ? { kind: 'accept', subject, candidate, body: { context: query.context, expected_head: row.head } }
          : {
              kind: 'adopt',
              subject,
              body: {
                context: query.context,
                property: query.property,
                mode: 'replace',
                // Existing normal/preferred editorial ranks belong to the current complete selection.
                selection: page.selection.length ? page.selection : [{ candidate, rank: 'preferred' }],
                expected_head: page.adoption?.head ?? null,
              },
            },
      );
    }
    if (attempt === reviewedCatalogueReviewAttemptBound) break;
    // Unknown delivery is replayed before reading a new head or deriving any replacement intent.
    await openFence(port, seed, signal);
    const result = await actions.send(action, port, signal);
    if (result.status === 'stale') stale = result.error;
  }
  throw stale ?? new Error('Reviewed catalogue review remains pending; resume from the saved ledger');
}

async function seedReviewedCatalogueWith(
  vocabulary: ReviewedVocabularyPort,
  input: ReviewedCatalogueSeedInput,
  enter: EnterSeedPreparation,
): Promise<ReviewedCatalogueResult> {
  const rows = preflightReviewedCatalogue(
    vocabulary,
    Object.hasOwn(input, 'seeds') ? input.seeds : vocabulary.inventory,
  );
  enter('reviewed-ledger');
  const owned = input.ledger ? { ledger: input.ledger, close: false } : { ledger: openLedger(input.path), close: true };
  const { session, store } = owned.ledger;
  const ownership = session.acquire(reviewedCatalogueSource);
  if (ownership === 'busy') {
    if (owned.close) session.close();
    throw seedPreparationFailure(new Error('Reviewed catalogue source is busy'), 'reviewed-ledger', 'ledger-busy');
  }
  let run: Run | null = null;
  try {
    const actions = new ReviewedCatalogueActions(session.store.database);
    const prior = store.activeRun(reviewedCatalogueSource);
    if (prior) {
      run = store.reopen(prior);
      try {
        store.seal(run, { complete: false, reason: 'truncated' });
        run = null;
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'Run is already sealed') throw error;
      }
    }
    if (!run) {
      const begun = store.begin(reviewedCatalogueSource);
      assertReviewedCatalogue(begun !== 'busy');
      run = begun;
      for (const seed of rows)
        store.stage(run, {
          row: {
            source: reviewedCatalogueSource,
            recordKey: reviewedCatalogueSeedOwner(seed).external_id,
            recordRevision: 'unversioned',
            converter_revision: vocabulary.revision,
            digest: sourceDigest(seed),
            state: 'present',
          },
          projection: seed.facts.map((f) => reviewedCatalogueStatement(f)),
        });
      assertReviewedCatalogue(store.seal(run, { complete: true }).status === 'ready');
    }
    const admitted = store.pageStaged(run, { limit: 100 });
    assertReviewedCatalogue(
      admitted.length === rows.length &&
        rows.every((seed) =>
          admitted.some(
            (entry) =>
              entry.row.recordKey === reviewedCatalogueSeedOwner(seed).external_id &&
              entry.row.digest === sourceDigest(seed) &&
              entry.row.converter_revision === vocabulary.revision &&
              entry.row.recordRevision === 'unversioned' &&
              sameReviewedCatalogueJson(
                entry.projection,
                seed.facts.map((f) => reviewedCatalogueStatement(f)),
              ),
          ),
        ),
      'Sealed reviewed inventory differs; explicit correction required',
    );
    const subjects: Record<string, string> = {};
    for (const seed of rows) {
      input.signal?.throwIfAborted();
      enter('reviewed-fence');
      await openFence(input.port, seed, input.signal);
      const o = reviewedCatalogueSeedOwner(seed);
      enter('reviewed-metadata');
      const meta = reviewedCatalogueMetadata(seed);
      const ack = await input.port.setSourceRecordMetadata(
        { command: meta.command, idempotencyKey: meta.key },
        input.signal,
      );
      if (!sameReviewedCatalogueJson(ack.record, seed.metadata))
        throw seedPreparationFailure(
          new TypeError('Reviewed catalogue input or current binding is invalid'),
          'reviewed-metadata',
          'metadata-mismatch',
        );
      enter('reviewed-create');
      const create: BatchCommand = {
        op: 'create',
        source: reviewedCatalogueEnvelope(seed, vocabulary.revision),
        key: reviewedCatalogueKey(o, 'bootstrap'),
        subject: { type: seed.type, labels: seed.labels },
      };
      const pending = session.bindings.prepare(o, sourceDigest(create), { commands: [create] });
      const result = await input.port.batch(JSON.parse(pending.bytes), input.signal);
      throwReviewedCatalogueBatchFailure(seed.key, 'bootstrap', result, remainingRequestFromPreparedCommand(create));
      session.bindings.acknowledge(o, pending.key, result);
      const claim = session.bindings.claim(o);
      assertReviewedCatalogue(claim?.state === 'bound');
      subjects[seed.key] = claim.subject;
      enter('reviewed-metadata');
      const recorded = session.bindings.metadata(o);
      if (!recorded) session.bindings.prepareMetadata(o, meta.key, sourceDigest(meta.command), meta.command);
      assertReviewedCatalogue(
        session.bindings.metadata(o)?.key === meta.key,
        'Metadata intent changed; explicit correction required',
      );
      session.bindings.acknowledgeMetadata(o, meta.key, ack);
    }
    const facts: ReviewedCatalogueReceipt[] = [];
    for (const seed of rows) {
      enter('reviewed-proposal');
      const o = reviewedCatalogueSeedOwner(seed);
      const commands: Extract<BatchCommand, { op: 'propose' }>[] = seed.facts.map((fact) => ({
        op: 'propose',
        source: reviewedCatalogueEnvelope(seed, vocabulary.revision),
        subject: subjects[seed.key]!,
        statement: reviewedCatalogueStatement(fact, subjects),
        key: reviewedCatalogueKey(o, `propose:${sourceDigest(fact)}`),
      }));
      for (const command of commands) session.bindings.prepare(o, sourceDigest(command), { commands: [command] });
      store.prepare(run, o.external_id, { commands });
      for (const command of commands) {
        enter('reviewed-fence');
        await openFence(input.port, seed, input.signal);
        enter('reviewed-proposal');
        const journal = session.bindings.journal(o, command.key);
        assertReviewedCatalogue(journal);
        const result = await input.port.batch(JSON.parse(journal.bytes), input.signal);
        throwReviewedCatalogueBatchFailure(
          seed.key,
          'proposal',
          result,
          remainingRequestFromPreparedCommand({ ...command, subject: { type: seed.type } }),
        );
        session.bindings.acknowledge(o, command.key, result);
        store.acknowledge(run, result, { recordKey: o.external_id });
        const entry = result.results[0]!;
        assertReviewedCatalogue('value' in entry && 'candidate' in entry.value);
        enter('reviewed-selection');
        facts.push(
          await select(
            actions,
            input.port,
            seed,
            subjects[seed.key]!,
            entry.value.candidate,
            command.statement,
            vocabulary.revision,
            input.signal,
          ),
        );
      }
    }
    enter('reviewed-current-read');
    const inspection = await inspectInventory(vocabulary, session.bindings, input.port, input.signal);
    if (inspection.state !== 'verified')
      throw seedPreparationFailure(
        new TypeError('Reviewed catalogue input or current binding is invalid'),
        'reviewed-current-read',
        inspection.state === 'withdrawn' ? 'binding-withdrawn' : 'binding-unavailable',
        inspection.detail,
      );
    enter('reviewed-finalize');
    let final = store.finalize(run, 100);
    while (final === 'more') final = store.finalize(run, 100);
    assertReviewedCatalogue(final === 'complete');
    return { subjects, facts };
  } finally {
    session.release(ownership);
    if (owned.close) session.close();
  }
}

async function inspectInventory(
  vocabulary: ReviewedVocabularyPort,
  bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
  port: ReviewedCataloguePort,
  signal?: AbortSignal,
): Promise<
  | {
      state: 'verified';
      binding: ReviewedBangumiBindingEvidence['binding'] | null;
      vocabulary: ReviewedBangumiBindingEvidence['vocabulary'];
    }
  | { state: 'unavailable' | 'withdrawn'; detail: ReviewedBindingDetail }
> {
  let record = '';
  let property: string | undefined;
  let step: ReviewedBindingStep = 'claim';
  const stop = (
    state: 'unavailable' | 'withdrawn',
    at: ReviewedBindingStep,
    status: ReviewedBindingDetail['status'] = 'mismatch',
  ) => ({ state, detail: { record, ...(property && { property }), step: at, status } });
  try {
    const subjects: Record<string, string> = {};
    const items: Record<
      string,
      Extract<Awaited<ReturnType<ReviewedCataloguePort['readReviewedSubject']>>, { subject: unknown }>['subject']
    > = {};
    for (const seed of vocabulary.inventory) {
      record = seed.key;
      step = 'claim';
      const claim = bindings.claim(reviewedCatalogueSeedOwner(seed));
      if (claim?.state !== 'bound') return stop('withdrawn', step);
      step = 'fence';
      await openFence(port, seed, signal);
      step = 'subject';
      const read = await port.readReviewedSubject(claim.subject, signal);
      if (
        !('subject' in read) ||
        read.subject.id !== claim.subject ||
        read.subject.type !== seed.type ||
        read.subject.context !== reviewedCatalogueSlot('schema:url').context
      )
        return stop('withdrawn', step);
      subjects[seed.key] = claim.subject;
      items[seed.key] = read.subject;
    }
    // A complete genre scheme has no Bangumi tag pair. An inventory containing either
    // side of the reviewed tag correspondence must still establish both distinct identities.
    const sourceConcept = subjects['source-harem'];
    const canonicalConcept = subjects['canonical-harem'];
    let binding: ReviewedBangumiBindingEvidence['binding'] | null = null;
    if (sourceConcept || canonicalConcept) {
      record = 'source-harem';
      if (!sourceConcept || !canonicalConcept || sourceConcept === canonicalConcept)
        return stop('withdrawn', 'distinct-concepts');
      step = 'source-equivalence';
      const sourceEquivalences = items['source-harem']!.statements['schema:sameAs'] ?? [];
      if (sourceEquivalences.some((statement) => isCurrentReviewedRank(statement.rank))) return stop('withdrawn', step);
      binding = { sourceConcept, canonicalConcept };
    }
    const vocabularyRows = new Map<
      string,
      {
        key: string;
        owner: ReturnType<typeof reviewedCatalogueSeedOwner>;
        subjectId: string;
        nativeType: 'skos:ConceptScheme' | 'skos:Concept';
        schemeURI: string;
        sourceUri: string;
        schemeKey?: string;
        facts: { candidateId: string; command: Extract<BatchCommand, { op: 'propose' }> }[];
      }
    >();
    for (const seed of vocabulary.inventory)
      for (const fact of seed.facts) {
        record = seed.key;
        property = fact.property;
        step = 'statement';
        const expected = reviewedCatalogueStatement(fact, subjects);
        assertReviewedCatalogue(expected.value.type === 'value' && typeof expected.value.content === 'string');
        step = 'candidate-page';
        const page = await readReviewedCandidateSelection(port, subjects[seed.key]!, fact.property, signal);
        if (!page.complete) return stop('unavailable', step, 'incomplete');
        if (page.adoption?.mode !== 'replace') return stop('withdrawn', 'adoption');
        step = 'candidate';
        const content = expected.value.content;
        const currentCandidates = page.candidates.filter(
          (candidate): candidate is CurrentReviewedCandidate => 'statement' in candidate,
        );
        const selected = currentCandidates.filter(
          (c) =>
            c.decision === 'accepted' &&
            isCurrentReviewedRank(c.rank) &&
            c.retracted === null &&
            c.retraction === null &&
            currentReviewedCatalogueSource(c.source, seed, vocabulary.revision) &&
            c.statement.value.type === 'value' &&
            c.statement.value.content === content,
        );
        if (selected.length !== 1) return stop('withdrawn', step);
        const candidate = selected[0]!;
        if (!sameStatementProvenance(candidate.statement, expected)) return stop('withdrawn', 'provenance');
        if (page.selection.some((c) => c.candidate !== candidate.id)) return stop('withdrawn', 'selection');
        step = 'public-statement';
        const statements = items[seed.key]!.statements[fact.property];
        if (!statements?.some((s) => s.id === candidate.id && isCurrentReviewedRank(s.rank)))
          return stop('withdrawn', step);
        step = 'acknowledgement';
        const local = bindings.candidates(reviewedCatalogueSeedOwner(seed), 'facts', { limit: 100 });
        const owned = local.find((c) => c.candidate === candidate.id && c.subject === subjects[seed.key]);
        if (!owned) return stop('withdrawn', step);
        let command: BatchCommand;
        try {
          command = (JSON.parse(owned.bytes) as BatchWriteRequest).commands[0]!;
        } catch {
          return stop('withdrawn', 'proposal-bytes', 'invalid-data');
        }
        step = 'proposal';
        if (
          command.op !== 'propose' ||
          command.key !== owned.key ||
          command.subject !== subjects[seed.key] ||
          !currentReviewedCatalogueSource(command.source, seed, vocabulary.revision) ||
          !sameStatementProvenance(command.statement, expected)
        )
          return stop('withdrawn', step);
        step = 'vocabulary';
        const entry = vocabularyRows.get(seed.key);
        if (!entry) {
          const sourceUri = seed.metadata.url;
          if (typeof sourceUri !== 'string' || !sourceUri.startsWith('https://')) return stop('withdrawn', step);
          const nativeType: ReviewedBangumiBindingEvidence['vocabulary'][number]['nativeType'] | null =
            seed.type === 'skos:Concept' ? seed.type : seed.type === 'skos:ConceptScheme' ? seed.type : null;
          if (!nativeType) return stop('withdrawn', step);
          const schemeKey =
            seed.type === 'skos:Concept'
              ? vocabulary.inventory.find(
                  (row) => row.type === 'skos:ConceptScheme' && row.schemeURI === seed.schemeURI,
                )?.key
              : undefined;
          const created: {
            key: string;
            owner: ReturnType<typeof reviewedCatalogueSeedOwner>;
            subjectId: string;
            nativeType: ReviewedBangumiBindingEvidence['vocabulary'][number]['nativeType'];
            schemeURI: string;
            sourceUri: string;
            schemeKey?: string;
            facts: { candidateId: string; command: Extract<BatchCommand, { op: 'propose' }> }[];
          } = {
            key: seed.key,
            owner: reviewedCatalogueSeedOwner(seed),
            subjectId: subjects[seed.key]!,
            nativeType,
            schemeURI: seed.schemeURI,
            sourceUri,
            ...(schemeKey ? { schemeKey } : {}),
            facts: [],
          };
          vocabularyRows.set(seed.key, created);
          created.facts.push({ candidateId: candidate.id, command });
        } else {
          entry.facts.push({ candidateId: candidate.id, command });
        }
      }
    return { state: 'verified', binding, vocabulary: [...vocabularyRows.values()] };
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof ReviewedBindingFencedError) return stop('withdrawn', step, 'fenced');
    if (error instanceof ImportTransportError) {
      const state = error.retryable || error.status === undefined || error.status >= 500 ? 'unavailable' : 'withdrawn';
      const phase = (['deadline', 'network', 'token', 'http', 'response', 'integrity'] as const).find(
        (value) => value === error.failurePhase,
      );
      const failure = stop(state, step, phase ?? 'transport');
      const problem = (
        ['semantic_not_ready', 'overloaded', 'deadline_exceeded', 'partition_unavailable'] as const
      ).find((code) => error.code === code || error.type === `https://rezics.com/problems/${code}`);
      return {
        state,
        detail: {
          ...failure.detail,
          ...(error.status !== undefined && { http: error.status }),
          ...(problem && { problem }),
        },
      };
    }
    if (error instanceof TypeError) return stop('unavailable', step, 'invalid-data');
    throw error;
  }
}

async function inspect(
  vocabulary: ReviewedVocabularyPort,
  bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
  port: ReviewedCataloguePort,
  signal?: AbortSignal,
): Promise<ReviewedBangumiBindingStatus> {
  const result = await inspectInventory(vocabulary, bindings, port, signal);
  if (result.state !== 'verified') return { state: result.state };
  if (!result.binding) return { state: 'withdrawn' };
  return { state: 'bound', evidence: { binding: result.binding, vocabulary: result.vocabulary } };
}

async function readBinding(
  vocabulary: ReviewedVocabularyPort,
  bindings: Pick<RecordBindings, 'claim' | 'candidates'>,
  port: ReviewedCataloguePort,
  signal?: AbortSignal,
): Promise<{ sourceConcept: string; canonicalConcept: string } | null> {
  const result = await inspect(vocabulary, bindings, port, signal);
  return result.state === 'bound' ? result.evidence.binding : null;
}

export function createReviewedCatalogueApplication(input: {
  vocabulary: ReviewedVocabularyPort;
}): ReviewedCatalogueApplication {
  const { vocabulary } = input;
  assertReviewedCatalogue(
    vocabulary.revision === reviewedCatalogueRevision,
    'Reviewed catalogue revision must match the released vocabulary',
  );
  return {
    seed(request) {
      return observeSeedPreparation('reviewed-inventory', (enter) =>
        seedReviewedCatalogueWith(request.vocabulary ?? vocabulary, request, enter),
      );
    },
    inspect(bindings, port, signal) {
      return inspect(vocabulary, bindings, port, signal);
    },
    readBinding(bindings, port, signal) {
      return readBinding(vocabulary, bindings, port, signal);
    },
    resolveCurrentReviewedBangumiTagSubjects(port, binding, signal) {
      return readCurrentReviewedBangumiTagSubjects(port, binding, signal);
    },
    lookup(bindings, port, options = {}) {
      return {
        async resolve({ conversion, signal }) {
          if (conversion.source !== 'bangumi' || !('normalized' in conversion)) return {};
          const record = conversion.normalized as { meta_tags?: string[] };
          if (!record.meta_tags?.includes('后宫')) return {};
          const result = await inspect(vocabulary, bindings, port, signal);
          if (result.state === 'unavailable' && options.preserveKeywordOnUnavailable)
            return { status: 'unavailable', preserveProperties: ['schema:keywords'] };
          return result.state === 'bound'
            ? { [reviewedReferenceKey(bangumiPublicTagScheme, '后宫')]: result.evidence.binding.sourceConcept }
            : {};
        },
      };
    },
  };
}

export function openReviewedCatalogueLedger(path: string | Database): ReviewedCatalogueLedger {
  return openLedger(path);
}
