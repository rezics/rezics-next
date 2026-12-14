import { bulkLines, type IndexAction } from './document.ts';
import type { OpenSearch } from './opensearch.ts';
import { submitSubjectRelay } from './subject-relay-recovery.ts';

// One admitted refresh window per physical Subject target. The scheduler
// still bounds the total parked homes, including a transport already sent.
export const SUBJECT_BIRTH_WINDOW = 32;
const maxBytes = 64 * 1024;
type Submission = Awaited<ReturnType<typeof submitSubjectRelay>>;
type Entry = {
  action: Extract<IndexAction, { op: 'index' }>;
  outcome: PromiseWithResolvers<Submission>;
};
type Page = { alias: string; members: Map<number, Entry>; ids: Set<string> };

/** All entries have already committed their own native dispatch. Never put
 * a retry, a recovery readback or an unresolved pre-dispatch owner here.
 * The first page leaves immediately. A second collects behind the actual
 * visibility wait and seals at its reply, at capacity or after one interval.
 */
export function createSubjectBirthWindow(search: OpenSearch, index: string) {
  let open: Page | undefined;
  let submitted = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function send(page: Page) {
    if (open !== page) return;
    open = undefined;
    if (timer) clearTimeout(timer);
    timer = undefined;
    const entries = [...page.members.values()];
    submitted++;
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
      if (submitted) timer = setTimeout(() => void send(page), 100);
      else setImmediate(() => void send(page));
    }
    return outcome.promise;
  };
}
