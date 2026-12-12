import { expect, test } from 'bun:test';
import type { AccessClient } from '../../src/request/access.ts';
import { deadlineClient, withDeadlineClientOrigin } from '../../src/access/deadline.ts';
import {
  isDiscussionReadSnapshot,
  withDiscussionDecision,
  withDiscussionReadSnapshot,
} from '../../src/access/discussion-read.ts';

function source(): AccessClient {
  return {
    query(): never {
      throw new Error('Selection must never dispatch SQL');
    },
  };
}

test('only an active Discussion decision sees the exact unexpired snapshot and keeps the Post origin', async () => {
  const client = source();
  const other = source();
  const deadline = Date.now() + 30_000;
  const earlier = deadlineClient(client, deadline);
  let selected!: AccessClient;
  await withDiscussionDecision(client, deadline, async (bounded) => {
    expect(isDiscussionReadSnapshot(bounded)).toBe(false);
  });
  await withDiscussionReadSnapshot(client, async () => {
    expect(isDiscussionReadSnapshot(earlier)).toBe(false);
    expect(isDiscussionReadSnapshot(deadlineClient(client, deadline))).toBe(false);
    expect(isDiscussionReadSnapshot(Object.create(client))).toBe(false);
    await withDiscussionDecision(other, deadline, async (bounded) => {
      expect(isDiscussionReadSnapshot(bounded)).toBe(false);
    });
    await withDeadlineClientOrigin(client, async (owns) => {
      await withDiscussionDecision(client, deadline, async (bounded) => {
        selected = bounded;
        expect(owns(bounded)).toBe(true);
        expect(isDiscussionReadSnapshot(Object.create(bounded))).toBe(false);
        expect(isDiscussionReadSnapshot(deadlineClient(bounded, deadline))).toBe(false);
        await withDiscussionDecision(bounded, deadline, async (derived) => {
          expect(isDiscussionReadSnapshot(derived)).toBe(false);
        });
        expect(isDiscussionReadSnapshot(bounded)).toBe(true);
        const original = client.query;
        client.query = other.query;
        expect(isDiscussionReadSnapshot(bounded)).toBe(false);
        client.query = original;
        bounded.query = other.query;
        expect(isDiscussionReadSnapshot(bounded)).toBe(false);
      });
      expect(owns(selected)).toBe(true);
    });
    expect(isDiscussionReadSnapshot(selected)).toBe(false);
    const failed = withDiscussionDecision(client, deadline, async (bounded) => {
      selected = bounded;
      expect(isDiscussionReadSnapshot(bounded)).toBe(true);
      throw new Error('decision failed');
    });
    await expect(failed).rejects.toThrow('decision failed');
    expect(isDiscussionReadSnapshot(selected)).toBe(false);
    let entered = false;
    await expect(withDiscussionDecision(client, Date.now() - 1, async () => {
      entered = true;
    })).rejects.toThrow();
    expect(entered).toBe(false);
  });
  expect(isDiscussionReadSnapshot(client)).toBe(false);
  let started!: () => void;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  const wait = new Promise<void>((resolve) => { release = resolve; });
  let pending!: Promise<void>;
  await withDiscussionReadSnapshot(client, async () => {
    pending = withDiscussionDecision(client, deadline, async (bounded) => {
      selected = bounded;
      started();
      await wait;
    });
    await ready;
  });
  try {
    await withDiscussionReadSnapshot(client, async () => {
      expect(isDiscussionReadSnapshot(client)).toBe(true);
      expect(isDiscussionReadSnapshot(selected)).toBe(false);
    });
  } finally {
    release();
    await pending;
  }
});
