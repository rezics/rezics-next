import { AgentError, createContinuityHost, revokeContinuity } from '@rezics/client/agent';
import { taskReviewDeadline } from '@rezics/client/task-review';
import { continuityConnection } from './continuity.ts';
import { openContinuityStore } from './reader-store.ts';
import { PrivateReference, webReview } from './task-web.ts';
import {
  instant,
  move,
  pendingLines,
  positions,
  previewRows,
  resultRows,
  reviewPage,
  type Owner,
  type Status,
} from './task-review.ts';
import {
  heading,
  label,
  openTaskTerminal,
  TaskInterrupted,
  warning,
  type Line,
  type ReadScreen,
  type Screen,
} from './task-terminal.ts';

const help = `bun examples/agents/task-desk.ts

Open an existing Planned shelf or Collection review in your private terminal.
Use the owner's REZICS_AGENT_CHECKPOINT, REZICS_AGENT_TASK_ID and connection.
Choose REZICS_AGENT_TOPICS=continuity and REZICS_AGENT_ACCESS=read or draft.
Use the keys shown on screen. Esc goes back. Ctrl+C closes the desk.
Press W to open the preview or one saved page in Library → Organize on REZICS Web.
See examples/agents/task-desk.md for setup and recovery.`;

type Settings = Parameters<typeof createContinuityHost>[0];
type Terminal = Pick<ReturnType<typeof openTaskTerminal>, 'read' | 'stopped'>;

function identity(settings: Settings, status: Status) {
  const { origin, accountId, personalSession } = settings;
  const site = new URL(origin ?? personalSession!.origin).origin;
  return [
    label(site),
    'Account  ' + (accountId ?? personalSession!.accountId),
    'Task version ' + status.version + '  ' + settings.taskId,
    ...(status.scope.kind === 'collection' ? ['Collection  ' + status.scope.collectionId] : ['Planned shelf']),
    ...(status.preview ? ['Preview  ' + status.preview.previewId] : []),
  ];
}

function progress(view: Status) {
  const limits = [
    ...(view.unavailable ? [view.unavailable + ' unavailable'] : []),
    ...(view.gaps ? [view.gaps + (view.gaps === 1 ? ' gap' : ' gaps')] : []),
  ];
  return [
    view.processed + ' reviewed   ' + view.selected + ' kept   ' + view.pages + (view.pages === 1 ? ' page' : ' pages'),
    ...(limits.length ? [warning('Partial coverage  ·  ' + limits.join(', '))] : []),
    ...(view.uncertainLinks ? [warning('Unknown link outcomes  ' + view.uncertainLinks)] : []),
  ];
}

