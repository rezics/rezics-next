import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BatchCommand, BatchStatement, BatchWriteResult } from '@rezics/definitions/bulk';
import { bangumiPublicTagScheme, reviewedReferenceKey } from '@rezics/conversion/support';
import { emptyCrossMediaPlan, seedCrossMedia } from '../src/dev-fixtures/seed/cross-media-seed.ts';
import type { ReviewedCandidatePage } from '../src/api/import-client.ts';
import { ImportSession } from '../src/runtime/import-session.ts';
import { createReviewedCatalogueApplication } from '../src/ops/review/reviewed-catalogue-application.ts';
import { sameStatementProvenance } from '../src/runtime/statement-provenance.ts';
import { releasedReviewedVocabulary } from '../src/ops/review/reviewed-vocabulary-port.ts';
import { seedReviewedCatalogue, type ReviewedCataloguePort } from '../src/ops/review/reviewed-catalogue.ts';
import { ShowcaseJournal } from '../src/dev-fixtures/showcase/showcase-journal.ts';
import { reviewedStatementFixture } from './transport-driver.ts';

const context = '00000000-0000-8000-8000-000000000000';
test('statement provenance admits data descriptors before projecting semantic fields', () => {
  let reads = 0;
  const statement = { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://vndb.org/v2002' } };
  const accessor = Object.defineProperty({ ...statement }, 'value', {
    enumerable: true,
    get() {
      reads++;
      return statement.value;
    },
  });
  expect(sameStatementProvenance(accessor, statement)).toBe(false);
  expect(reads).toBe(0);
});
type Candidate = {
  id: string;
  subject: string;
  source: BatchCommand['source'];
  statement: BatchStatement;
  decision: 'proposed' | 'accepted' | 'rejected';
  rank: 'normal' | 'preferred' | 'deprecated' | null;
  retracted: number | null;
  head: number | null;
};
type Subject = { id: string; type: string; labels: Record<string, string>; statements: Record<string, unknown[]> };

function fakePort() {
  const subjects = new Map<string, Subject>();
  const owners = new Map<string, string>();
  const candidates = new Map<string, Candidate>();
  type Receipt = BatchWriteResult['results'][number];
  const receipts = new Map<string, { command: BatchCommand; result: Receipt }>();
  const adoptions = new Map<
    string,
    { mode: 'replace'; head: number; selection: { candidate: string; rank: 'normal' | 'preferred' }[] }
  >();
  const key = (source: string, externalId: string) => `${source}\0${externalId}`;
  const adoptionKey = (id: string, property: string) => `${id}\0${property}`;
  const candidatePage = (id: string, property: string, target?: string) => {
    const adoption = adoptions.get(adoptionKey(id, property));
    return {
      candidates: [...candidates.values()]
        .filter(
          (row) =>
            row.subject === id &&
            row.statement.property.id === property &&
            (target === undefined || (row.statement.value.type === 'value' && row.statement.value.content === target)),
        )
        .map((row) => ({
          id: row.id,
          source: row.source,
          statement: row.statement,
          decision: row.decision === 'proposed' ? null : row.decision,
          rank: row.rank,
          retracted: row.retracted,
          retraction: null,
          head: row.head,
        })),
      next: null,
      adoption: adoption ?? null,
    };
  };
  const port = {
    async batch(request: { commands: readonly BatchCommand[] }): Promise<BatchWriteResult> {
      return {
        results: request.commands.map((command) => {
          const retained = receipts.get(command.key);
          if (retained) {
            expect(command).toEqual(retained.command);
            return structuredClone(retained.result);
          }
          const retain = (result: Receipt) => {
            receipts.set(command.key, { command: structuredClone(command), result: structuredClone(result) });
            return result;
          };
          if (command.op === 'create') {
            const ownerKey = key(command.source.source, command.source.external_id);
            let id = owners.get(ownerKey);
            const created = !id;
            if (!id) {
              id = randomUUID();
              owners.set(ownerKey, id);
              subjects.set(id, { id, type: command.subject.type, labels: command.subject.labels, statements: {} });
            }
            return retain({ key: command.key, status: created ? 201 : 200, value: { id, revision: 1 } });
          }
          if (command.op === 'propose') {
            const id = randomUUID();
            candidates.set(id, {
              id,
              subject: command.subject,
              source: command.source,
              statement: command.statement,
              decision: 'proposed',
              rank: null,
              retracted: null,
              head: null,
            });
            return retain({ key: command.key, status: 201, value: { candidate: id, revision: 1 } });
          }
          const old = candidates.get(command.candidate);
          if (old) old.retracted = 1;
          return retain({ key: command.key, status: 200, value: { revision: 2 } });
        }),
      };
    },
    async setSourceRecordMetadata({ command }: { command: { metadata: unknown } }) {
      return { record: command.metadata, metadata_revision: 1, effect: 'filled' } as never;
    },
    async fence() {
      return { fenced: false, securityRevision: null };
    },
    async readReviewedSubject(id: string) {
      const subject = subjects.get(id);
      if (!subject) return { missing: true } as never;
      const statements: Record<string, unknown[]> = {};
      for (const [property, adoption] of adoptions) {
        if (!property.startsWith(`${id}\0`)) continue;
        const name = property.slice(id.length + 1);
        statements[name] = adoption.selection.flatMap(({ candidate, rank }) => {
          const row = candidates.get(candidate);
          return row && row.retracted === null ? [{ id: row.id, rank, ...row.statement }] : [];
        });
      }
      return { subject: { ...subject, context, statements } } as never;
    },
    async reviewedCandidates(id: string, query: Parameters<ReviewedCataloguePort['reviewedCandidates']>[1]) {
      return candidatePage(id, query.property, query.target) as never;
    },
    async acceptReviewedCandidate(id: string, candidate: string, body: { context: string }) {
      const row = candidates.get(candidate)!;
      row.decision = 'accepted';
      row.head = (row.head ?? 0) + 1;
      return {
        acceptance: { context: body.context, candidate, decision: 'accept', head: row.head },
        revision: row.head,
      } as never;
    },
    async adoptReviewedCandidates(
      id: string,
      body: { context: string; property: string; selection: Candidate['rank'][] },
    ) {
      const selection = body.selection as unknown as { candidate: string; rank: 'normal' | 'preferred' }[];
      const k = adoptionKey(id, body.property);
      const current = adoptions.get(k);
      const next = { mode: 'replace' as const, head: (current?.head ?? 0) + 1, selection };
      adoptions.set(k, next);
      for (const item of selection) {
        const row = candidates.get(item.candidate);
        if (row) row.rank = item.rank;
      }
      return { adoption: { context: body.context, property: body.property, ...next }, revision: next.head } as never;
    },
    async writeSourceStatistic() {
      return {};
    },
    async clearSourceStatistic() {
      return {};
    },
  };
  return { ...(port as unknown as ReviewedCataloguePort & Parameters<typeof seedCrossMedia>[2]), candidatePage };
}

test('reviewed tag binding survives deprecated history on unchanged reopen and withdraws for current conflicts', async () => {
  const directory = await mkdtemp(join(import.meta.dir, '../../../.temp/reviewed-binding-'));
  const path = join(directory, 'state.sqlite');
  const native = fakePort();
  let changed = false;
  let sourceConcept: string | undefined;
  let alternate: { subject: string; property: string; candidate: string } | undefined;
  let sameAsRank: 'deprecated' | 'preferred' = 'deprecated';
  let siblingRank: 'deprecated' | 'normal' = 'deprecated';
  let promoteSiblingOnProposalReplay = false;
  let adoptionWrites = 0;
  let readSignal: AbortSignal | undefined;
  let fenceSignal: AbortSignal | undefined;
  const port: ReviewedCataloguePort = {
    ...native,
    async batch(request, signal) {
      const result = await native.batch(request, signal);
      if (
        promoteSiblingOnProposalReplay &&
        request.commands.some(
          (command) =>
            command.op === 'propose' &&
            command.subject === alternate?.subject &&
            command.statement.property.id === alternate.property,
        )
      ) {
        promoteSiblingOnProposalReplay = false;
        siblingRank = 'normal';
      }
      return result;
    },
    async fence(...args) {
      fenceSignal = args[1];
      return native.fence(...args);
    },
    async readReviewedSubject(...args) {
      readSignal = args[1];
      const result = (await native.readReviewedSubject(...args)) as {
        subject?: { id: string; statements: Record<string, unknown[]> };
      };
      if (sourceConcept && result.subject?.id === sourceConcept)
        result.subject.statements['schema:sameAs'] = [
          {
            id: 'historical-same-as',
            rank: sameAsRank,
            property: { id: 'schema:sameAs' },
            value: { type: 'value', content: 'https://fixture.test/old-source-equivalence' },
            references: [],
          },
        ];
      if (alternate && result.subject?.id === alternate.subject && siblingRank === 'normal')
        result.subject.statements[alternate.property] = [
          ...(result.subject.statements[alternate.property] ?? []),
          {
            id: 'historical-alternative',
            rank: siblingRank,
            property: { id: alternate.property },
            value: { type: 'value', content: 'historical alternate value' },
            references: [],
          },
        ];
      return result as never;
    },
    async adoptReviewedCandidates(...args) {
      adoptionWrites++;
      return native.adoptReviewedCandidates(...args);
    },
    async reviewedCandidates(id, query) {
      const page = structuredClone(native.candidatePage(id, query.property, query.target));
      if (alternate && id === alternate.subject && query.property === alternate.property) {
        const selected = page.candidates.find((candidate) => candidate.id === alternate!.candidate);
        if (selected)
          page.candidates.push({
            ...selected,
            id: 'historical-alternative',
            decision: 'accepted',
            rank: siblingRank,
            statement: {
              ...selected.statement,
              value: { type: 'value', content: 'historical alternate value' },
            },
          });
        if (page.adoption) {
          const selection = [...page.adoption.selection, { candidate: 'historical-alternative', rank: siblingRank }];
          Object.assign(page.adoption, { selection });
        }
      }
      if (changed && page.candidates[0]) page.candidates[0].statement.references = [];
      const reply = {
        ...page,
        candidates: page.candidates.map((candidate) => ({
          ...candidate,
          statement: reviewedStatementFixture(candidate.id, 'normal', candidate.statement),
          release: 'released',
          revision: 1,
        })),
      } satisfies ReviewedCandidatePage;
      return JSON.parse(JSON.stringify(reply), (_key, value) =>
        value && typeof value === 'object' && !Array.isArray(value) ? Object.setPrototypeOf(value, null) : value,
      );
    },
  };
  const vocabulary = releasedReviewedVocabulary();
  const application = createReviewedCatalogueApplication({ vocabulary });
  const signal = new AbortController().signal;
  try {
    const result = await application.seed({ path, port, signal });
    sourceConcept = result.subjects['source-harem'];
    const firstFact = result.facts[0]!;
    alternate = {
      subject: firstFact.subject,
      property: firstFact.statement.property.id,
      candidate: firstFact.candidate,
    };
    expect(fenceSignal).toBe(signal);
    const session = new ImportSession(path);
    try {
      const inspected = await application.inspect(session.bindings, port, signal);
      expect(inspected).toMatchObject({
        state: 'bound',
        evidence: {
          binding: {
            sourceConcept: result.subjects['source-harem'],
            canonicalConcept: result.subjects['canonical-harem'],
          },
        },
      });
      const binding = {
        sourceConcept: result.subjects['source-harem']!,
        canonicalConcept: result.subjects['canonical-harem']!,
      };
      expect(await application.readBinding(session.bindings, port, signal)).toEqual(binding);
      expect(await application.resolveCurrentReviewedBangumiTagSubjects(port, binding, signal)).toEqual({
        source: { requestedId: binding.sourceConcept, currentId: binding.sourceConcept, available: true },
        canonical: { requestedId: binding.canonicalConcept, currentId: binding.canonicalConcept, available: true },
      });
      expect(readSignal).toBe(signal);
      const lookup = application.lookup(session.bindings, port);
      expect(
        await lookup.resolve({
          owner: { source: 'bangumi', external_id: '884' },
          conversion: { source: 'bangumi', normalized: { meta_tags: ['后宫'] } } as never,
          signal,
        }),
      ).toEqual({ [reviewedReferenceKey(bangumiPublicTagScheme, '后宫')]: binding.sourceConcept });

      const reopened = await application.seed({ path, port, signal });
      expect(reopened.facts.map((fact) => fact.candidate)).toEqual(result.facts.map((fact) => fact.candidate));
      expect((await application.inspect(session.bindings, port, signal)).state).toBe('bound');
      expect(await application.readBinding(session.bindings, port, signal)).toEqual(binding);

      sameAsRank = 'preferred';
      expect((await application.inspect(session.bindings, port, signal)).state).toBe('withdrawn');
      sameAsRank = 'deprecated';
      expect((await application.inspect(session.bindings, port, signal)).state).toBe('bound');

      siblingRank = 'normal';
      expect((await application.inspect(session.bindings, port, signal)).state).toBe('withdrawn');
      const beforeConflict = adoptionWrites;
      await expect(application.seed({ path, port, signal })).rejects.toThrow();
      expect(adoptionWrites).toBe(beforeConflict);

      siblingRank = 'deprecated';
      expect((await application.inspect(session.bindings, port, signal)).state).toBe('bound');
      promoteSiblingOnProposalReplay = true;
      await expect(application.seed({ path, port, signal })).rejects.toThrow(
        'Existing editorial selection must not be replaced',
      );
      expect(adoptionWrites).toBe(beforeConflict);
      siblingRank = 'deprecated';
      expect((await application.inspect(session.bindings, port, signal)).state).toBe('bound');
      const restored = await application.seed({ path, port, signal });
      expect(restored.facts.map((fact) => fact.candidate)).toEqual(result.facts.map((fact) => fact.candidate));

      changed = true;
      expect(await application.readBinding(session.bindings, port, signal)).toBeNull();
    } finally {
      session.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('default cross-media seed binds the exact editor tag and resumes unchanged facts across a current-binding outage', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'showcase-bangumi-genre-'));
  const statePath = join(directory, 'state.sqlite');
  const showcaseJournalPath = join(directory, 'showcase.sqlite');
  let showcaseJournal = new ShowcaseJournal(showcaseJournalPath);
  const port = fakePort();
  let unavailable = false;
  let sourceConcept: string | undefined;
  let failFirstContinuation = true;
  const paginatedCandidateIds = Array.from({ length: 100 }, () => randomUUID());
  const fillerStatement: BatchStatement = {
    property: { id: 'schema:keywords' },
    value: { type: 'value', content: '00000000-0000-4000-8000-000000000099' },
    references: [],
  };
  const fillerCandidates = paginatedCandidateIds.map((id, index) => ({
    id,
    source: {
      source: 'bangumi_cross_media',
      external_id: `other:${index + 1}`,
      record_revision: '1',
      digest: 'a'.repeat(64),
      converter_revision: 'bangumi@17',
      field_group: 'facts' as const,
    },
    statement: fillerStatement,
    decision: null,
    rank: null,
    retracted: null,
    retraction: null,
    head: null,
  }));
  const reviewedPort = {
    ...port,
    async reviewedCandidates(
      id: string,
      query: Parameters<ReviewedCataloguePort['reviewedCandidates']>[1],
      signal?: AbortSignal,
    ) {
      if (unavailable) throw new TypeError('Current reviewed candidate read unavailable');
      const page = (await port.reviewedCandidates(id, query, signal)) as {
        candidates: Record<string, unknown>[];
        next: string | null;
        adoption: unknown;
      };
      const selectedKeywordListing =
        sourceConcept !== undefined &&
        query.property === 'schema:keywords' &&
        page.candidates.some((candidate) => {
          const source = candidate.source as { external_id?: unknown } | null;
          return source?.external_id === '884';
        });
      if (!selectedKeywordListing) return page as never;
      if (query.cursor === 'selected-keyword-next') {
        if (failFirstContinuation) {
          failFirstContinuation = false;
          throw new TypeError('Interrupted selected keyword candidate listing');
        }
        return page as never;
      }
      return {
        ...page,
        candidates: fillerCandidates,
        next: 'selected-keyword-next',
      } as never;
    },
  } as ReviewedCataloguePort;
  const actualSelectedRecord = {
    id: 884,
    type: 2,
    name: 'CHAOS;HEAD',
    name_cn: '混沌头',
    meta_tags: ['科幻', '后宫', 'TV', '日本', '游戏改'],
  };
  const plan = emptyCrossMediaPlan();
  plan.records.bangumi.push({ source: 'bangumi', key: '884', revision: null, payload: actualSelectedRecord });
  plan.members.push({ source: 'bangumi', key: '884', kind: 'work', membership: 'family', franchise: 'steins-gate' });
  try {
    const reviewed = await seedReviewedCatalogue({ path: statePath, port: reviewedPort });
    sourceConcept = reviewed.subjects['source-harem'];
    const seed = () =>
      seedCrossMedia(
        plan,
        statePath,
        port,
        { origin: 'https://fixture.test' },
        { providers: ['bangumi'], bangumiGenrePort: reviewedPort, showcaseJournal },
      );
    const interrupted = await seed();
    expect(interrupted.bangumiGenrePublication!.candidateIds).toEqual([]);
    expect(interrupted.bangumiGenrePublication!.diagnostics).toContainEqual({
      sourceKey: '884',
      code: 'reviewed-binding-unavailable',
    });
    expect(interrupted.bangumiGenrePublication!.diagnostics).not.toContainEqual({
      sourceKey: '884',
      code: 'source-claim-unavailable',
    });
    const interruptedSession = new ImportSession(statePath);
    let firstCandidate: string | undefined;
    try {
      const keyword = interruptedSession.bindings
        .candidates({ source: 'bangumi_cross_media', external_id: '884' }, 'facts', { limit: 100 })
        .find((candidate) => {
          const command = (JSON.parse(candidate.bytes) as { commands: BatchCommand[] }).commands[0];
          return command?.op === 'propose' && command.statement.property.id === 'schema:keywords';
        });
      if (!keyword) throw new Error('Sealed selected keyword candidate identity is missing');
      expect(interruptedSession.bindings.claim({ source: 'bangumi_cross_media', external_id: '884' })).toEqual({
        state: 'bound',
        subject: keyword.subject,
      });
      firstCandidate = keyword?.candidate;
    } finally {
      interruptedSession.close();
    }
    if (!firstCandidate) throw new Error('Sealed selected keyword candidate identity is missing');
    showcaseJournal.close();
    showcaseJournal = new ShowcaseJournal(showcaseJournalPath);
    const first = await seed();
    const firstKeyword = first.bangumiGenrePublication!.acknowledgements.find(
      (entry) => entry.command.op === 'propose' && entry.command.statement.property.id === 'schema:keywords',
    )!;
    if (firstKeyword.command.op !== 'propose') throw new Error('Expected exact keyword proposal');
    expect(firstKeyword.command.source.source).toBe('bangumi_cross_media');
    expect(firstKeyword.command.statement.value).toEqual({ type: 'value', content: reviewed.subjects['source-harem'] });
    expect(firstKeyword.command.statement.qualifiers).toEqual([
      { property: { id: 'rezics:spoilerLevel' }, value: { type: 'value', content: { amount: '0', unit: '1' } } },
    ]);
    expect(firstKeyword.candidateId).toBe(firstCandidate);
    const titleSession = new ImportSession(statePath);
    let titleId: string | undefined;
    try {
      const title = titleSession.bindings
        .candidates({ source: 'bangumi_cross_media', external_id: '884' }, 'facts', { limit: 100 })
        .find((candidate) => {
          const command = (JSON.parse(candidate.bytes) as { commands: BatchCommand[] }).commands[0];
          return command?.op === 'propose' && command.statement.property.id === 'schema:name';
        });
      if (!title) throw new Error('Independent title candidate is missing');
      titleId = title.candidate;
    } finally {
      titleSession.close();
    }
    if (!titleId) throw new Error('Independent title candidate identity is missing');
    const independentTitleId = titleId;

    unavailable = true;
    const retry = await seed();
    expect(retry.bangumiGenrePublication!.candidateIds).toEqual([]);
    expect(retry.bangumiGenrePublication!.diagnostics).toContainEqual({
      sourceKey: '884',
      code: 'reviewed-binding-unavailable',
    });
    const reopened = new ImportSession(statePath);
    try {
      const local = reopened.bindings.candidates({ source: 'bangumi_cross_media', external_id: '884' }, 'facts', {
        limit: 100,
      });
      expect(local.map((candidate) => candidate.candidate)).toContain(firstCandidate);
      expect(local.map((candidate) => candidate.candidate)).toContain(independentTitleId);
    } finally {
      reopened.close();
    }

    unavailable = false;
    const recovered = await seed();
    expect(recovered.bangumiGenrePublication!.candidateIds).toContain(firstCandidate);
    expect(
      recovered
        .bangumiGenrePublication!.acknowledgements.filter(
          (entry) => entry.command.op === 'propose' && entry.command.statement.property.id === 'schema:keywords',
        )
        .map((entry) => entry.candidateId),
    ).toEqual([firstCandidate]);
  } finally {
    showcaseJournal.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
