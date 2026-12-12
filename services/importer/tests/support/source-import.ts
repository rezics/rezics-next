import type { SourceRecord } from '@rezics/conversion';
import type { BatchWriteRequest, BatchWriteResult } from '@rezics/definitions/bulk';
import { sourceRecordMetadataFixture } from '../transport-driver.ts';

export function vnRecord(
  average = 735,
  votes = 20,
  revision = 7,
  key = 'v123',
  title = 'Test visual novel',
): SourceRecord {
  return {
    source: 'vndb',
    key,
    revision: String(revision),
    payload: {
      vn: { id: key, olang: 'en', c_average: average, c_votecount: votes, c_rating: 900 },
      entry_meta: { id: key, revision },
      vn_titles: [{ id: key, lang: 'en', official: true, title, latin: null }],
      vn_extlinks: [],
      extlinks: [],
    },
  };
}

/** Bind one existing Subject, or allocate a separate identity per create for population tests. */
export function sourceBatchWriter(subjectId?: string) {
  let sequence = 0;
  return async (request: BatchWriteRequest): Promise<BatchWriteResult> => ({
    results: request.commands.map((command) => {
      const id = '00000000-0000-4000-8000-' + String(++sequence).padStart(12, '0');
      if (command.op === 'create')
        return { key: command.key, status: 201, value: { id: subjectId ?? id, revision: 1 } };
      if (command.op === 'propose') return { key: command.key, status: 201, value: { candidate: id, revision: 1 } };
      return { key: command.key, status: 200, value: { revision: 1 } };
    }),
  });
}

export function sourceImportFixture(subjectId?: string) {
  return {
    batchWrite: sourceBatchWriter(subjectId),
    setSourceRecordMetadata: sourceRecordMetadataFixture().setSourceRecordMetadata,
    async readFence() {
      return { fenced: false, securityRevision: null };
    },
  };
}
