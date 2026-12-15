import { bulkLines, type IndexAction } from './document.ts';
import type { OpenSearch } from './opensearch.ts';
import { submitSubjectRelay } from './subject-relay-recovery.ts';

// One admitted refresh window per physical Subject target. The scheduler
// still bounds the total parked homes, including a transport already sent.
export const SUBJECT_BIRTH_WINDOW = 32;
const maxBytes = 64 * 1024;
const allocationIntervalMs = 24;
type Submission = Awaited<ReturnType<typeof submitSubjectRelay>>;
type Entry = {
  action: Extract<IndexAction, { op: 'index' }>;
  outcome: PromiseWithResolvers<Submission>;
};
type Page = { alias: string; members: Map<number, Entry>; ids: Set<string> };

/**
 * Observe the physical Subject allocation once for the phases already due.
 * No completed value or in-flight request can satisfy a later phase. In
 * particular, an acknowledgement needs a probe sent after that very reply.
 * A cold target sends immediately. Busy targets collect at most one page
 * between probes. A stalled transport cannot prevent a later page leaving.
 */
export function createSubjectAllocationReader<T>(observe: () => Promise<T>) {
  type Request = PromiseWithResolvers<T>;
  let waiting: Request[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextStart = 0;

  async function dispatch(page: Request[]) {
    if (waiting !== page) return;
    waiting = [];
    if (timer) clearTimeout(timer);
    timer = undefined;
    nextStart = performance.now() + allocationIntervalMs;
    try {
      const observation = await observe();
      for (const member of page) member.resolve(observation);
    } catch (error) {
      for (const member of page) member.reject(error);
    }
  }

  return () => {
    const request = Promise.withResolvers<T>();
    const page = waiting;
    page.push(request);
    const delay = Math.ceil(nextStart - performance.now());
    if (page.length === SUBJECT_BIRTH_WINDOW) void dispatch(page);
    else if (page.length === 1) {
      if (delay <= 0) queueMicrotask(() => void dispatch(page));
      else timer = setTimeout(() => void dispatch(page), delay);
    }
    return request.promise;
  };
}

/** All entries have already committed their own native dispatch. Never put
 * a retry, a recovery readback or an unresolved pre-dispatch owner here.
 * A later page can reach the same engine refresh as an earlier one. Bound
 * gathering from the previous launch, even if its reply is still pending.
 */
export function createSubjectBirthWindow(search: OpenSearch, index: string) {
  let open: Page | undefined;
  let submitted = 0;
  let gatherUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function send(page: Page) {
    if (open !== page) return;
    open = undefined;
    if (timer) clearTimeout(timer);
    timer = undefined;
    const entries = [...page.members.values()];
    submitted++;
    gatherUntil = performance.now() + 2 * allocationIntervalMs;
    try {
      const result = await submitSubjectRelay(
        search,
        index,
        page.alias,
        entries.map(({ action }) => action),
      );
      // The native parser validates the entire physical response before
      // any member can retain a positive item. Never borrow a sibling ACK.
      if (result.items.length !== entries.length) throw new Error('Incomplete Subject birth response');
      for (const [offset, entry] of entries.entries()) {
        const item = result.items[offset]!;
        if (result.kind === 'not_sent') entry.outcome.resolve({ ...result, items: [item] });
        else if (item === null) entry.outcome.resolve({ ...result, items: [null] });
        else entry.outcome.resolve({ kind: 'response', items: [item] });
      }
    } catch (error) {
      for (const entry of entries) entry.outcome.reject(error);
    } finally {
      submitted--;
      if (open) void send(open);
    }
  }

  return (home: number, alias: string, action: Entry['action']): Promise<Submission> => {
    if (
      action.document.type !== 'schema:Book' ||
      action.document.id !== action.id ||
      Buffer.byteLength(
        bulkLines(alias, [action])
          .map((line) => JSON.stringify(line))
          .join('\n'),
      ) +
        1 >
        maxBytes
    )
      return submitSubjectRelay(search, index, alias, [action]);
    if (open && (open.alias !== alias || open.members.has(home) || open.ids.has(action.id))) void send(open);
    const page: Page = (open ??= { alias, members: new Map(), ids: new Set() });
    const outcome = Promise.withResolvers<Submission>();
    page.members.set(home, { action, outcome });
    page.ids.add(action.id);
    if (page.members.size === SUBJECT_BIRTH_WINDOW) void send(page);
    else if (page.members.size === 1) {
      const delay = Math.ceil(gatherUntil - performance.now());
      if (submitted && delay > 0) timer = setTimeout(() => void send(page), delay);
      else setImmediate(() => void send(page));
    }
    return outcome.promise;
  };
}