function home(view: Status, draft: boolean, focus: number): Screen {
  const { preview, scope, pending, state, stale } = view;
  const keys: Screen['keys'] = {};
  const lines: Line[] = [
    ...progress(view),
    (view.assigned ? 'Assistant assigned' : 'You only') + '   ·   v' + view.version + (draft ? '' : '   Read only'),
    ...(scope.kind === 'collection' ? ['Collection  ' + scope.collectionId] : []),
    '',
    ...pendingLines(view),
  ];
  if (state === 'cancelled') lines.push('Stopped permanently. Saved pages remain available.');
  if (state === 'paused' && draft) lines.push('Resume to continue this review.');
  if (state === 'completed')
    lines.push(
      scope.kind === 'collection' ? 'Window finished. Resume to check for later changes.' : 'End of this shelf pass.',
    );
  if (preview) {
    const boundary = stale ? 'Changed preview' : preview.end ? 'Last page' : 'More pages ahead';
    lines.push(heading('Page ' + (view.pages + 1) + '  ·  ' + boundary));
    if (stale) lines.push(warning('The shelf changed. These records are from the old preview.'));
    if (preview.gap) lines.push(warning('History missing. Check the Collection before acknowledging.'));
    else {
      if (preview.proposed)
        lines.push((pending ? 'Approved keeps  ' : 'Suggested keeps  ') + positions(preview.proposed));
      else lines.push('No suggestion yet.');
      lines.push(
        ...previewRows(preview, focus, pending ? (preview.proposed ?? []) : undefined, pending?.position, !!pending),
      );
      if (preview.items.length > 1) keys.move = 'Browse';
    }
  } else if (state === 'running')
    lines.push(draft ? 'No open page. Prepare the next page from the saved position.' : 'No page is ready for review.');
  if (!draft && state !== 'cancelled') lines.push('Reopen with draft access to make changes.');
  if (draft) {
    if (state === 'running') {
      if (!preview) keys.enter = 'Prepare page';
      else if (!stale || pending) {
        keys.enter = pending ? 'Resolve link' : preview.gap ? 'Review gap' : 'Review';
        if (view.target?.kind === 'shelf' && view.target.memoId) keys.l = 'Local only';
      }
      keys.p = 'Pause';
    } else if (state === 'paused' || (state === 'completed' && scope.kind === 'collection')) keys.p = 'Resume';
    if (preview && !pending && state !== 'cancelled') keys.d = 'Discard preview';
  }
  if (view.pages) keys.o = 'Results';
  keys.w = 'Open in Web';
  keys.t = draft ? 'Task controls' : 'Task details';
  keys.r = 'Reload';
  keys.q = 'Quit';
  const title = scope.kind === 'shelf' ? 'Planned shelf' : 'Collection changes';
  return { title: 'REZICS   ' + title + '   ' + state.toUpperCase(), lines, keys };
}

async function results(
  owner: Owner,
  status: Status,
  read: ReadScreen,
  page: number,
  share: (page: number) => Promise<unknown>,
) {
  for (;;) {
    const saved = await owner.outcomes(page);
    if (saved.page !== page || saved.version !== status.version) throw new Error();
    let focus = Math.max(
      0,
      saved.outcomes.findIndex((item) => item.link),
    );
    for (;;) {
      const key = await read({
        title: 'Saved results  ·  Page ' + page + ' of ' + status.pages,
        lines: [
          ...progress(status),
          'Task version ' + saved.version + '  ·  ' + status.state,
          '',
          ...resultRows(saved, focus),
        ],
        keys: {
          ...(saved.outcomes.length > 1 && { move: 'Browse' }),
          ...(page > 1 && { p: 'Previous' }),
          ...(saved.next && { n: 'Next' }),
          ...(status.pages > 1 && { g: 'Go to page' }),
          w: 'Open in Web',
          escape: 'Task',
        },
      });
      if (key === 'escape') return;
      if (key === 'w') {
        await share(page);
        break;
      }
      if (key === 'up' || key === 'down') focus = move(focus, key, saved.outcomes.length);
      if (key === 'p' && page > 1) {
        page--;
        break;
      }
      if (key === 'n' && saved.next) {
        page = saved.next;
        break;
      }
      if (key === 'g') {
        const response = await read({
          title: 'Go to saved page',
          lines: ['Choose a page from 1 to ' + status.pages + '.'],
          keys: { escape: 'Back' },
          jump: status.pages,
        });
        if (response === 'escape') continue;
        page = Number(response);
        break;
      }
    }
  }
}

const consequences = {
  pause: 'Stop future steps. The assistant can still read the task.',
  resume: 'Continue from the saved position. An assigned assistant may act again within its grants.',
  refresh: 'Discard this preview and its suggestions. The saved position stays put. Prepare a new page to continue.',
  renew: 'Extend local access to 30 days from now. Account permissions still apply.',
  takeover: 'Remove the assistant from this task. An active review pauses. Earlier suggestions remain.',
  assign:
    'Retire the old assignment and issue a new one. The new assistant can see private pages and results. An active review pauses.',
  cancel: 'Permanently stop steps and retries. Results and assistant read access remain.',
  revoke:
    'Permanently retire this checkpoint and lose access to all results. Save recovery details first. Other tools stay connected.',
};
type Control = keyof typeof consequences;

