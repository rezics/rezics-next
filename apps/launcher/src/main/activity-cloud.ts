import { randomUUID } from 'node:crypto';
import type { ActivityView, CloudApi } from '../shared/activity-cloud';
import type { CloudContext } from './cloud-context';
import { readNative, RemoteFailure, sendNative, serviceRoot } from './activity-native';
import {
  ActivityError,
  describe,
  destination,
  localPage,
  localRun,
  outbox,
  requireActivity,
  selectChange,
  uuid,
  type Pending,
} from './activity-store';

type Review = {
  id: string;
  instanceId: string;
  subjectId: string;
  accountId: string;
  signal: AbortSignal;
  view: ActivityView;
  next: string | null;
};

export function createCloud(ctx: CloudContext, fetcher: typeof fetch = fetch) {
  let review: Review | undefined;
  let lifetime = new AbortController();
  let editing = false;

  function active(accountId: string) {
    const current = ctx.currentAccount();
    requireActivity(
      uuid(accountId) && current?.accountId === accountId && !current.signal.aborted,
      'Reconnect the reviewed account to manage its activity.',
    );
    return AbortSignal.any([current.signal, lifetime.signal]);
  }

  async function linked(instanceId: string, subjectId: string) {
    requireActivity(typeof instanceId === 'string' && instanceId.length <= 120 && uuid(subjectId));
    const instance = (await ctx.core.listInstances()).find((row) => row.id === instanceId);
    return instance?.subjectId?.toLowerCase() === subjectId;
  }

  function queue(accountId: string) {
    return outbox(ctx.dataDir, serviceRoot(ctx.catalogUrl), accountId);
  }

  function previous(accountId: string, token: string) {
    requireActivity(
      uuid(token) && review && review.id === token && !review.signal.aborted && review.accountId === accountId,
      'This review expired. Read the selected activity again.',
    );
    return review;
  }

  async function safe<T>(run: () => Promise<T>) {
    try {
      return await run();
    } catch (error) {
      if (error instanceof ActivityError) throw error;
      throw new Error('Could not complete this activity. Check the current account, connection and local history.');
    }
  }

  function edit(accountId: string, run: (signal: AbortSignal) => Promise<void>) {
    return safe(async () => {
      const signal = active(accountId);
      requireActivity(!editing, 'Wait for the current activity change to finish.');
      editing = true;
      try {
        await run(signal);
        signal.throwIfAborted();
        return queue(accountId).rows.map(describe);
      } finally {
        editing = false;
      }
    });
  }

  const handlers: CloudApi = {
    reviewActivity(accountId, instanceId, subjectId, kind, after) {
      return safe(async () => {
        const signal = active(accountId);
        requireActivity(['runs', 'history', 'library', 'progress', 'rating'].includes(kind));
        let cursor: string | null = null;
        if (after !== undefined) {
          const page = previous(accountId, after);
          requireActivity(
            page.instanceId === instanceId && page.subjectId === subjectId && page.view.kind === kind && page.next,
          );
          cursor = page.next;
        }
        requireActivity(
          await linked(instanceId, subjectId),
          'Link this installation to a REZICS Subject before reviewing activity.',
        );
        signal.throwIfAborted();
        const { view, next } =
          kind === 'runs'
            ? await localPage(ctx.dataDir, subjectId, cursor, signal)
            : await readNative(ctx, accountId, subjectId, kind, cursor, fetcher);
        signal.throwIfAborted();
        requireActivity(next === null || (typeof next === 'string' && next.length > 0 && next.length <= 4096));
        const id = randomUUID();
        review = { id, view, next, instanceId, subjectId, signal, accountId };
        return { ...structuredClone(view), review: id, more: next !== null };
      });
    },
    pendingActivity(accountId) {
      return safe(async () => {
        active(accountId);
        return queue(accountId).rows.map(describe);
      });
    },
    queueActivity(accountId, token, choice) {
      return edit(accountId, async (signal) => {
        const { view, instanceId, subjectId } = previous(accountId, token);
        requireActivity(choice && typeof choice === 'object' && !Array.isArray(choice));
        const change = selectChange(view, choice);
        const item: Pending = {
          instanceId,
          subjectId,
          change,
          status: 'queued',
          key: change.kind === 'upload' ? change.run.originId : randomUUID(),
        };
        describe(item);
        requireActivity(
          await linked(instanceId, subjectId),
          'The local game link changed. Review the current Subject.',
        );
        if (change.kind === 'upload') {
          const current = await localRun(ctx.dataDir, change.run.originId);
          requireActivity(
            JSON.stringify(current) === JSON.stringify(change.run),
            'The captured run changed. Review local runs again.',
          );
        }
        signal.throwIfAborted();
        previous(accountId, token);
        const box = queue(accountId);
        requireActivity(
          !box.rows.some((row) => row.key === item.key || destination(row) === destination(item)),
          'This activity already has a queued change. Send or discard it first.',
        );
        box.rows.push(item);
        box.save(signal);
      });
    },
    resolveActivity(accountId, key, action) {
      return edit(accountId, async (signal) => {
        requireActivity(uuid(key) && (action === 'send' || action === 'discard'));
        const box = queue(accountId);
        const item = box.rows.find((row) => row.key === key);
        requireActivity(item, 'This queued change is no longer available.');
        if (action === 'send') {
          requireActivity(
            item.status !== 'conflict' && item.status !== 'rejected',
            'Read the online value, discard the queued change and make a fresh decision.',
          );
          let dispatched = false;
          const moved = new ActivityError('The linked game changed.');
          try {
            await ctx.tasks.run({ kind: 'sync', signal }, async ({ commit }) => {
              if (!(await linked(item.instanceId, item.subjectId))) {
                item.status = 'conflict';
                box.save(signal);
                throw moved;
              }
              signal.throwIfAborted();
              commit();
              // Persist uncertainty before dispatch so a crash offers the identical retry.
              item.status = 'uncertain';
              box.save(signal);
              dispatched = true;
              await sendNative(ctx, accountId, item, fetcher);
            });
          } catch (error) {
            if (!dispatched) {
              if (error === moved) return;
              throw error;
            }
            item.status = error instanceof RemoteFailure ? error.status : 'uncertain';
            box.save(signal);
            return;
          }
          review = undefined;
        }
        box.rows.splice(box.rows.indexOf(item), 1);
        box.save(signal);
      });
    },
  };
  return {
    handlers,
    abandonRendererRequests() {
      review = undefined;
      lifetime.abort();
      lifetime = new AbortController();
    },
  };
}
