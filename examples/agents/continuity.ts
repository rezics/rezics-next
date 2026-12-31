import { createInterface } from 'node:readline/promises';
import {
  AgentError,
  createContinuityHost,
  manualAgentToken,
  purgeContinuity,
  revokeContinuity,
  type AgentOptions,
  type ContinuityScope,
  type ContinuitySelection,
} from '@rezics/client/agent';
import { localAgentHost } from './access.ts';
import { personalConnection } from './personal.ts';
import { openContinuityStore } from './reader-store.ts';
import { errorData } from './stdio.ts';

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new AgentError('Set ' + name + ' in the trusted host.');
  return value;
}

/** Only the installed CLI reads these settings. Nothing in MCP can select a database or assignment. */
export function openContinuity(): ContinuitySelection {
  const taskId = setting('REZICS_AGENT_TASK_ID');
  const assistantId = setting('REZICS_AGENT_ASSISTANT_ID');
  const store = openContinuityStore(setting('REZICS_AGENT_CHECKPOINT'));
  process.once('exit', () => store.close());
  return { store, taskId, assistantId };
}

const help = `bun examples/agents/continuity.ts <command>
  start-shelf       Start a Planned shelf review. Optionally set REZICS_AGENT_MEMO_ID.
  start-collection  Start at today's head of REZICS_AGENT_COLLECTION_ID.
  status            See progress, assignment, changes and outstanding decisions.
  step              Prepare the next page yourself.
  review            Keep selected rows or reconcile an earlier memo link.
  review-local      Keep a local shortlist without reading or writing the optional memo.
  outcomes          Inspect a page of saved results.
  pause, resume     Stop or continue. Resume a completed Collection to check for later changes.
  renew             Extend an open review to 30 days from now.
  takeover          Retire the assistant and pause for personal review.
  assign            Issue a fresh assistant ID and pause until you resume.
  refresh           Discard the uncommitted preview. The reviewed position stays put.
  cancel            Stop future steps. Already sent commands may still apply.
  revoke            Permanently cut off this checkpoint, even offline.
  purge             Erase up to 16 revoked or expired outcome pages. Repeat until done.

For an interactive review of an existing task, run bun examples/agents/task-desk.ts.
Use a private terminal and one dedicated REZICS_AGENT_CHECKPOINT in a 0700 directory.
Revoke and purge need only the local path. For other actions choose REZICS_AGENT_TOPICS=continuity,
one REZICS_AGENT_SESSION or a Kernel origin, account ID and token, and REZICS_AGENT_ACCESS=read
or draft. Only status and outcomes work with read access. Start prints the task and assignment
IDs. Keep them private. For an existing task set REZICS_AGENT_TASK_ID.
See examples/agents/continuity.md for approvals, disclosure and recovery.`;

export async function continuityConnection(): Promise<AgentOptions> {
  const {
    REZICS_ACCOUNT_ID: accountId,
    REZICS_ORIGIN: origin,
    REZICS_ACCESS_TOKEN: token,
    REZICS_AGENT_ACCESS: access = 'read',
  } = process.env;
  if (setting('REZICS_AGENT_TOPICS') !== 'continuity' || (access !== 'read' && access !== 'draft'))
    throw new AgentError('Choose the continuity topic alone with read or draft access.');
  if (process.env.REZICS_AGENT_POLICY_FILE !== undefined)
    throw new AgentError('Keep the assistant policy in its own host. Unset REZICS_AGENT_POLICY_FILE for owner review.');
  const personalSession = await personalConnection();
  const activity = localAgentHost(undefined, process.env.REZICS_AGENT_ACTIVITY);
  const settings = { access, ...(activity && { host: activity }) } as const;
  if (personalSession)
    return { ...settings, personalSession, origin: personalSession.origin, accountId: personalSession.accountId };
  if (!origin || !accountId || !token) throw new AgentError('Choose one private account and Kernel connection.');
  return { ...settings, origin, accountId, token: manualAgentToken(accountId, token) };
}

function positions(text: string) {
  if (text === 'none') return [];
  if (!/^[1-9][0-9]?(,[1-9][0-9]?){0,19}$/.test(text))
    throw new AgentError('Use comma-separated positions or none.');
  return text.split(',').map(Number);
}

