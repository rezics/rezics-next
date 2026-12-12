import type { AccessClient } from '../request/access.ts';
import { deadlineClient, within } from './deadline.ts';

// Each invocation of Content's read-only snapshot owns a distinct lifetime.
// Only the exact Access decision facade created below can use that same transport.
type Snapshot = Readonly<{ query: AccessClient['query'] }>;
const snapshots = new WeakMap<AccessClient, Snapshot>();
const decisions = new WeakMap<AccessClient, {
  owner: AccessClient;
  snapshot: Snapshot;
  query: AccessClient['query'];
  deadline: number;
}>();

function current(client: AccessClient): boolean {
  const source = snapshots.get(client);
  if (source) return source.query === client.query;
  const decision = decisions.get(client);
  return decision !== undefined &&
    snapshots.get(decision.owner) === decision.snapshot &&
    decision.snapshot.query === decision.owner.query &&
    client.query === decision.query &&
    Date.now() < decision.deadline;
}

export function isDiscussionReadSnapshot(client: AccessClient): boolean {
  return current(client);
}

// Never enroll a caller-provided wrapper. A prior or nested facade has no source entry.
// Do not consume the separate, narrower deadline origin used by Post listing evidence.
export async function withDiscussionDecision<T>(
  client: AccessClient,
  deadline: number,
  decide: (bounded: AccessClient) => Promise<T>,
): Promise<T> {
  const snapshot = snapshots.get(client);
  let decision: AccessClient | undefined;
  try {
    return await within(deadline, () => {
      const bounded = deadlineClient(client, deadline);
      if (snapshot && snapshots.get(client) === snapshot && snapshot.query === client.query) {
        decision = bounded;
        decisions.set(bounded, { owner: client, snapshot, deadline, query: bounded.query });
      }
      return decide(bounded);
    });
  } finally {
    // The deadline may win while the underlying transport is still settling.
    if (decision) decisions.delete(decision);
  }
}

export async function withDiscussionReadSnapshot<T>(
  client: AccessClient,
  read: () => Promise<T>,
): Promise<T> {
  if (snapshots.has(client) || decisions.has(client)) return read();
  snapshots.set(client, { query: client.query });
  try {
    return await read();
  } finally {
    snapshots.delete(client);
  }
}
