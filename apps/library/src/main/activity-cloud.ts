import { randomUUID } from 'node:crypto';
import type { ActivityResolution, ActivityView, CloudApi } from '../shared/activity-cloud';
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
  cursor: string | null;
  next: string | null;
  stale?: boolean;
};

function affectedView({ change }: Pending): ActivityView['kind'] {
  switch (change.kind) {
    case 'retire':
    case 'upload':
      return 'history';
    case 'library':
    case 'rating':
      return change.kind;
    default:
      return 'progress';
  }
}

export function createCloud(ctx: CloudContext, fetcher: typeof fetch = fetch) {
  let review: Review | undefined;
  let reading = 0;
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

  function previous(accountId: string, token: string, refresh = false) {
    requireActivity(
      uuid(token) &&
        review &&
        review.id === token &&
        !!review.stale === refresh &&
        !review.signal.aborted &&
        review.accountId === accountId,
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
    reviewActivity(accountId, instanceId, subjectId, kind, position) {
      return safe(async () => {
        const signal = active(accountId);
        requireActivity(['runs', 'history', 'library', 'progress', 'rating'].includes(kind));
        let cursor: string | null = null;
        if (position !== undefined) {
          requireActivity(position && (position.kind === 'next' || position.kind === 'refresh'));
          const refresh = position.kind === 'refresh';
          const page = previous(accountId, position.review, refresh);
          requireActivity(page.instanceId === instanceId && page.subjectId === subjectId && page.view.kind === kind);
          if (refresh) {
            // A superseded review permits one replacement at its exact cursor, never a new queued change.
            requireActivity(kind !== 'runs');
            review = undefined;
            cursor = page.cursor;
          } else {
            requireActivity(page.next);
            cursor = page.next;
          }
        }
        const request = ++reading;
        requireActivity(
          await linked(instanceId, subjectId),
          'Link this installation to a REZICS Subject before reviewing activity.',
        );
        signal.throwIfAborted();
        requireActivity(request === reading);
        const { view, next } =
          kind === 'runs'
            ? await localPage(ctx.dataDir, subjectId, cursor, signal)
            : await readNative(ctx, accountId, subjectId, kind, cursor, fetcher);
        if (position?.kind === 'refresh') requireActivity(await linked(instanceId, subjectId));
        signal.throwIfAborted();
        requireActivity(request === reading);
        requireActivity(next === null || (typeof next === 'string' && next.length > 0 && next.length <= 4096));
        const id = randomUUID();
        review = { id, view, cursor, next, instanceId, subjectId, signal, accountId };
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
    async resolveActivity(accountId, key, action) {
      const result: ActivityResolution = { items: [] };
      result.items = await edit(accountId, async (signal) => {
        requireActivity(uuid(key) && (action === 'send' || action === 'discard'));
        const box = queue(accountId);
        const item = box.rows.find((row) => row.key === key);
        requireActivity(item, 'This queued change is no longer available.');
        if (action === 'send') {
          requireActivity(
            item.status !== 'conflict' && item.status !== 'rejected',
            'Read the online value, discard the queued change and make a fresh decision.',
          );
          const selected = review;
          const invalidate = (refresh: boolean, all = false) => {
            if (
              !selected ||
              selected !== review ||
              selected.signal.aborted ||
              selected.accountId !== accountId ||
              selected.instanceId !== item.instanceId ||
              selected.subjectId !== item.subjectId ||
              (!all && affectedView(item) !== selected.view.kind)
            )
              return;
            result.changed = { review: selected.id, refresh };
            if (refresh) selected.stale = true;
            else review = undefined;
          };
          let dispatched = false;
          let wait = false;
          // The client can report a dropped reply and an HTTP error as the same uncertain delivery.
          const attempt = (async (input: RequestInfo | URL, init?: RequestInit) => {
            const reply = await fetcher(input, init);
            if (reply.status === 429 || reply.headers.has('Retry-After')) wait = true;
            return reply;
          }) as typeof fetch;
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
              await sendNative(ctx, accountId, item, attempt);
            });
          } catch (error) {
            if (!dispatched) {
              if (error === moved) return invalidate(false, true);
              throw error;
            }
            item.status = error instanceof RemoteFailure ? error.status : 'uncertain';
            invalidate(!wait && (item.status === 'uncertain' || item.status === 'conflict'), item.status === 'denied');
            box.save(signal);
            return;
          }
          invalidate(!wait);
        }
        box.rows.splice(box.rows.indexOf(item), 1);
        box.save(signal);
      });
      return result;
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
