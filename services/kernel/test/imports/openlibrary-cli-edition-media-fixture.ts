import { fixtureFetch } from './native-observations.ts';
import { expect } from 'bun:test';
import { Database } from 'bun:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportJWK, generateKeyPair } from 'jose';
import type { BatchCommand, BatchWriteRequest, BatchWriteResult } from '@rezics/definitions/bulk';
import type { MediaImportAccepted, MediaImportRequest } from '@rezics/definitions/media-import';
import { bundledRelease, bundledDigest } from '@rezics/definitions/bundled';
import { converter_revision } from '../../../../packages/conversion/src/open-library.ts';
import { runImportCli } from '../../../importer/src/cli.ts';
import type { RecordRow } from '../../../importer/src/runtime/record-store.ts';
import type { Subject } from '../../../../specs/semantic-driver.ts';
import { CONTENT_WORKFLOWS } from '../../src/content/work-contract.ts';
import type { CandidateObservation, CandidatePageResult } from '../../src/semantic/candidate-contract.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { Statement } from '../../src/semantic/item.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { openApiRuntime } from './api-runtime.ts';
import { openApiObserver } from './api-observer.ts';
import { identitySupport } from './identity-fixture.ts';
import workSource from '../../../../specs/fixtures/imports/open-library/work.json';
import editionSource from '../../../../specs/fixtures/imports/open-library/edition.json';
import pageEditionSource from '../../../../specs/fixtures/imports/open-library/edition-number-of-pages.json';
import pageRefreshSource from '../../../../specs/fixtures/imports/open-library/edition-number-of-pages-refresh.synthetic.json';
import pageFenceSource from '../../../../specs/fixtures/imports/open-library/edition-number-of-pages-fence.synthetic.json';
import pageWorkSource from '../../../../specs/fixtures/imports/open-library/work-number-of-pages.json';

type Candidate = Extract<CandidateObservation, { statement: Statement }>;
type Exchange = {
  source: string;
  method: string;
  path: string;
  key: string | null;
  bytes: string;
  status: number;
  body: string;
};
type Journal = { key: string; bytes: string; acknowledgement: string | null };
type OpenLibraryRow = {
  type: { key: string };
  key: string;
  revision: number;
  last_modified: { value: string };
};
type InvokeOptions = {
  loseResponse?: (exchange: Exchange) => boolean;
  onLost?: (exchange: Exchange) => void;
};
const own = 'edition-books';
const foreign = 'independent-books';
const relation = 'schema:exampleOfWork';

/** One CLI-owned SQLite ledger, one native application/Auth/worker world. Only
 * provider image bytes and object storage are external doubles. */
