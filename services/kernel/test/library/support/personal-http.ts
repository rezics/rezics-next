import { expect } from 'bun:test';
import type { GrowthDatabase } from '../../support/growth.ts';

export async function json(response: Response, status = 200) {
  expect(response.status, response.status === status ? undefined : await response.clone().text()).toBe(status);
  return response.json();
}
export async function problem(response: Response, status: number, code?: string) {
  expect(response.headers.get('content-type')).toContain('application/problem+json');
  const body = await json(response, status);
  expect(body).toMatchObject({ status, ...(code ? { code } : {}) });
  expect(body.type).toBe(`https://rezics.com/problems/${body.code}`);
  const { request_id: requestId, ...stable } = body;
  expect(requestId).toEqual(expect.any(String));
  return stable;
}
export async function waitForFollowRead(relation: string, database: GrowthDatabase) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const waiting = await database.admin.query(
      `SELECT 1 FROM pg_stat_activity
       WHERE pid <> pg_backend_pid() AND datname=current_database()
         AND wait_event_type='Lock' AND query ILIKE $1 LIMIT 1`,
      [`%${relation}%`],
    );
    if (waiting.rowCount) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Follow read did not reach the ${relation} lookup lock`);
}
