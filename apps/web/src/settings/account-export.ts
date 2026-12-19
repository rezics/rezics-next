import * as v from 'valibot';
import { watchCursorLimit, watchPageLimit } from './watch-controller';

export const exportCategories = ['profile', 'preferences', 'watches'] as const;
export type ExportCategory = (typeof exportCategories)[number];
export const watchPagesPerFile = 5;
export const watchesPerFile = watchPagesPerFile * watchPageLimit;

// The native list verifies the opaque cursor against its owner, kind, limit and current generation.
// A null cursor in a continuation always means that kind has finished.
const cursor = v.nullable(v.pipe(v.string(), v.nonEmpty(), v.maxLength(watchCursorLimit)));
const watchContinuation = v.pipe(
  v.strictObject({
    part: v.pipe(v.number(), v.safeInteger(), v.minValue(2)),
    thread: cursor,
    publication: cursor,
  }),
  v.check((next) => next.thread !== null || next.publication !== null),
);
export type WatchContinuation = v.InferOutput<typeof watchContinuation>;

const request = v.pipe(
  v.strictObject({
    accountId: v.pipe(v.string(), v.nonEmpty(), v.maxLength(128)),
    categories: v.pipe(
      v.array(v.picklist(exportCategories)),
      v.nonEmpty(),
      v.maxLength(exportCategories.length),
      v.check((values) => new Set(values).size === values.length),
    ),
    continuation: v.exactOptional(watchContinuation),
  }),
  v.check(({ categories, continuation }) => !continuation || (categories.length === 1 && categories[0] === 'watches')),
);

export function parseAccountExport(input: unknown) {
  return v.parse(request, input);
}

export type AccountExportRequest = v.InferOutput<typeof request>;
export type AccountExportResult =
  | { state: 'ready'; accountId: string; json: string; next: WatchContinuation | null }
  | { state: 'unavailable'; categories: ExportCategory[] }
  | { state: 'invalid_cursor' }
  | { state: 'denied' };
