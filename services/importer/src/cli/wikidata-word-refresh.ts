import type { ConversionInput, SourceRecord } from '@rezics/conversion';
import { sourceDigest } from '@rezics/conversion/support';
import type { BatchWriteRequest } from '@rezics/definitions/bulk';
import type {
  ImportConversion,
  ImportTransport,
  ImportWordCountMaintenance,
  ImportWordCountReceipt,
  ImportWordCountRequest,
  SourceRegistration,
} from '../api/import-contract.ts';
import { inspectSubject } from '../on-demand/lookup.ts';
import { DumpInputError } from '../providers/dumps/dump-input.ts';
import { DEFAULT_DUMP_RECORD_BYTES } from '../providers/dumps/dumps-bytes.ts';
import { readDump } from '../providers/dumps/dumps.ts';
import type { ImportSession } from '../runtime/import-session.ts';
import { importCliResult, type ImportCliResult } from './cli-contract.ts';
import { maintenanceCursor, maintainWordCount } from './wikidata-word-maintenance.ts';

type Refresh = {
  maintenance?: ImportWordCountMaintenance['action'];
  maintain(request: ImportWordCountRequest): Promise<ImportWordCountReceipt>;
  session: ImportSession;
  registration: SourceRegistration;
  transport: Pick<ImportTransport, 'readFence' | 'batchWrite'>;
  record: string;
  bytes: AsyncIterable<Uint8Array>;
  api: string;
  actor: { account: string; client: string; auth: string };
  fetch: typeof fetch;
  signal: AbortSignal;
};

type Head = {
  subject: string;
  revision: number;
  digest: string;
  converter: string;
  amount: string | null;
  pending_key: string | null;
};

async function oneItem(bytes: Refresh['bytes'], record: string): Promise<ConversionInput> {
  async function* bounded() {
    let remaining = DEFAULT_DUMP_RECORD_BYTES + 2;
    for await (const chunk of bytes) {
      remaining -= chunk.byteLength;
      if (remaining < 0) throw new DumpInputError('Word refresh exceeds the one-item input limit.');
      yield chunk;
    }
  }
  let item: SourceRecord | undefined;
  for await (const row of readDump('wikidata', bounded())) {
    if (item || row.key !== record) throw new DumpInputError('Expected only the requested Wikidata item.');
    item = row;
  }
  if (!item?.revision) throw new DumpInputError('Word refresh requires one item with lastrevid.');
  return { external_id: record, record_revision: item.revision, record: item.payload };
}

