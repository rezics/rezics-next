/** The observation is fenced before the closer checks this lock. A read takes its
 * shared lock before reading the live observation in a new READ COMMITTED statement. */
export const lockHomeOrderRead = 'SELECT pg_try_advisory_xact_lock_shared(hashtextextended($1,742)) AS locked';

export function drainHomeOrderReads(observation: '$1' | '$2') {
  return `WITH view AS (
    SELECT EXISTS (SELECT FROM search.public_filter_pit_claim
      WHERE (partition_no,bootstrap)=(0,substring(${observation}::text from 3)::uuid)
        AND home_published_at IS NOT NULL) AS published
  ) SELECT published,
    CASE WHEN published THEN pg_try_advisory_xact_lock(hashtextextended(${observation},742)) ELSE true END AS drained
    FROM view`;
}

export function homeOrderObservation(value: string): boolean {
  return /^0:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export function homeOrderTaskGroup(observation: string): string {
  return `home-order-${observation.slice(2)}`;
}

export function homeOrderTaskInventoryDrained(body: unknown, observation: string): boolean {
  const record = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);
  const noFailures = (value: unknown) => value === undefined || (Array.isArray(value) && value.length === 0);
  if (
    !record(body) ||
    'error' in body ||
    !Array.isArray(body.tasks) ||
    !noFailures(body.node_failures) ||
    !noFailures(body.task_failures)
  )
    return false;
  const group = homeOrderTaskGroup(observation);
  return body.tasks.every(
    (task: unknown) =>
      record(task) &&
      typeof task.action === 'string' &&
      (task.headers === undefined ||
        (record(task.headers) &&
          Object.entries(task.headers).every(
            ([name, value]) => typeof value === 'string' && (name.toLowerCase() !== 'x-opaque-id' || value !== group),
          ))),
  );
}