async function controls(
  read: ReadScreen,
  view: Status,
  details: string[],
  draft: boolean,
  deadline: number,
): Promise<Control | undefined> {
  const open = view.state === 'running' || view.state === 'paused';
  const key = await read({
    title: draft ? 'Task controls' : 'Task details',
    lines: [
      ...details,
      ...(deadline < view.expiresAt ? ['Access ends  ' + instant(deadline)] : []),
      'Task expires  ' + instant(view.expiresAt),
      ...(view.target?.kind === 'shelf' && view.target.memoId ? ['Private memo  ' + view.target.memoId] : []),
      '',
      ...(view.assigned
        ? ['Assigned assistant', view.assigned, 'Keep assignment IDs in the trusted host.']
        : ['Only you have this task.']),
      ...pendingLines(view),
    ],
    keys: {
      ...(draft && {
        ...(view.assigned && { t: 'Take over' }),
        ...(view.state !== 'cancelled' && { a: 'Assign' }),
        ...(open && { e: 'Renew', c: 'Cancel task' }),
        v: 'Revoke checkpoint',
      }),
      escape: 'Back',
    },
  });
  if (!draft) return;
  if (key === 't' && view.assigned) return 'takeover';
  if (key === 'a' && view.state !== 'cancelled') return 'assign';
  if (key === 'e' && open) return 'renew';
  if (key === 'c' && open) return 'cancel';
  if (key === 'v') return 'revoke';
}

async function confirmControl(read: ReadScreen, view: Status, details: string[], control: Control) {
  const answer = await read({
    title: 'Confirm ' + (control === 'refresh' ? 'discarding this preview' : control),
    lines: [
      consequences[control],
      ...(control === 'cancel' || control === 'revoke' || control === 'takeover' || control === 'pause'
        ? [warning('Sent writes can still commit. No prior effect is reversed.')]
        : []),
      ...pendingLines(view),
      '',
      ...progress(view),
      ...details,
      ...(view.assigned ? ['Current assistant  ' + view.assigned] : []),
    ],
    confirm: control,
    keys: { escape: 'Back' },
  });
  return answer === control;
}

function recovery(error: unknown) {
  if (error instanceof PrivateReference)
    return 'A private reference appears in this page. No file was created. Reload to finish the review in this terminal.';
  if (error instanceof TaskInterrupted)
    return 'The task or its access changed. Reload to see who is assigned and which decisions were saved.';
  const issue = error instanceof AgentError ? error.toJSON() : undefined;
  if (issue?.code === 'continuity_source_changed')
    return 'The source changed. Reload and review again. Discard an outdated preview only after resolving any pending link.';
  if (issue?.code === 'continuity_changed') return 'Another operation changed the task. Reload before deciding again.';
  if (issue?.retryAfterSeconds) return 'Wait ' + issue.retryAfterSeconds + ' seconds before reloading.';
  return 'Check the connection, account permissions, task and expiry. If only memo access failed, reload and choose Local only.';
}

