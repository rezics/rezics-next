import { expect, test } from 'bun:test';
import type { Pool, QueryConfig } from 'pg';
import { retireVisitorPit } from '../../src/search/collection-visit-pit.ts';
import due from '../../src/search/collection-visit-pit-due.sql';
import settle from '../../src/search/collection-visit-pit-settle.sql';
import type { OpenSearch } from '../../src/search/opensearch.ts';

test('only an exact visitor PIT deletion refunds the charge under the current worker ticket', async () => {
  const episode = crypto.randomUUID();
  const locator = 'original-reader';
  const prefix = 'selected-';
  const cluster = 'cluster-1';
  const tickets: string[] = [];
  const refunds: unknown[][] = [];
  let held = false;
  const pool = {
    async connect() {
      held = true;
      return {
        async query({ text, values = [] }: QueryConfig) {
          if (text === due.sql) {
            tickets.push(values.find((v) => v !== prefix));
            return { rowCount: 1, rows: [{ episode, locator, cluster_id: cluster }] };
          }
          if (text !== settle.sql) throw new Error('Unexpected visitor query');
          refunds.push(values);
          return { rowCount: 1, rows: [] };
        },
        release() {
          held = false;
        },
      };
    },
  } as unknown as Pool;
  let receipt = { status: 202, successful: true };
  const search: OpenSearch = {
    async request<T>(method: string, path: string, body?: unknown) {
      expect(held).toBe(false);
      if (method === 'GET' && path === '/') return { status: 200, body: { cluster_uuid: cluster } as T };
      expect([method, path, body]).toEqual(['DELETE', '/_search/point_in_time', { pit_id: [locator] }]);
      return { status: receipt.status, body: { pits: [{ pit_id: locator, successful: receipt.successful }] } as T };
    },
    async bulk() {
      throw new Error('Unexpected bulk request');
    },
  };
  const retry = () => retireVisitorPit(pool, search, prefix, Date.now() + 2000);
  await expect(retry()).rejects.toThrow();
  receipt = { status: 200, successful: false };
  await expect(retry()).rejects.toThrow();
  expect(refunds).toHaveLength(0);
  receipt = { status: 200, successful: true };
  expect(await retry()).toBe(true);
  expect(new Set(tickets).size).toBe(3);
  expect(refunds).toHaveLength(1);
  expect(refunds[0]).toEqual(expect.arrayContaining([episode, locator, tickets[2]]));
});
