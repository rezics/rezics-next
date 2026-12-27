import { positionKey } from './position-key';
import type { Interests } from './tuning';

export type LearningHistory = Map<string, { bucket: string; counts: Interests }>;

// A return from detail rechecks visibility and constructs a new response object.
// Remember only the score inputs for the same admitted sequence in this session.
export function learningKey(scope: string | undefined, id: string, items: readonly { id: string }[]) {
  return positionKey(JSON.stringify([scope, id, items.map((item) => item.id)]));
}

export function readingInterests(history: LearningHistory, key: string, bucket: string, current?: Interests) {
  const page = history.get(key);
  return page?.bucket === bucket ? page.counts : new Map(current);
}

export function rememberLearning(history: LearningHistory, bucket: string, pages: Map<string, Interests>) {
  for (const [key, counts] of pages) {
    history.delete(key);
    history.set(key, { bucket, counts });
  }
  while (history.size > 32) history.delete(history.keys().next().value!);
}

export function forgetLearning(history: LearningHistory, bucket: string) {
  for (const [key, page] of history) if (page.bucket === bucket) history.delete(key);
}
