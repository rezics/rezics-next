import { declareBound } from '@rezics/bounds';
import type { PoolClient } from 'pg';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import publishedJob from './identity-library-serving-published-job.sql';

type ServingJob = Readonly<{
  home: number;
  jobId: string;
  epoch: string;
  scopeDigest: string;
  transactionId: string;
}>;

const operands = (job: ServingJob) => [job.home, job.jobId, job.epoch, job.scopeDigest, job.transactionId];

/** Prove publication at the admitted job home before Library rechecks the Source cut. */
export function libraryServingPublishedJob() {
  const text = publishedJob.sql;
  const textBytes = statementBytes(text);
  const uuid = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const maxValues = operands({
    home: 2147483647,
    jobId: uuid,
    epoch: '9223372036854775807',
    scopeDigest: 'f'.repeat(64),
    transactionId: uuid,
  });
  const requestBytes = textBytes + Buffer.byteLength(JSON.stringify(maxValues));
  const resultBytes = 64;
  const maxRows = 1;
  return Object.freeze({
    name: 'canonical-source-foreign-published-job',
    requestBytes,
    resultBytes,
    rows: maxRows,
    raw: false,
    bound: declareBound({
      candidateKeys: 0,
      nativeRows: 8,
      identityMetadataRows: 0,
      emptySeeks: 8,
      nativePoints: 8,
      witnessKeys: 0,
      statements: 1,
      bytes: requestBytes + resultBytes,
      engineRequests: 0,
    }),
    prepare(job: ServingJob) {
      const values = operands(job);
      if (textBytes + Buffer.byteLength(JSON.stringify(values)) > requestBytes)
        throw new TypeError('Canonical Source statement exceeds its request bound');
      return async (client: Pick<PoolClient, 'query'>, deadline: number) => {
        const config = { text, values: [...values], query_timeout: Math.max(1, deadline - Date.now()) };
        const { rows } = await client.query(config);
        if (rows.length > maxRows) throw new ProblemError('dependency_unavailable');
        if (rows.length && Buffer.byteLength(JSON.stringify(rows)) > resultBytes)
          throw new ProblemError('dependency_unavailable');
        return rows.length === 1;
      };
    },
  });
}