export async function runTaskDesk(settings: Settings, terminal: Terminal) {
  const owner = createContinuityHost(settings);
  const draft = settings.access === 'draft';
  const available = () => !terminal.stopped();
  let showPage: number | undefined;
  let assigned: string | undefined;
  let focus = 0;
  let focusedPreview: string | undefined;
  while (available()) {
    try {
      const view = await owner.status();
      const paired = settings.personalSession;
      const deadline = taskReviewDeadline(settings, view.expiresAt);
      const current = () =>
        available() &&
        Date.now() < deadline &&
        (!paired || (Date.now() < paired.expiresAt && paired.isActive())) &&
        (settings.host?.isCurrent?.() ?? true) &&
        settings.store.load().version === view.version;
      const read: ReadScreen = (screen) => terminal.read(screen, current);
      const details = identity(settings, view);
      const share = (page?: number) => webReview(settings, owner, view, details, read, page);
      if (assigned) {
        if (assigned !== view.assigned) throw new Error();
        await read({
          title: 'New assistant assignment',
          lines: [
            'Set REZICS_AGENT_ASSISTANT_ID only in the new trusted host.',
            assigned,
            'The previous assignment has ended.',
            ...details,
          ],
          keys: { enter: 'Task' },
        });
        assigned = undefined;
      }
      if (showPage) {
        await results(owner, view, read, showPage, share);
        showPage = undefined;
        continue;
      }
      if (focusedPreview !== view.preview?.previewId || view.pending) {
        focus = view.pending ? view.pending.position - 1 : 0;
        focusedPreview = view.preview?.previewId;
      }
      for (;;) {
        const screen = home(view, draft, focus);
        const key = await read(screen);
        if (key === 'q') return;
        if (key === 'r') break;
        if (key === 'o' && view.pages) {
          await results(owner, view, read, view.pages, share);
          break;
        }
        if (key === 'w') {
          showPage = await share();
          break;
        }
        if (key === 'up' || key === 'down') {
          focus = move(focus, key, view.outstanding);
          continue;
        }
        if (!Object.hasOwn(screen.keys, key)) continue;
        if (key === 'enter' || key === 'l') {
          if (!view.preview) await owner.step(view.version);
          else {
            const updated = await owner.review(
              view.version,
              reviewPage(read, details, view, focus),
              key === 'l' ? 'local' : 'review',
            );
            if (updated.pages === view.pages + 1) showPage = updated.pages;
          }
          break;
        }
        let control: Control | undefined;
        if (key === 't') {
          const verified = await owner.status();
          if (verified.version !== view.version) throw new TaskInterrupted();
          control = await controls(read, verified, details, draft, deadline);
        }
        if (key === 'p') control = view.state === 'running' ? 'pause' : 'resume';
        if (key === 'd') control = 'refresh';
        if (!control || !draft || !(await confirmControl(read, view, details, control))) continue;
        if (control === 'revoke') {
          const retired = revokeContinuity(settings.store, view.version);
          await terminal.read(
            {
              title: 'Checkpoint revoked',
              lines: [
                ...(retired.outstanding ? [warning('Some writes may still be unresolved. Check the memo.')] : []),
                'Run bun examples/agents/continuity.ts purge until done to erase saved pages.',
                'Disconnect the paired account separately to stop other tools.',
              ],
              keys: { q: 'Quit' },
            },
            available,
          );
          return;
        }
        // Local controls use the exact observed version. Recheck source access before extending it.
        if (control === 'assign' || control === 'resume') {
          if ((await owner.status()).version !== view.version) throw new TaskInterrupted();
        }
        if (control === 'pause') await owner.pause(view.version);
        else if (control === 'renew') await owner.renew(view.version);
        else {
          const next = owner.control(view.version, control);
          if ('assigned' in next) assigned = next.assigned;
        }
        break;
      }
    } catch (error) {
      if (!available()) return;
      showPage = undefined;
      assigned = undefined;
      const key = await terminal.read(
        {
          title: 'Task unavailable or changed',
          lines: [
            recovery(error),
            'Check saved results and pending links before retrying. No command is replayed automatically.',
            'To revoke offline, use bun examples/agents/continuity.ts revoke.',
          ],
          keys: { r: 'Reload', q: 'Quit' },
        },
        available,
      );
      if (key !== 'r') return;
    }
  }
}

async function main() {
  if (process.argv[2] === '--help') return console.log(help);
  const { REZICS_AGENT_TASK_ID: taskId, REZICS_AGENT_CHECKPOINT: path } = process.env;
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length !== 2 || !taskId || !path) {
    console.error(help);
    process.exitCode = 1;
    return;
  }
  const options = await continuityConnection();
  const store = openContinuityStore(path);
  try {
    const terminal = openTaskTerminal();
    try {
      await runTaskDesk({ ...options, store, taskId, assistantId: crypto.randomUUID() }, terminal);
    } catch (error) {
      if (!terminal.stopped()) throw error;
    } finally {
      terminal.close();
      if (terminal.stopped()) process.exitCode = 130;
    }
  } finally {
    store.close();
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch {
    console.error('Cannot open the task. Check the owner settings and private checkpoint. Use --help for setup.');
    process.exitCode ||= 1;
  }
}