export async function runOpenLibraryEditionMediaJourney() {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65536 });
  let directory: string | undefined;
  const close = async () => {
    try {
      await runtime.close();
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  };
  try {
    directory = await mkdtemp(join(tmpdir(), 'openlibrary-edition-cli-'));
    const state = join(directory, 'state.sqlite');
    const keyPath = join(directory, 'account.jwk');
    const identity = runtime.identity;
    const support = identitySupport(identity);
    const editor = await openApiObserver(runtime);
    await support.renewManagement();
    const kid = randomUUID();
    const keys = await generateKeyPair('ES256', { extractable: true });
    const staged = await identity.auth.internal.stageCredentialEffect({
      key: kid,
      subjectAccountId: identity.bulk.accountId,
      headers: support.managementHeaders,
      credential: { kind: 'key', kid, publicJwk: { ...(await exportJWK(keys.publicKey)), kid } },
    });
    const effect = {
      key: staged.key,
      effectRef: staged.effectRef,
      subjectAccountId: identity.bulk.accountId,
      headers: support.managementHeaders,
    };
    const approval = await identity.auth.internal.approveCredentialEffect(effect);
    await identity.auth.internal.applyCredentialEffect({ ...effect, authorization: approval.reference });
    await writeFile(keyPath, JSON.stringify({ ...(await exportJWK(keys.privateKey)), kid, alg: 'ES256' }), {
      mode: 0o600,
    });

    // These are honestly synthetic additions to the checked-in bibliographic
    // fixtures, retaining revisions 7/11 and their native 2025 modification dates.
    const work = structuredClone(workSource);
    const edition = {
      ...structuredClone(editionSource),
      languages: [{ key: '/languages/eng' }],
      covers: [900000002, 900000003, -1],
    };
    const pageEdition = structuredClone(pageEditionSource.record);
    const pageEditionRefresh = structuredClone(pageRefreshSource.record);
    const pageEditionFenced = structuredClone(pageFenceSource.record);
    const pageWork = structuredClone(pageWorkSource.record);
    const unrelatedWork = { ...work, covers: [] };
    const coverUrls = [...work.covers, ...edition.covers]
      .filter((id) => id !== -1)
      .map((id) => `https://covers.openlibrary.org/b/id/${id}-L.jpg`);
    for (const url of coverUrls) await runtime.mediaBoundary.source(url);

    const auth = new URL(identity.auth.verifier.jwksUrl).origin;
    const api = 'https://kernel.import.test';
    const exchanges: Exchange[] = [];
    const publicReads: { path: string; status: number; body: unknown }[] = [];
    const acceptedMedia = new Set<string>();
    const drained = new Set<string>();
    let scheduling = Promise.resolve();
    const coordinators: { source: string; converterModule: string; decoderModule: string }[] = [];

    async function writeDump(name: string, records: readonly OpenLibraryRow[]) {
      const dump = join(directory!, `${name}.tsv`);
      const bytes =
        records
          .map((record) =>
            [record.type.key, record.key, record.revision, record.last_modified.value, JSON.stringify(record)].join(
              '\t',
            ),
          )
          .join('\n') + '\n';
      await writeFile(dump, bytes, { mode: 0o600 });
      return dump;
    }

    async function invoke(source: string, records: readonly OpenLibraryRow[], options: InvokeOptions = {}) {
      const dump = await writeDump(source, records);
      let hasSealedRun: (() => boolean) | undefined;
      const start = exchanges.length;
      const result = await runImportCli(
        [
          '--source',
          'openlibrary',
          '--source-alias',
          source,
          '--dump',
          dump,
          '--state',
          state,
          '--api',
          api,
          '--auth',
          auth,
          '--account-key',
          keyPath,
          '--account',
          identity.bulk.accountId,
          '--client',
          identity.client.clientId,
        ],
        {
          observer: {
            onAccountKey(path, observation) {
              expect(path).toBe(keyPath);
              expect(observation.regularFile).toBe(true);
              expect(observation.mode & 0o777).toBe(0o600);
            },
            onCoordinator({ importer, registration, converterModule, decoderModule }) {
              expect(registration.source).toBe(source);
              expect(registration.converter_revision).toBe(converter_revision);
              coordinators.push({ source: registration.source, converterModule, decoderModule });
              // A reopen can deliver a generation sealed by a previous invocation.
              hasSealedRun = () => {
                const active = importer.session.store.peekActive(source);
                return active?.status === 'ready' || active?.status === 'finalizing';
              };
            },
          },
          fetch: fixtureFetch(async (input: Request | string | URL, init?: RequestInit) => {
            const request = input instanceof Request ? input : new Request(input, init);
            const url = new URL(request.url);
            if (url.origin === auth) return support.host.service.handler(request);
            expect(url.origin).toBe(api);
            expect(request.headers.has('cookie')).toBe(false);
            const bytes = await request.clone().text();
            if (request.method !== 'GET') expect(hasSealedRun?.()).toBe(true);
            if (url.pathname === '/v1/subjects:batchWrite') {
              for (const command of (JSON.parse(bytes) as BatchWriteRequest).commands) {
                expect(command.source.source).toBe(source);
                // The existing native receipt observer needs only this captured locator.
                runtime.commands.set(command.key, { command, actor: identity.bulk.accountId });
              }
            }
            const statusId = /^\/v1\/media\/([^/]+):importStatus$/.exec(url.pathname)?.[1];
            if (statusId && acceptedMedia.has(statusId) && !drained.has(statusId)) {
              // Schedule the registered worker at an actual reservation anchor;
              // the response below still comes from the unchanged native API.
              scheduling = scheduling.then(async () => {
                if (drained.has(statusId)) return;
                await runtime.mediaBoundary.drain({ mediaIds: [statusId], maxJobs: 16, signal: request.signal });
                drained.add(statusId);
              });
              await scheduling;
            }
            const response = await runtime.replay(request);
            const body = await response.clone().text();
            const exchange = {
              source,
              method: request.method,
              path: url.pathname,
              key: request.headers.get('idempotency-key'),
              bytes,
              status: response.status,
              body,
            } satisfies Exchange;
            exchanges.push(exchange);
            if (url.pathname === '/v1/media:importFromUrl' && response.status === 202)
              acceptedMedia.add((JSON.parse(body) as MediaImportAccepted).media.id);
            if (options.loseResponse?.(exchange)) {
              options.onLost?.(exchange);
              throw new TypeError('Connection closed after the committed response was lost');
            }
            return response;
          }),
        },
      );
      if (options.onLost) expect(result.code, JSON.stringify(result)).not.toBe(0);
      else expect(result.code, JSON.stringify(result)).toBe(0);
      expect(result.openHandles).toBe(0);
      for (const exchange of exchanges.slice(start)) {
        expect(exchange.status, `${exchange.path}: ${exchange.body}`).toBeLessThan(400);
        if (exchange.path === '/v1/subjects:batchWrite')
          for (const entry of (JSON.parse(exchange.body) as BatchWriteResult).results)
            expect(entry.status, JSON.stringify(entry)).toBeLessThan(400);
      }
      return result;
    }

    function local<T>(read: (db: Database) => T): T {
      const db = new Database(state, { readonly: true });
      try {
        return read(db);
      } finally {
        db.close();
      }
    }
    function baseline(source: string, key: string) {
      return local((db) => {
        const pointer = db.query('SELECT generation,present_count FROM run_sources WHERE source=?').get(source) as {
          generation: string;
          present_count: number;
        };
        const entry = db
          .query('SELECT row_json,projection_json FROM run_entries WHERE source=? AND run_id=? AND record_key=?')
          .get(source, pointer.generation, key) as { row_json: string; projection_json: string };
        expect(entry).toBeDefined();
        return {
          pointer,
          row: JSON.parse(entry.row_json) as RecordRow,
          projection: JSON.parse(entry.projection_json) as { normalizedRecord: { authors: { key: string }[] } },
        };
      });
    }
    const commands = () =>
      exchanges
        .filter((e) => e.path === '/v1/subjects:batchWrite')
        .flatMap((e) => (JSON.parse(e.bytes) as BatchWriteRequest).commands);
    function claim(source: string, key: string) {
      const create = commands().find(
        (c) => c.op === 'create' && c.source.source === source && c.source.external_id === key,
      );
      if (!create) throw new Error('Missing captured bootstrap request');
      const reply = exchanges
        .filter((e) => e.path === '/v1/subjects:batchWrite')
        .flatMap((e) => (JSON.parse(e.body) as BatchWriteResult).results)
        .find((r) => r.key === create.key);
      if (!reply || !('value' in reply) || !('id' in reply.value)) throw new Error('Missing native bootstrap reply');
      const binding = local((db) =>
        db.query('SELECT state,subject FROM binding_records WHERE source=? AND external_id=?').get(source, key),
      );
      expect(binding).toEqual({ state: 'bound', subject: reply.value.id });
      return reply.value.id;
    }
    async function bootstrapFor(source: string, externalId: string) {
      const create = commands().find(
        (c) => c.op === 'create' && c.source.source === source && c.source.external_id === externalId,
      )!;
      const journal = local(
        (db) =>
          db
            .query('SELECT key,bytes,acknowledgement FROM binding_journal WHERE source=? AND external_id=? AND key=?')
            .get(source, externalId, create.key) as Journal,
      );
      const receipt = await runtime.receipt(create.key);
      expect(receipt).toBeString();
      expect(journal.acknowledgement).not.toBeNull();
      const locator = JSON.parse(receipt!);
      const persisted = await runtime.database.admin.query(
        'SELECT transaction_id,response FROM core.receipt WHERE partition_no=$1 AND principal_kind=$2 AND principal_id=$3 AND command_kind=$4 AND idempotency_key=$5',
        [
          locator.partition_no,
          locator.principal_kind,
          locator.principal_id,
          locator.command_kind,
          locator.idempotency_key,
        ],
      );
      expect(persisted.rows).toHaveLength(1);
      return { journal, receipt, persisted: persisted.rows[0] };
    }
    const bootstrap = () => bootstrapFor(own, edition.key);
    async function pageProposal(source: string, externalId: string, amount: string) {
      const command = commands().find(
        (candidate): candidate is Extract<BatchCommand, { op: 'propose' }> =>
          candidate.op === 'propose' &&
          candidate.source.source === source &&
          candidate.source.external_id === externalId &&
          candidate.statement.property.id === 'schema:numberOfPages' &&
          candidate.statement.value.type === 'value' &&
          typeof candidate.statement.value.content === 'object' &&
          candidate.statement.value.content !== null &&
          (candidate.statement.value.content as { amount?: unknown }).amount === amount,
      );
      if (!command) throw new Error(`Missing ${amount} page-count proposal`);
      const journal = local(
        (db) =>
          db
            .query('SELECT key,bytes,acknowledgement FROM binding_journal WHERE source=? AND external_id=? AND key=?')
            .get(source, externalId, command.key) as Journal,
      );
      const receipt = await runtime.receipt(command.key);
      expect(receipt).toBeString();
      expect(journal.acknowledgement).not.toBeNull();
      return { command, journal, receipt };
    }
    const pageCountCommand = (exchange: Exchange, amount: string) => {
      if (exchange.path !== '/v1/subjects:batchWrite') return undefined;
      return (JSON.parse(exchange.bytes) as BatchWriteRequest).commands.find(
        (command): command is Extract<BatchCommand, { op: 'propose' }> =>
          command.op === 'propose' &&
          command.statement.property.id === 'schema:numberOfPages' &&
          command.statement.value.type === 'value' &&
          typeof command.statement.value.content === 'object' &&
          command.statement.value.content !== null &&
          (command.statement.value.content as { amount?: unknown }).amount === amount,
      );
    };
    async function candidatePage(id: string, property: string, target?: string) {
      const response = await editor.http(
        `/v1/subjects/${id}/candidates?${new URLSearchParams({ property, context: GLOBAL_CONTEXT, limit: '100', ...(target ? { target } : {}) })}`,
      );
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(response.body.next).toBeNull();
      return {
        candidates: response.body.candidates as Candidate[],
        adoption: response.body.adoption as CandidatePageResult['adoption'],
      };
    }
    async function candidates(id: string, property: string, target?: string) {
      return (await candidatePage(id, property, target)).candidates;
    }
    async function select(id: string, property: string, rows: Candidate[], target?: string, expectedHead?: number) {
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        if (row.decision === 'accepted') continue;
        const response = await editor.http(`/v1/subjects/${id}/candidates/${row.id}:accept`, {
          context: GLOBAL_CONTEXT,
          expected_head: null,
        });
        expect(response.status, JSON.stringify(response.body)).toBe(200);
      }
      const adopted = await editor.http(`/v1/subjects/${id}:adopt`, {
        context: GLOBAL_CONTEXT,
        property,
        ...(target ? { target } : {}),
        mode: 'replace',
        selection: rows.map((row) => ({ candidate: row.id, rank: 'normal' })),
        expected_head: expectedHead ?? null,
      });
      expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
      return (adopted.body.adoption as { head: number }).head;
    }
    async function subject(id: string) {
      const path = `/v1/subjects/${id}`;
      const response = await runtime.request(path);
      const body = (await response.json()) as { subject: Subject };
      publicReads.push({ path, status: response.status, body });
      expect(response.status, JSON.stringify(body)).toBe(200);
      return body.subject;
    }
    const pageAmount = (candidate: Candidate) => {
      const value = candidate.statement.value;
      if (value.type !== 'value' || typeof value.content !== 'object' || value.content === null) return undefined;
      return (value.content as { amount?: unknown }).amount;
    };

    await invoke(foreign, [unrelatedWork]);
    const foreignWorkId = claim(foreign, work.key);
    const foreignBaseline = baseline(foreign, work.key);
    const initial = await invoke(own, [edition]);
    const editionId = claim(own, edition.key);
    const originalBootstrapBefore = await bootstrap();
    const initialBaseline = baseline(own, edition.key);
    const unresolved = await candidates(editionId, relation);
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]!.statement.value).toEqual({ type: 'somevalue' });
    const author = await candidates(editionId, 'schema:author');
    expect(author).toHaveLength(1);
    expect(author[0]!.statement.value).toEqual({ type: 'somevalue' });
    // Capture the full source citation from the persisted normalized row, and
    // independently check its native unresolved identifier qualifier.
    const unresolvedAuthorCitation = initialBaseline.projection.normalizedRecord.authors[0]!.key;
    expect(author[0]!.statement.qualifiers).toContainEqual({
      property: { id: 'wdt:P648', data_type: 'external-id' },
      value: { type: 'value', content: unresolvedAuthorCitation.split('/').at(-1)! },
    });
    const workImport = await invoke(own, [edition, work]);
    const workId = claim(own, work.key);
    const learnedRefresh = await invoke(own, [edition, work]);
    const learnedBaseline = baseline(own, edition.key);
    expect(learnedBaseline.row).toEqual(initialBaseline.row);
    expect(baseline(foreign, work.key)).toEqual(foreignBaseline);
    const resolved = await candidates(editionId, relation, workId);
    expect(resolved).toHaveLength(1);
    expect(resolved[0]!.statement.value).toEqual({ type: 'value', content: workId });

    // The observed source pair joins the same alias snapshot as the original
    // synthetic lifecycle. A second ordinary run resolves its exact work link.
    const pageRows = [edition, work, pageEdition, pageWork];
    const pageImport = await invoke(own, pageRows);
    const pageResolve = await invoke(own, pageRows);
    expect(pageImport.code).toBe(0);
    expect(pageResolve.code).toBe(0);
    const pageEditionId = claim(own, pageEdition.key);
    const pageWorkId = claim(own, pageWork.key);
    const pageBootstrapBefore = await bootstrapFor(own, pageEdition.key);
    const pageCountCandidates = await candidates(pageEditionId, 'schema:numberOfPages');
    const pageCount96 = pageCountCandidates.find((candidate) => pageAmount(candidate) === '+96');
    expect(pageCount96).toBeDefined();
    expect(pageCount96!.statement.value).toEqual({
      type: 'value',
      content: { amount: '+96', unit: '1' },
    });
    const pageCount96Citation = pageCount96!.statement.references[0]?.parts.map(({ property, value }) => ({
      property: { id: property.id },
      value,
    }));
    expect(pageCount96Citation).toEqual(
      expect.arrayContaining([
        {
          property: { id: 'schema:url' },
          value: { type: 'value', content: 'https://openlibrary.org/books/OL7353617M.json' },
        },
        { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL7353617M' } },
        { property: { id: 'schema:version' }, value: { type: 'value', content: '28' } },
      ]),
    );
    const pageWorkRead = await subject(pageWorkId);
    expect(pageWorkRead.type).toBe('schema:Book');
    expect(pageWorkRead.statements).not.toHaveProperty('schema:numberOfPages');
    expect(pageWorkRead.statements).not.toHaveProperty('schema:wordCount');
    const refusedSelection = await runtime.request(
      `/v1/subjects/${pageEditionId}/candidates/${pageCount96!.id}:accept`,
      { context: GLOBAL_CONTEXT, expected_head: null },
      identity.ordinary.bearer,
    );
    expect(refusedSelection.status, await refusedSelection.text()).toBe(403);
    expect((await subject(pageEditionId)).statements).not.toHaveProperty('schema:numberOfPages');

    await select(editionId, relation, resolved, workId);
    for (const property of ['schema:author', 'schema:isbn', 'schema:inLanguage', 'schema:image'])
      await select(editionId, property, await candidates(editionId, property));
    const pageWorkRelation = await candidates(pageEditionId, relation, pageWorkId);
    expect(pageWorkRelation).toHaveLength(1);
    await select(pageEditionId, relation, pageWorkRelation, pageWorkId);
    const firstPageHead = await select(pageEditionId, 'schema:numberOfPages', [pageCount96!]);
    const firstPageSelection = await subject(pageEditionId);
    const pageCountBeforeRefresh = firstPageSelection.statements['schema:numberOfPages']?.[0]?.value.content;
    const pageWorkRelationValue = firstPageSelection.statements[relation]?.[0]?.value.content;
    const mediaReceiptsBeforeRefresh = exchanges
      .filter((exchange) => exchange.path === '/v1/media:importFromUrl')
      .map(({ method, key, bytes, status, body }) => ({ method, key, bytes, status, body }));
    expect(pageCountBeforeRefresh).toEqual({
      amount: '+96',
      unit: '1',
    });

    const pageProposal96Before = await pageProposal(own, pageEdition.key, '+96');
    // A human independently corrects the exact published edition using a fixture citation.
    const correctionValue = { type: 'value', content: { amount: '+100', unit: '1' } };
    const correctionCitation = {
      property: { id: 'schema:url' },
      value: { type: 'value', content: 'https://catalogue.example.test/edition-evidence/OL7353617M' },
    };
    const correction = await editor.http(`/v1/subjects/${pageEditionId}/candidates`, {
      statement: {
        property: { id: 'schema:numberOfPages' },
        value: correctionValue,
        references: [{ parts: [correctionCitation] }],
      },
    });
    expect(correction.status, JSON.stringify(correction.body)).toBe(201);
    const editorialCandidate = (await candidates(pageEditionId, 'schema:numberOfPages')).find(
      (candidate) => candidate.id === correction.body.candidate,
    );
    expect(editorialCandidate).toBeDefined();
    expect(editorialCandidate!.source).toBeNull();
    expect(editorialCandidate!.statement.references[0]?.parts).toMatchObject([correctionCitation]);
    const editorialHead = await select(
      pageEditionId,
      'schema:numberOfPages',
      [editorialCandidate!],
      undefined,
      firstPageHead,
    );
    const selectedCorrection = (await subject(pageEditionId)).statements['schema:numberOfPages'];
    expect(selectedCorrection).toHaveLength(1);
    expect(selectedCorrection![0]).toMatchObject({ id: editorialCandidate!.id, value: correctionValue });

    const pageRefreshRows = [edition, work, pageEditionRefresh, pageWork];
    const previewDirs = [];
    for (const [name, rows] of [
      ['before', pageRows],
      ['incoming', pageRefreshRows],
    ] as const) {
      const dump = await writeDump(name, rows);
      const output = join(directory, `preview-${name}`);
      const preview = await runImportCli([
        'preview',
        '--source',
        'openlibrary',
        '--source-alias',
        own,
        '--dump',
        dump,
        '--baseline',
        state,
        '--output-dir',
        output,
      ]);
      expect(preview.code, preview.stderr).toBe(0);
      previewDirs.push(output);
    }
    const comparisonDir = join(directory, 'page-count-comparison');
    const previewReads: string[] = [];
    const previewFetch = fixtureFetch(async (value, init) => {
      const request = new Request(value, init);
      const url = new URL(request.url);
      expect(url.origin).toBe(api);
      expect(request.method).toBe('GET');
      expect(request.headers.has('authorization')).toBe(false);
      expect(request.headers.has('cookie')).toBe(false);
      previewReads.push(url.pathname);
      return runtime.replay(request);
    });
    const reviewArgs = ['--record', pageEdition.key, '--state', state, '--api', api, '--json'];
    const firstReview = await runImportCli(
      ['compare', '--left', previewDirs[0]!, '--right', previewDirs[1]!, '--output-dir', comparisonDir, ...reviewArgs],
      { fetch: previewFetch },
    );
    expect(firstReview.code, firstReview.stdout + firstReview.stderr).toBe(0);
    const previewReview = JSON.parse(firstReview.stdout).editionReview;
    expect(previewReview).toMatchObject({
      property: 'schema:numberOfPages',
      previous: {
        source: own,
        record: pageEdition.key,
        revision: '28',
        pages: '96',
        digest: pageProposal96Before.command.source.digest,
        converter: converter_revision,
      },
      incoming: { source: own, record: pageEdition.key, revision: '29', pages: '104', converter: converter_revision },
      current: {
        status: 'observed',
        subject: pageEditionId,
        statement: editorialCandidate!.id,
        pages: '100',
        origin: 'editorial',
      },
      differs: true,
      refreshEffect: 'proposal-only',
    });
    expect(previewReads).toEqual([`/v1/subjects/${pageEditionId}`, `/v1/subjects/${pageEditionId}/candidates`]);

    // The importer commits its competing observation, loses the reply, and redelivers the same request.
    const lostResponses: Exchange[] = [];
    const lostRefresh = await invoke(own, pageRefreshRows, {
      loseResponse: (exchange) => pageCountCommand(exchange, '+104') !== undefined,
      onLost: (exchange) => lostResponses.push(exchange),
    });
    expect(lostRefresh.code).not.toBe(0);
    expect(lostResponses.length, lostRefresh.stdout + lostRefresh.stderr).toBeGreaterThan(0);
    const committedLostExchange = lostResponses[0]!;
    const committedLostCommand = pageCountCommand(committedLostExchange, '+104');
    if (!committedLostCommand) throw new Error('Lost response did not contain the changed page-count operation');
    expect(committedLostCommand.op).toBe('propose');
    expect(committedLostCommand.subject).toBe(pageEditionId);
    const committedResult = (JSON.parse(committedLostExchange.body) as BatchWriteResult).results.find(
      (entry) => entry.key === committedLostCommand.key,
    );
    expect(committedResult).toBeDefined();
    expect([200, 201]).toContain(committedResult!.status);
    const committedReceipt = await runtime.receipt(committedLostCommand.key);
    expect(committedReceipt).toBeString();
    const reopenExchangeStart = exchanges.length;
    const reopenedRefresh = await invoke(own, pageRefreshRows);
    const replayedExchange = exchanges
      .slice(reopenExchangeStart)
      .find((exchange) => exchange.path === '/v1/subjects:batchWrite' && pageCountCommand(exchange, '+104'));
    expect(reopenedRefresh.code).toBe(0);
    expect(replayedExchange).toBeDefined();
    expect(replayedExchange!.method).toBe(committedLostExchange.method);
    expect(replayedExchange!.path).toBe(committedLostExchange.path);
    expect(replayedExchange!.key).toBe(committedLostExchange.key);
    expect(replayedExchange!.bytes).toBe(committedLostExchange.bytes);
    expect(pageCountCommand(replayedExchange!, '+104')).toEqual(committedLostCommand);
    expect(claim(own, pageEdition.key)).toBe(pageEditionId);
    const pageProposal104BeforeFence = await pageProposal(own, pageEdition.key, '+104');
    expect(pageProposal104BeforeFence.receipt).toBe(committedReceipt);
    const editionAfterReplay = await subject(pageEditionId);
    expect(editionAfterReplay).toMatchObject({ id: pageEditionId, type: 'bf:Instance' });
    const correctionAfterReplay = editionAfterReplay.statements['schema:numberOfPages'];
    expect(correctionAfterReplay).toEqual(selectedCorrection);
    const pageCountAfterProposal = correctionAfterReplay?.[0]?.value.content;
    expect(pageCountAfterProposal).toEqual(correctionValue.content);
    expect((await subject(pageWorkId)).statements).not.toHaveProperty('schema:numberOfPages');
    // The provider-owned relation receives new provenance with the refreshed record.
    const refreshedWorkRelation = (await candidates(pageEditionId, relation, pageWorkId)).find(
      (candidate) => candidate.source?.record_revision === '29',
    );
    expect(refreshedWorkRelation).toMatchObject({
      statement: { value: { type: 'value', content: pageWorkId } },
      rank: null,
    });

    const pageCountReview = await candidatePage(pageEditionId, 'schema:numberOfPages');
    expect(pageCountReview.adoption).toEqual({ mode: 'replace', head: editorialHead });
    const oldObservation = pageCountReview.candidates.find((candidate) => candidate.id === pageCount96!.id);
    expect(oldObservation).toMatchObject({
      source: pageProposal96Before.command.source,
      statement: { value: pageCount96!.statement.value, references: pageCount96!.statement.references },
      rank: null,
    });
    expect(oldObservation!.source).toMatchObject({ external_id: pageEdition.key, record_revision: '28' });
    const competing = pageCountReview.candidates.filter((candidate) => pageAmount(candidate) === '+104');
    expect(competing).toHaveLength(1);
    const pageCount104 = competing[0]!;
    expect(committedResult).toMatchObject({ value: { candidate: pageCount104.id, revision: pageCount104.revision } });
    expect(pageCount104).toMatchObject({ source: committedLostCommand.source, decision: null, rank: null });
    expect(pageCount104.source).toMatchObject({ external_id: pageEdition.key, record_revision: '29' });
    expect(pageCount104.source!.digest).not.toBe(oldObservation!.source!.digest);
    expect(previewReview.incoming.digest).toBe(pageCount104.source!.digest);
    const replayedResult = (JSON.parse(replayedExchange!.body) as BatchWriteResult).results.find(
      (entry) => entry.key === committedLostCommand.key,
    );
    expect(replayedResult).toMatchObject({ value: { candidate: pageCount104.id, revision: pageCount104.revision } });
    expect(pageCount104.statement.references[0]?.parts).toMatchObject(
      committedLostCommand.statement.references[0]!.parts,
    );
    const acceptedCorrection = pageCountReview.candidates.find((candidate) => candidate.id === editorialCandidate!.id);
    expect(acceptedCorrection).toMatchObject({
      source: null,
      statement: { value: correctionValue, references: editorialCandidate!.statement.references },
      decision: 'accepted',
      rank: 'normal',
      retracted: null,
    });
    const rereview = await runImportCli(['compare', '--comparison-dir', comparisonDir, ...reviewArgs], {
      fetch: previewFetch,
    });
    expect(rereview.code, rereview.stdout + rereview.stderr).toBe(0);
    expect(JSON.parse(rereview.stdout).editionReview).toMatchObject({
      previous: previewReview.previous,
      incoming: previewReview.incoming,
      current: {
        status: 'observed',
        subject: pageEditionId,
        statement: editorialCandidate!.id,
        pages: '100',
        origin: 'editorial',
      },
      differs: true,
    });
    expect(previewReads).toHaveLength(4);
    const wrongDestination = await runImportCli(
      [
        'compare',
        '--comparison-dir',
        comparisonDir,
        '--record',
        pageEdition.key,
        '--state',
        state,
        '--api',
        'https://other.import.test',
        '--json',
      ],
      { fetch: previewFetch },
    );
    expect(wrongDestination.code, wrongDestination.stdout + wrongDestination.stderr).toBe(0);
    expect(JSON.parse(wrongDestination.stdout).editionReview.current).toEqual({ status: 'not-bound' });
    expect(previewReads).toHaveLength(4);
    console.info(
      'Open Library Edition correction replay evidence',
      JSON.stringify({
        edition: pageEditionId,
        work: pageWorkId,
        preview: previewReview,
        pageCountReview,
        committedReceipt,
      }),
    );

    // Selecting the provider value still requires an explicit editorial transition.
    const providerHead = await select(pageEditionId, 'schema:numberOfPages', [pageCount104], undefined, editorialHead);
    const pageCountAfterRefreshSelection = (await subject(pageEditionId)).statements['schema:numberOfPages']?.[0]?.value
      .content;
    expect(pageCountAfterRefreshSelection).toEqual({
      amount: '+104',
      unit: '1',
    });
    await select(pageEditionId, 'schema:numberOfPages', [acceptedCorrection!], undefined, providerHead);
    const pageFence = await editor.http('/v1/sourceFences:takedown', {
      source: own,
      externalId: pageEdition.key,
      fieldGroup: 'facts',
      reason: 'Preserve the current edition page-count selection',
    });
    expect(pageFence.status, JSON.stringify(pageFence.body)).toBe(200);
    const fencedPageRefresh = await invoke(own, [edition, work, pageEditionFenced, pageWork]);
    expect(fencedPageRefresh.code).toBe(0);
    expect(claim(own, pageEdition.key)).toBe(pageEditionId);
    const factsFenceRejected120 = !(await candidates(pageEditionId, 'schema:numberOfPages')).some(
      (candidate) => pageAmount(candidate) === '+120',
    );
    expect(factsFenceRejected120).toBe(true);
    const pageCountAfterFactsFence = (await subject(pageEditionId)).statements['schema:numberOfPages']?.[0]?.value
      .content;
    expect(pageCountAfterFactsFence).toEqual(correctionValue.content);
    const pageBootstrapAfter = await bootstrapFor(own, pageEdition.key);
    const pageProposal96After = await pageProposal(own, pageEdition.key, '+96');
    const pageProposal104After = await pageProposal(own, pageEdition.key, '+104');
    expect(pageBootstrapAfter).toEqual(pageBootstrapBefore);
    expect(pageProposal96After).toEqual(pageProposal96Before);
    expect(pageProposal104After).toEqual(pageProposal104BeforeFence);
    expect(
      exchanges
        .filter((exchange) => exchange.path === '/v1/media:importFromUrl')
        .map(({ method, key, bytes, status, body }) => ({ method, key, bytes, status, body })),
    ).toEqual(mediaReceiptsBeforeRefresh);

    const links = linkProjection(runtime.database.pool);
    let caughtUp = false;
    for (let batch = 0; batch < 16; batch++) {
      const delivery = await links.run(partitionOf(routeOf(editionId)!));
      expect(delivery.status).not.toBe('stopped');
      if (delivery.status === 'read' && delivery.envelopes === 0) {
        caughtUp = true;
        break;
      }
      if (delivery.status === 'busy') await Bun.sleep(5);
    }
    expect(caughtUp).toBe(true);
    const selected = await subject(editionId);
    const resolvedWorkRelation = selected.statements[relation]![0]!.value.content;
    const isbnValues = selected.statements['schema:isbn']!.map((s) => s.value.content);
    const languageValues = selected.statements['schema:inLanguage']!.map((s) => s.value.content);
    expect(isbnValues).toEqual(['9780306406157']);
    expect(languageValues).toEqual(['en']);
    const selectedMedia = selected.statements['schema:image']!.map((s) => String(s.value.content));
    expect(selectedMedia).toHaveLength(2);
    const availableCovers = await Promise.all([...acceptedMedia].map((id) => runtime.mediaBoundary.observe(id)));
    expect(availableCovers).toHaveLength(3);
    for (const media of availableCovers) {
      expect(media.row.credit.license).toBe('LicenseRef-unknown');
      expect(media.row.credit.via?.name).toBe('Open Library');
      expect(media.row.provenance.converter_revision).toBe(converter_revision);
      expect(media.row.provenance.source).toBe(own);
      expect(media.transitions).toContain('available');
      expect(coverUrls).toContain(media.row.sourceUrl);
    }
    const downloads = availableCovers
      .filter((media) => selectedMedia.includes(media.row.id))
      .map((media) => {
        const variant = media.variants[0]!;
        return {
          media,
          variant,
          path: `/v1/media/${media.row.id}:authorizeDownload?variant=${variant.format}-${variant.width}`,
        };
      });
    for (const download of downloads) {
      const response = await editor.http(download.path);
      publicReads.push({ path: download.path, ...response });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(response.body.allowed).toBe(true);
      expect(response.body.key).toBe(download.variant.key);
      const bytes = await runtime.mediaBoundary.configuration.storage.get(download.variant.key);
      expect(bytes).toEqual(download.variant.bytes);
    }
    const mediaBeforeFence = local((db) =>
      db
        .query('SELECT key,bytes FROM binding_media WHERE source=? AND external_id=? ORDER BY key')
        .all(own, edition.key),
    );
    const beforeTrace = await runtime.mediaBoundary.capture();
    expect(beforeTrace.liveInternetRequests).toEqual([]);
    expect(beforeTrace.calls.some((call) => call.name === CONTENT_WORKFLOWS.importFromUrl)).toBe(true);
    const nativeEntryRevisionBefore = (await subject(editionId)).revision;
    for (const id of selectedMedia) {
      const taken = await editor.http(`/v1/media/${id}:takeDown`, { reason: 'Cover rights complaint' });
      expect(taken.status, JSON.stringify(taken.body)).toBe(200);
    }
    const fenced = await editor.http('/v1/sourceFences:takedown', {
      source: own,
      externalId: edition.key,
      fieldGroup: 'cover',
      reason: 'Cover rights complaint',
    });
    expect(fenced.status, JSON.stringify(fenced.body)).toBe(200);
    const fencedReopen = await invoke(own, [edition, work, pageEditionFenced, pageWork]);
    const afterFence = await subject(editionId);
    for (const download of downloads) {
      const response = await editor.http(download.path);
      publicReads.push({ path: download.path, ...response });
      expect(response.status, JSON.stringify(response.body)).toBe(404);
      expect(response.body).not.toHaveProperty('key');
    }
    const disclosedCoversAfterFence = afterFence.statements['schema:image'] ?? [];
    const nativeEntryRevisionAfter = afterFence.revision;
    const originalBootstrapAfter = await bootstrap();
    expect(baseline(own, edition.key).row).toEqual(initialBaseline.row);
    expect(
      local((db) =>
        db
          .query('SELECT key,bytes FROM binding_media WHERE source=? AND external_id=? ORDER BY key')
          .all(own, edition.key),
      ),
    ).toEqual(mediaBeforeFence);
    const afterTrace = await runtime.mediaBoundary.capture();
    expect(afterTrace.calls).toEqual(beforeTrace.calls);
    expect(afterTrace.sourceRequests).toEqual(beforeTrace.sourceRequests);
    const unavailableSentinelRequests = [
      ...exchanges
        .filter((e) => e.path === '/v1/media:importFromUrl')
        .map((e) => (JSON.parse(e.bytes) as MediaImportRequest).sourceUrl),
      ...afterTrace.sourceRequests.map((request) => request.url),
      ...afterTrace.liveInternetRequests,
    ].filter((url) => /\/b\/id\/-1-L\.jpg/u.test(url));
    const forbidden = [
      work.description.value,
      edition.notes.value,
      'PRIVATE_TEXT_SENTINEL',
      'USER_POST_SENTINEL',
      'ACCOUNT_SENTINEL',
    ];
    const disclosed = JSON.stringify({
      commands: commands(),
      publicReads,
      media: exchanges.filter((e) => e.path === '/v1/media:importFromUrl').map((e) => JSON.parse(e.bytes)),
    });
    const unknownProseOccurrences = forbidden.filter((text) => disclosed.includes(text));
    const receipts = [];
    for (const command of new Map(commands().map((c) => [c.key, c])).values()) {
      const receipt = await runtime.receipt(command.key);
      expect(receipt).toBeString();
      receipts.push({ key: command.key, receipt });
    }
    // Bounded evidence in the managed raw log; credentials never enter it.
    console.info(
      'Open Library CLI native evidence',
      JSON.stringify({
        coordinators,
        bundle: { catalogue: bundledRelease.catalogue, digest: bundledDigest, disclosed: selected.release },
        initialBaseline,
        learnedBaseline,
        editionId,
        workId,
        foreignWorkId,
        receipts,
        bootstrap: originalBootstrapAfter,
        media: availableCovers.map((m) => ({
          row: m.row,
          events: m.events,
          variants: m.variants.map((v) => ({ key: v.key, sha256: v.sha256, byteCount: v.byteCount })),
        })),
        workerCalls: afterTrace.calls,
        publicReads,
      }),
    );
    return {
      initial,
      workImport,
      learnedRefresh,
      fencedReopen,
      editionId,
      workId,
      foreignWorkId,
      editionType: selected.type,
      resolvedWorkRelation,
      unresolvedAuthorCitation,
      isbnValues,
      languageValues,
      unknownProseOccurrences,
      availableCovers,
      unavailableSentinelRequests,
      disclosedCoversAfterFence,
      nativeEntryRevisionBefore,
      nativeEntryRevisionAfter,
      originalBootstrapBefore,
      originalBootstrapAfter,
      pageImport,
      pageResolve,
      lostRefresh,
      reopenedRefresh,
      fencedPageRefresh,
      pageEditionId,
      pageWorkId,
      pageEditionType: firstPageSelection.type,
      pageWorkType: pageWorkRead.type,
      pageWorkRelation: pageWorkRelationValue,
      pageCountBeforeRefresh,
      pageCountAfterProposal,
      pageCountAfterRefreshSelection,
      pageCountAfterFactsFence,
      factsFenceRejected120,
      pageBootstrapBefore,
      pageBootstrapAfter,
      pageProposal96Before,
      pageProposal96After,
      pageProposal104BeforeFence,
      pageProposal104After,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
