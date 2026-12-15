import { partitionOf } from '../route/route.ts';
import type { ReceivedDependency } from './subject-page-publication-store.ts';

type WritePage = (partition: number, rows: readonly ReceivedDependency[]) => Promise<void>;
type Page = { write: WritePage; rows: ReceivedDependency[] };
type Turn = { result: Promise<void>; released: Promise<void>; page?: Page };

/** Initial inverse copies and reverse Page dependencies both advance the
 * destination partition head. Admit work only after the source checkout
 * ends. Other destinations and holder writes have no dependency on this
 * queue. Native transactions still arbitrate against every other writer. */
export function createRelationDestinations() {
  const tails = new Map<number, Turn>();

  function enqueue(partition: number, issue: () => Promise<void>, page?: Page) {
    const before = tails.get(partition);
    const result = (before?.released ?? Promise.resolve()).then(() => {
      // Membership closes before the first attempt. A retry reuses the same
      // input and a late delivery needs its own check.
      delete turn.page;
      return issue();
    });
    const release = () => {
      if (tails.get(partition) === turn) tails.delete(partition);
    };
    const turn: Turn = { result, released: result.then(release, release), ...(page && { page }) };
    tails.set(partition, turn);
    return result;
  }

  return {
    run(partition: number, issue: () => Promise<void>) {
      return enqueue(partition, issue);
    },
    dependencies(partition: number, rows: readonly ReceivedDependency[], write: WritePage) {
      const tail = tails.get(partition);
      const page = tail?.page;
      // Share only adjacent waiting work from this same receiver. Each
      // ordered source can contribute at most one native event.
      if (
        tail &&
        page &&
        page.write === write &&
        page.rows.length + rows.length <= 32 &&
        rows.every(
          (row) =>
            !page.rows.some(
              (other) =>
                row.eventId === other.eventId || partitionOf(row.subject.route) === partitionOf(other.subject.route),
            ),
        )
      ) {
        page.rows.push(...rows);
        return tail.result;
      }
      const next = { write, rows: [...rows] };
      return enqueue(partition, () => write(partition, next.rows), next);
    },
  };
}

export type RelationDestinations = ReturnType<typeof createRelationDestinations>;