async function main() {
  const command = process.argv[2] ?? 'help';
  if (command === 'help' || command === '--help') return console.log(help);
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length !== 3)
    throw new AgentError('Use a private owner terminal with just one command.');
  const store = openContinuityStore(setting('REZICS_AGENT_CHECKPOINT'));
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    terminal.close();
    process.exitCode = 130;
  };
  terminal.once('SIGINT', stop);
  const ask = async (prompt: string) => (await terminal.question(prompt + ' ', { signal: controller.signal })).trim();
  const show = (data: unknown) =>
    console.log(
      JSON.stringify(data, null, 2).replace(
        /[\p{Bidi_Control}\u0080-\u009f\u2028\u2029]/gu,
        (character) => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'),
      ),
    );
  const cancel = () => console.log('No decision saved.');
  try {
    if (command === 'purge') return show(purgeContinuity(store));
    if (command === 'revoke') {
      const { version } = store.load();
      show({ checkpoint: setting('REZICS_AGENT_CHECKPOINT'), version });
      console.log('This retires only the local task. Sent commands can still commit. Save any recovery details first.');
      if ((await ask('Type revoke to retire this checkpoint permanently.')) !== 'revoke') return cancel();
      show(revokeContinuity(store, version));
      console.log('Run purge until done. Disconnect a paired account separately to stop other tools.');
      return;
    }

    const start = command === 'start-shelf' || command === 'start-collection';
    const taskId = start ? crypto.randomUUID() : setting('REZICS_AGENT_TASK_ID');
    const assistantId = crypto.randomUUID();
    const options = await continuityConnection();
    const host = createContinuityHost({ ...options, store, taskId, assistantId });
    if (start) {
      const memoId = process.env.REZICS_AGENT_MEMO_ID;
      const scope: ContinuityScope =
        command === 'start-collection'
          ? { kind: 'collection', collectionId: setting('REZICS_AGENT_COLLECTION_ID') }
          : { kind: 'shelf', ...(memoId && { memoId }) };
      show({ origin: options.origin, accountId: options.accountId, scope, taskId });
      console.log(
        'Allow one assistant to see private pages, suggest selections, inspect outcomes and pause for up to 30 days.',
      );
      console.log('Only this terminal can accept selections or approve an exact link to your memo.');
      if ((await ask('Type start to approve or press Enter to leave.')) !== 'start') return cancel();
      show(await host.start(scope));
      show({ REZICS_AGENT_TASK_ID: taskId, REZICS_AGENT_ASSISTANT_ID: assistantId });
      return;
    }
    if (command === 'outcomes') return show(await host.outcomes(Number(await ask('Which saved page number?'))));
    if (command === 'status') return show(await host.status());

    // After opening the connection, local controls need only the observed version.
    const { version } = store.load();
    if (command === 'step') return show(await host.step(version));
    if (command === 'review' || command === 'review-local') {
      const outcome = await host.review(version, async (view) => {
        const { preview, pending, memo } = view;
        if (!preview) return 'cancel';
        show(view);
        if (preview.reasons?.length) console.log('Assistant reasons are unverified suggestions.');
        if (pending) {
          const target = preview.items[pending.position - 1];
          if (target?.kind !== 'shelf') return 'cancel';
          if (!memo) {
            console.log('No memo read. This gives up retries and preserves the reported effect, even if unknown.');
            return (await ask('Type reconcile to acknowledge or Enter to stop.')) === 'reconcile' ? 'reconcile' : 'cancel';
          }
          const visible = memo.linkedPositions.includes(pending.position);
          show({ subjectId: target.subjectId, linkedNow: !visible && memo.hiddenLinks ? null : visible });
          if (!visible && memo.hiddenLinks) console.log('Some links are hidden. Check this memo with catalogue access.');
          console.log('The current link alone cannot prove an earlier write. A refusal can follow a lost success.');
          if (view.stale) {
            console.log('The shelf changed. Reconcile the original decision and review the current shelf again.');
            return (await ask('Type reconcile to end retries or Enter to stop.')) === 'reconcile' ? 'reconcile' : 'cancel';
          }
          const answer = await ask(
            'Type reconcile to record the displayed effect as is, retry for the same key and version, or Enter to stop.',
          );
          return answer === 'retry' || answer === 'reconcile' ? answer : 'cancel';
        }
        if (preview.gap) {
          console.log('History was lost. Earlier results are partial. Review the current Collection independently.');
          return (await ask('Type gap to acknowledge missing history or Enter to leave it open.')) === 'gap'
            ? 'acknowledge_gap'
            : 'cancel';
        }
        const input = await ask('Keep positions such as 1,3 or type none. Press Enter to leave this page open.');
        if (!input) return 'cancel';
        const selected = positions(input);
        let link: number | undefined;
        if (selected.length && memo && !memo.canAddSubject)
          console.log('Local selection only. Adding links needs memo edits and catalogue reads.');
        if (selected.length && memo?.canAddSubject) {
          const position = await ask('Optionally add one kept Subject to this private memo. Enter its position or skip.');
          if (position !== 'skip') {
            if (!position) return 'cancel';
            link = Number(position);
            if (!selected.includes(link)) throw new AgentError('Choose a kept position.');
            show({ link: preview.items[link - 1], memoId: memo.memoId, expectedVersionId: memo.versionId });
          }
        }
        show({ keep: selected, passOtherAvailablePositions: true });
        const confirm = link === undefined ? 'save' : 'link';
        if ((await ask('Type ' + confirm + ' to approve this exact decision.')) !== confirm) return 'cancel';
        return { selected, ...(link !== undefined && { link }) };
      }, command === 'review' ? 'review' : 'local');
      show(outcome);
      if (outcome.pending) console.log('A link remains unresolved. Inspect it with review before continuing.');
      return;
    }

    if (
      command !== 'pause' &&
      command !== 'renew' &&
      command !== 'resume' &&
      command !== 'cancel' &&
      command !== 'takeover' &&
      command !== 'assign' &&
      command !== 'refresh'
    )
      throw new AgentError('Unknown owner command. Use help.');
    show({ taskId, account: options.accountId, version });
    if (command === 'cancel')
      console.log('Future steps and retries stop. Sent writes may still apply. Review any pending memo first.');
    if (command === 'assign') console.log('The new assistant can see saved results and pending pages after assignment.');
    if ((await ask('Type ' + command + ' to confirm.')) !== command) return cancel();
    if (command === 'pause') return show(await host.pause(version));
    if (command === 'renew') return show(await host.renew(version));
    const state = host.control(version, command);
    show(state);
    if ('assigned' in state) show({ REZICS_AGENT_TASK_ID: taskId, REZICS_AGENT_ASSISTANT_ID: state.assigned });
  } finally {
    terminal.close();
    store.close();
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(JSON.stringify(errorData(error)));
    process.exitCode ||= 1;
  }
}