function wordCount(result: ImportConversion) {
  const matches = result.proposals.filter(
    (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
  );
  const proposal = matches[0];
  if (
    matches.length !== 1 ||
    proposal?.op !== 'propose' ||
    proposal.source.field_group !== 'facts' ||
    proposal.statement.qualifiers?.length ||
    proposal.statement.value.type !== 'value' ||
    result.diagnostics.some(({ pointer }) => pointer === '/claims/P6570')
  )
    return null;
  const value = proposal.statement.value.content as { amount?: unknown; unit?: unknown } | null;
  if (value?.unit !== '1' || typeof value.amount !== 'string' || !/^\+(?:0|[1-9][0-9]{0,15})$/.test(value.amount))
    return null;
  return { proposal, amount: value.amount };
}

/** Keep the field cursor separate from whole-record acknowledgement and disappearance accounting. */
export async function refreshWikidataWordCount(input: Refresh): Promise<ImportCliResult> {
  const { session, registration, api, record, transport, signal } = input;
  const { source, converter_revision: converter } = registration;
  const owner = { source, external_id: record };
  const item = input.maintenance === 'stop' ? null : await oneItem(input.bytes, record);
  const busy = () => importCliResult(5, '', 'Finish the active source import before refreshing word count.\n');
  const operation = session.beginOperation(source, { origin: api, recordFirstUse: false });
  if (operation === 'busy') return busy();
  if ('kind' in operation) throw new DumpInputError('Word refresh requires the original source destination.');
  try {
    signal.throwIfAborted();
    if (session.peekActive(operation.ownership)) return busy();
    const binding = session.bindings.claim(owner);
    if (registration.sourceKind !== 'wikidata' || binding?.state !== 'bound')
      throw new DumpInputError('Word refresh requires an existing Wikidata binding.');
    const { subject } = binding;
    const db = session.store.database;
    db.exec(`CREATE TABLE IF NOT EXISTS wikidata_word_refresh (
      source TEXT NOT NULL, record_key TEXT NOT NULL, subject TEXT NOT NULL, revision INTEGER NOT NULL,
      digest TEXT NOT NULL, converter TEXT NOT NULL, amount TEXT, pending_key TEXT,
      PRIMARY KEY (source, record_key)
    ) WITHOUT ROWID`);
    const head = db
      .query('SELECT * FROM wikidata_word_refresh WHERE source=? AND record_key=?')
      .get(source, record) as Head | null;
    if (head && (head.subject !== subject || head.converter !== converter))
      throw new DumpInputError('The word refresh binding or converter has changed.');
    const cursor = maintenanceCursor(db, source, record);
    if (cursor && (cursor.subject !== subject || cursor.converter !== converter))
      throw new DumpInputError('The maintenance binding or converter has changed.');
    if (cursor?.pending_key && !input.maintenance)
      throw new DumpInputError('Retry the unconfirmed word-count maintenance action before proposing.');
    if (head?.pending_key && input.maintenance)
      throw new DumpInputError('Retry the unconfirmed word-count proposal before maintenance.');
    const managed = {
      db,
      source,
      record,
      subject,
      converter,
      actor: sourceDigest([api, input.actor]),
      cursor,
      send: input.maintain,
      signal,
    };
    if (!item) return await maintainWordCount({ ...managed, action: 'stop', observation: null });
    const revision = Number(item.record_revision);
    const { acknowledged: base, acknowledgedProjection: projection } = session.store.key(source, record);
    const baseRevision = Number(base?.recordRevision);
    if (
      base?.state !== 'present' ||
      base.source !== source ||
      base.recordKey !== record ||
      base.converter_revision !== converter ||
      projection?.sourceKind !== 'wikidata' ||
      !Number.isSafeInteger(baseRevision) ||
      baseRevision < 1
    )
      throw new DumpInputError('Word refresh requires a current, versioned Wikidata binding.');
    if (head?.pending_key && head.revision < baseRevision)
      throw new DumpInputError('A whole-row import advanced past an unconfirmed proposal. Reconcile the receipt first.');
    if (revision < Math.max(baseRevision, head?.revision ?? 0, cursor?.revision ?? 0))
      throw new DumpInputError('Stale Wikidata revision.');

    // Only the unbound converter reports the mapped type. Its local classification is never dispatched.
    const classified = registration.convert(item, { source });
    const type = classified.proposals[0];
    if (type?.op !== 'create' || type.subject.type !== 'schema:Book')
      throw new DumpInputError('The Wikidata item must identify a Book.');
    const { digest } = classified;
    if (
      (revision === baseRevision && digest !== base.digest) ||
      (revision === head?.revision && digest !== head.digest) ||
      (revision === cursor?.revision && digest !== cursor.digest)
    )
      throw new DumpInputError('Conflicting Wikidata data at the same revision.');
    const context = { source, subjectId: subject };
    if (input.maintenance)
      return await maintainWordCount({
        ...managed,
        action: input.maintenance,
        observation: { revision, digest, count: () => wordCount(registration.convert(item, context)) },
      });
    const done = (status: string, receipt?: { candidate: string; revision?: number }) => {
      const response = {
        status,
        source,
        record,
        sourceRevision: revision,
        ...(receipt && { subjectId: subject, ...receipt }),
        ...(receipt?.revision && { kind: 'proposed-awaiting-review' }),
      };
      return importCliResult(0, JSON.stringify(response) + '\n', '');
    };
    if (!head?.pending_key && (revision === baseRevision || revision === head?.revision)) return done('unchanged');

    const next = wordCount(registration.convert(item, context));
    let previous = head?.amount ?? null;
    if (!head || head.revision < baseRevision) {
      const prior = registration.convert(
        { external_id: record, record_revision: base.recordRevision, record: projection.normalizedRecord },
        context,
      );
      if (prior.digest !== base.digest) throw new DumpInputError('The acknowledged Wikidata projection has changed.');
      previous = wordCount(prior)?.amount ?? null;
    }
    const save = (pending: string | null) =>
      db
        .query(
          `INSERT OR REPLACE INTO wikidata_word_refresh
           (source,record_key,subject,revision,digest,converter,amount,pending_key) VALUES (?,?,?,?,?,?,?,?)`,
        )
        .run(source, record, subject, revision, digest, converter, next?.amount ?? previous, pending);
    signal.throwIfAborted();
    if (!head?.pending_key && (!next || next.amount === previous)) {
      save(null);
      return done(next ? 'unchanged' : 'omitted');
    }
    if (!next) throw new DumpInputError('Retry the pending word-count proposal with its original input.');
    const signature = sourceDigest([api, input.actor, next.proposal]);
    const key = `${source}:${record}:word-count:${signature}`;
    if (head?.pending_key && head.pending_key !== key)
      throw new DumpInputError(`Retry revision ${head.revision} with the original input and service identity first.`);

    const current = await inspectSubject(subject, { apiOrigin: api, fetch: input.fetch, signal });
    if (current.kind !== 'current' || current.subject.type !== 'schema:Book')
      throw new DumpInputError('The bound Subject must still be a readable Book.');
    if ((await transport.readFence({ ...owner, field_group: 'facts' })).fenced)
      throw new DumpInputError('The Wikidata facts group is fenced.');
    signal.throwIfAborted();
    const journal = db
      .transaction(() => {
        if (session.peekActive(operation.ownership)) throw new DumpInputError('A source import is active.');
        const prepared = session.bindings.prepare(owner, signature, { commands: [{ ...next.proposal, key }] });
        save(key);
        return prepared;
      })
      .immediate();
    const result = await transport.batchWrite(JSON.parse(journal.bytes) as BatchWriteRequest);
    const entry = result.results[0];
    if (!entry || 'problem' in entry || !('candidate' in entry.value))
      return importCliResult(1, '', 'Word-count proposal was not acknowledged. Retry the same revision.\n');
    db.transaction(() => {
      if (session.peekActive(operation.ownership)) throw new DumpInputError('A source import is active.');
      session.bindings.acknowledge(owner, key, result);
      save(null);
    }).immediate();
    // A reused candidate returns the current Subject revision, which may belong to a different edit.
    return entry.status === 201
      ? done('proposed', entry.value)
      : done('already-proposed', { candidate: entry.value.candidate });
  } finally {
    operation.release();
  }
}
