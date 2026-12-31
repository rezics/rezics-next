import { closeSync, mkdtempSync, openSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContinuityHost } from '@rezics/client/agent';
import {
  parseTaskReview,
  readTaskSelection,
  taskReviewFormat,
  taskReviewLifetime,
  type TaskReview,
  type TaskReviewItem,
  type TaskReviewPage,
} from '@rezics/client/task-review';
import { privateParent } from './reader-store.ts';
import { instant, reviewPage, type Owner, type Results, type Status } from './task-review.ts';
import { label, TaskInterrupted, warning, type ReadScreen } from './task-terminal.ts';

type Settings = Parameters<typeof createContinuityHost>[0];
type Preview = NonNullable<Status['preview']>;
type Entry = Preview['items'][number] | Results['outcomes'][number];

export class PrivateReference extends Error {}

function item(row: Entry): TaskReviewItem {
  if (row.kind === 'collection') {
    const { kind, changeNo, occurrenceId, operation, memberRevision } = row;
    return { kind, changeNo, occurrenceId, operation, memberRevision };
  }
  const { kind, subjectId, revision, incarnationId, available } = row;
  const title = 'title' in row && row.title ? label(row.title) : null;
  return { kind, subjectId, revision, incarnationId, available, title };
}

function openPage(preview: Preview, editable: boolean): TaskReviewPage {
  const { previewId, end, gap, proposed, reasons } = preview;
  return {
    kind: 'preview',
    previewId,
    gap,
    end,
    items: preview.items.map(item),
    proposed,
    reasons: (reasons ?? []).map(({ position, text }) => ({ position, text })),
    editable,
  };
}

function savedPage(saved: Results): TaskReviewPage {
  const { page, outcomes, gap, shelfChange } = saved;
  const linked = outcomes.findIndex((entry) => entry.link);
  const link = outcomes[linked]?.link;
  return {
    kind: 'saved',
    page,
    items: outcomes.map(item),
    gap,
    ...(shelfChange && { shelfChange }),
    selected: outcomes.flatMap(({ outcome }, index) => (outcome === 'selected' ? [index + 1] : [])),
    link: link ? { position: linked + 1, effect: link.effect } : null,
  };
}

/** The host, never the import, chooses the task and reads one requested page. */
export async function taskSnapshot(settings: Settings, owner: Owner, version: number, page?: number) {
  const view = await owner.status();
  if (view.version !== version) throw new TaskInterrupted();
  const { state, processed, selected, pages, unavailable, uncertainLinks, gaps, pending, stale, scope, preview } = view;
  const requested = page ?? (!preview && pages ? pages : undefined);
  const saved = requested ? await owner.outcomes(requested) : undefined;
  if (saved && (saved.version !== version || saved.page !== requested)) throw new TaskInterrupted();
  const createdAt = Date.now();
  const expiresAt = Math.min(
    createdAt + taskReviewLifetime,
    view.expiresAt,
    settings.personalSession?.expiresAt ?? Infinity,
    settings.host?.policy?.expiresAt ?? Infinity,
  );
  const editable = settings.access === 'draft' && state === 'running' && !stale && !pending && !preview?.gap;
  const file: TaskReview = {
    format: taskReviewFormat,
    exportId: crypto.randomUUID(),
    accountId: settings.accountId ?? settings.personalSession!.accountId,
    taskId: settings.taskId,
    createdAt,
    expiresAt,
    version,
    scope: scope.kind === 'shelf' ? { kind: 'shelf' } : { kind: 'collection', collectionId: scope.collectionId },
    state,
    processed,
    selected,
    pages,
    unavailable,
    uncertainLinks,
    gaps,
    stale,
    pending: pending && { position: pending.position, effect: pending.effect },
    page: saved ? savedPage(saved) : preview ? openPage(preview, editable) : null,
  };
  const encoded = JSON.stringify(file);
  // Even display text can repeat a host-only ID. Refuse that export instead of quietly relabelling a decision.
  const withheld = [view.assigned, view.expectedVersionId, view.target?.kind === 'shelf' && view.target.memoId];
  if (withheld.some((id) => id && encoded.toLowerCase().includes(id))) throw new PrivateReference();
  return { file: parseTaskReview(new TextEncoder().encode(encoded), file.accountId), view };
}

async function withTemporaryFile<T>(file: TaskReview, use: (path: string) => Promise<T>) {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'rezics-review-'));
  const path = join(directory, 'review.json');
  try {
    privateParent(path);
    const descriptor = openSync(path, 'wx', 0o600);
    try {
      try {
        writeFileSync(descriptor, JSON.stringify(file));
      } finally {
        closeSync(descriptor);
      }
      return await use(path);
    } finally {
      unlinkSync(path);
    }
  } finally {
    rmdirSync(directory);
  }
}

export async function webReview(
  settings: Settings,
  owner: Owner,
  status: Status,
  details: string[],
  read: ReadScreen,
  page?: number,
) {
  const requested = page ?? (!status.preview && status.pages ? status.pages : undefined);
  const confirm = await read({
    title: 'Open a private copy in REZICS Web?',
    lines: [
      requested ? 'Saved page ' + requested : status.preview ? 'Current preview' : 'Progress only',
      'Includes account and task IDs, progress and page details, including titles and suggested reasons when present.',
      'Use only your own Library. Keep the file private. Copies can outlive this session.',
      'The temporary file closes in at most ten minutes. Only this terminal can approve a selection.',
      '',
      ...details,
    ],
    confirm: 'export',
    keys: { escape: 'Back' },
  });
  if (confirm !== 'export') return;

  const { file, view } = await taskSnapshot(settings, owner, status.version, requested);
  const current = () => Date.now() < file.expiresAt && (settings.host?.isCurrent?.() ?? true);
  const during: ReadScreen = (screen) => read({ ...screen, until: file.expiresAt });
  const selected = await withTemporaryFile(file, async (path) => {
    let incorrect = false;
    for (;;) {
      const editable = file.page?.kind === 'preview' && file.page.editable;
      const answer = await during({
        title: 'Library → Organize → Review agent task',
        lines: [
          'Open this file in the same account',
          label(path),
          '',
          'Expires  ' + instant(file.expiresAt),
          editable
            ? 'Type or paste the selection code, then press Enter. You can still edit before saving. No memo will be read or changed.'
            : 'Read-only copy. Return here to continue.',
          ...(incorrect ? [warning('Code does not match. Check the open file and selection.')] : []),
        ],
        code: editable,
        keys: { escape: 'Remove file and return' },
      });
      if (answer === 'escape' || answer === 'stop' || !editable) return;
      try {
        return await readTaskSelection(file, answer);
      } catch {
        incorrect = true;
      }
    }
  });
  if (!selected) return;
  // Keep the expiry fence through the last source read and the atomic local save.
  const local = createContinuityHost({
    ...settings,
    host: { ...settings.host, isCurrent: current },
  });
  const result = await local.review(
    view.version,
    async (fresh) => {
      if (
        !fresh.preview ||
        fresh.stale ||
        fresh.pending ||
        !current() ||
        JSON.stringify(openPage(fresh.preview, true)) !== JSON.stringify(file.page)
      )
        throw new TaskInterrupted();
      return reviewPage(during, details, view, 0, selected)(fresh);
    },
    'local',
  );
  return result.pages === view.pages + 1 ? result.pages : undefined;
}
