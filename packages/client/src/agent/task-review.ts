import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import {
  change,
  checkPicks,
  checkReasons,
  count,
  picks,
  position,
  reasons,
  shelfItem,
  state,
  version,
} from './continuity-checkpoint.ts';
import { closed, id, manualAgentTokenExpiry, type AgentOptions } from './runtime.ts';
import { reviewDigest } from './subject-preview.ts';

export const taskReviewBytes = 32_768;
export const taskReviewLifetime = 10 * 60_000;
export const taskReviewFormat = 'rezics.task-review/1';

/** Limit the current review without shortening the saved task. */
export function taskReviewDeadline(settings: AgentOptions, taskExpiresAt: number) {
  const { accountId, token, personalSession, host } = settings;
  return Math.min(
    taskExpiresAt,
    typeof token === 'string' ? manualAgentTokenExpiry(accountId, token) : Infinity,
    personalSession?.expiresAt ?? Infinity,
    host?.policy?.expiresAt ?? Infinity,
  );
}

const effect = t.Object(
  {
    position,
    effect: t.Union([t.Literal('unknown'), t.Literal('applied'), t.Literal('not_applied')]),
  },
  closed,
);
const book = t.Object({ ...shelfItem.properties, title: t.Union([t.String({ maxLength: 256 }), t.Null()]) }, closed);
const page = {
  gap: t.Boolean(),
  items: t.Array(t.Union([book, change]), { maxItems: 20 }),
};
const preview = t.Object(
  {
    kind: t.Literal('preview'),
    ...page,
    previewId: id,
    end: t.Boolean(),
    editable: t.Boolean(),
    proposed: t.Union([picks, t.Null()]),
    reasons,
  },
  closed,
);
const saved = t.Object(
  {
    kind: t.Literal('saved'),
    ...page,
    page: version,
    selected: picks,
    link: t.Union([effect, t.Null()]),
    shelfChange: t.Optional(t.Union([t.Literal('items'), t.Literal('end')])),
  },
  closed,
);

// An explicit disclosure contract. Never serialize host status, a checkpoint or a receipt directly.
const snapshot = t.Object(
  {
    format: t.Literal(taskReviewFormat),
    exportId: id,
    accountId: id,
    taskId: id,
    createdAt: version,
    expiresAt: version,
    version,
    scope: t.Union([
      t.Object({ kind: t.Literal('shelf') }, closed),
      t.Object({ kind: t.Literal('collection'), collectionId: id }, closed),
    ]),
    state,
    processed: count,
    selected: count,
    pages: count,
    gaps: count,
    unavailable: count,
    uncertainLinks: count,
    pending: t.Union([effect, t.Null()]),
    stale: t.Boolean(),
    page: t.Union([preview, saved, t.Null()]),
  },
  closed,
);
export type TaskReview = Static<typeof snapshot>;
export type TaskReviewPage = NonNullable<TaskReview['page']>;
export type TaskReviewItem = TaskReviewPage['items'][number];

function invalid(): never {
  throw new Error('Open a fresh task review for this account.');
}

export function parseTaskReview(bytes: Uint8Array, accountId: string): TaskReview {
  if (!bytes.length || bytes.length > taskReviewBytes) invalid();
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const file: unknown = JSON.parse(text);
  if (!Value.Check(snapshot, file) || JSON.stringify(file) !== text || file.accountId !== accountId) invalid();
  const { page, scope, state, pending, stale, createdAt, expiresAt } = file;
  const now = Date.now();
  if (
    createdAt > now ||
    expiresAt <= now ||
    expiresAt - createdAt > taskReviewLifetime ||
    file.selected + file.unavailable > file.processed ||
    file.gaps > file.pages ||
    file.uncertainLinks > file.selected ||
    (!file.pages && file.processed) ||
    ((pending || stale) && scope.kind !== 'shelf') ||
    (pending && pending.position > 6)
  )
    invalid();
  if (!page) {
    if (pending || stale || file.pages) invalid();
    return file;
  }
  if (page.gap && (scope.kind !== 'collection' || page.items.length)) invalid();
  let previous = '';
  for (const row of page.items) {
    if (row.kind !== scope.kind) invalid();
    if (row.kind === 'shelf') {
      if (page.items.length > 6 || row.subjectId <= previous) invalid();
      if (
        row.title !== null &&
        (!row.available ||
          page.kind === 'saved' ||
          !row.title.isWellFormed() ||
          /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(row.title))
      )
        invalid();
      previous = row.subjectId;
    }
  }
  if (page.kind === 'preview') {
    if (
      state === 'completed' ||
      (page.editable && (state !== 'running' || pending || stale || page.gap)) ||
      (page.gap && !page.end) ||
      (pending && !page.proposed?.includes(pending.position)) ||
      (scope.kind === 'shelf' && !page.items.length && !page.end)
    )
      invalid();
    checkPicks(page.items, page.proposed ?? []);
    checkReasons(pending || stale || state === 'cancelled' ? [] : (page.proposed ?? []), page.reasons);
  } else {
    if (
      page.page > file.pages ||
      page.items.length > file.processed ||
      page.selected.length > file.selected ||
      (page.link && !page.selected.includes(page.link.position)) ||
      ((page.link || page.shelfChange) && scope.kind !== 'shelf')
    )
      invalid();
    checkPicks(page.items, page.selected);
  }
  return file;
}

// Five hex digits cover every subset of one 20-row page. The checksum catches a changed file,
// wrong window or mistyped choice. Anyone with the file can make a code. It grants no authority.
export async function taskSelectionCode(file: TaskReview, selected: number[]) {
  if (file.page?.kind !== 'preview' || !file.page.editable || Date.now() >= file.expiresAt) invalid();
  checkPicks(file.page.items, selected);
  const mask = selected
    .reduce((bits, n) => bits | (1 << (n - 1)), 0)
    .toString(16)
    .padStart(5, '0');
  const digest = await reviewDigest({ file, mask });
  return mask + '-' + digest.slice(0, 16).match(/.{4}/g)!.join('-');
}

export async function readTaskSelection(original: TaskReview, code: string) {
  if (!/^[0-9a-f]{5}(?:-[0-9a-f]{4}){4}$/.test(code)) invalid();
  const mask = Number.parseInt(code.slice(0, 5), 16);
  const selected = Array.from({ length: 20 }, (_, index) => index + 1).filter((n) => mask & (1 << (n - 1)));
  if ((await taskSelectionCode(original, selected)) !== code || Date.now() >= original.expiresAt) invalid();
  return selected;
}
