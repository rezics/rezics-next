import { lstatSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { AgentError, manualAgentToken, rezicsAgent, type CommunitySelection } from '@rezics/client/agent';
import { privateRecord } from './access.ts';
import { privateParent } from './reader-store.ts';
import { errorData, terminalText } from './stdio.ts';

const limit = 128 * 1024;
type Host = ReturnType<typeof rezicsAgent>;
type Change = CommunitySelection['change'];
type Schedule = Extract<Change, { kind: 'schedule' }>;
type Publication = Extract<Change, { kind: 'publish' }>;
type Window = { text: string; nextOffset: number | null };
type Prepared = {
  change: Change;
  managerId?: string;
  previous?: { readingSchedule: { id: string }[] };
  rules?: (Window & { postId: string; revisionId: string }) | null;
  parent?: Window;
  slowMode?: { state: string; admissionState?: string };
};
type Terminal = { show: (text: string) => void; ask: (message: string) => string | null };

function changed(): never {
  throw new AgentError('The proposal, connection or current evidence changed. Start a fresh review.');
}

// Read only visible text, a window at a time. The reviewed revisions pin every continuation.
async function moreText(host: Host, review: Prepared, change: Publication, terminal: Terminal) {
  const { placeId, destination } = change.draft;
  const { rules, parent } = review;
  for (const source of ['rules', 'parent'] as const) {
    let offset = (source === 'rules' ? rules : parent)?.nextOffset;
    while (offset != null) {
      if (terminal.ask('Type next to read more of the ' + source + ', or press Enter to cancel.') !== 'next')
        return false;
      let page: Window;
      if (source === 'rules') {
        if (!rules || !change.audience.headRevisionId) changed();
        const rulesPosition = { headRevisionId: change.audience.headRevisionId, revisionId: rules.revisionId, offset };
        const current = (await host.call('discussion_destination', { placeId, rulesPosition })) as Pick<
          Prepared,
          'rules'
        >;
        if (current.rules?.postId !== rules.postId || current.rules.revisionId !== rules.revisionId) changed();
        page = current.rules;
      } else {
        if (destination.kind !== 'reply') changed();
        const { threadId, parentId, parentRevisionId } = destination;
        const current = (await host.call('discussion_post', {
          threadId,
          postId: parentId,
          revisionId: parentRevisionId,
          offset,
        })) as Window & { placeId: string; postId: string; revisionId: string };
        if (current.placeId !== placeId || current.postId !== parentId || current.revisionId !== parentRevisionId)
          changed();
        page = current;
      }
      if (
        typeof page.text !== 'string' ||
        (page.nextOffset !== null && (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset))
      )
        changed();
      terminal.show(terminalText({ source, offset, text: page.text }));
      offset = page.nextOffset;
    }
  }
  return true;
}

// Kernel requires an exact public Edition. Never use the manager's account to supply a missing label or grant.
async function editions(publicHost: Host, schedule: Schedule) {
  const rows = [];
  for (const subjectId of new Set(schedule.readingSchedule.map((entry) => entry.editionId))) {
    const row = (await publicHost.call('subject_inspect', { subjectId })) as {
      id: string;
      type: string;
      label: unknown;
      revision: number;
      release: string;
    };
    if (row.id !== subjectId || row.type !== 'bf:Instance' || !Number.isSafeInteger(row.revision))
      throw new AgentError('Choose the exact public Edition for every meeting.');
    rows.push({ id: row.id, label: row.label, revision: row.revision, release: row.release });
  }
  return rows;
}

/** The trusted terminal chooses the two files and the sole prepare operation. No proposal can provide an approval. */
export async function reviewCommunity(
  args: readonly string[],
  terminal: Terminal,
  env: Readonly<Record<string, string | undefined>> = process.env,
  transport: typeof fetch = globalThis.fetch,
) {
  const [kind, source, destination] = args;
  const { REZICS_ORIGIN: origin, REZICS_ACCOUNT_ID: accountId, REZICS_ACCESS_TOKEN: token } = env;
  if (
    args.length !== 3 ||
    (kind !== 'discussion' && kind !== 'club') ||
    !source ||
    !destination ||
    !origin ||
    new URL(origin).origin !== origin ||
    !accountId ||
    !token ||
    env.REZICS_AGENT_TOPICS !== 'community' ||
    (env.REZICS_AGENT_ACCESS ?? 'read') !== 'read' ||
    Object.keys(env).some(
      (name) => name.startsWith('REZICS_AGENT_') && name !== 'REZICS_AGENT_TOPICS' && name !== 'REZICS_AGENT_ACCESS',
    )
  )
    throw new AgentError('Choose discussion or club, a private proposal, a new file and one read-only community account.');
  privateParent(source);
  privateParent(destination);
  if (lstatSync(destination, { throwIfNoEntry: false })) throw new AgentError('Choose a new approval file.');
  const proposal = privateRecord(source, limit);
  const current = () => proposal.isCurrent() && manualAgentToken(accountId, token) === token;
  const read = {
    origin,
    host: { isCurrent: current },
    fetch: (async (input, init) => {
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      if (method !== 'GET') changed();
      return transport(input, init);
    }) as typeof fetch,
  };
  const host = rezicsAgent({ ...read, accountId, token: manualAgentToken(accountId, token), topics: ['community'] });
  const tool = kind === 'discussion' ? 'discussion_prepare' : 'club_prepare';
  const prepared = (await host.call(tool, proposal.value)) as Prepared;
  const { change } = prepared;
  terminal.show(terminalText({ origin, accountId, ...prepared }));
  let recheck: () => Promise<boolean>;
  if (change.kind === 'publish') {
    if (kind !== 'discussion' || change.authorId !== accountId) changed();
    if (
      change.draft.destination.kind === 'reply' &&
      (prepared.slowMode?.state !== 'current' || prepared.slowMode.admissionState !== 'ready')
    )
      throw new AgentError('Check the discussion again when slow mode allows a reply.');
    terminal.show('Check the full wording, author, licence, destination, audience, links and classification or parent.');
    terminal.show('Protected audiences can change. Rules and parent text exclude spoilers and media.');
    if (!(await moreText(host, prepared, change, terminal))) return false;
    recheck = async () => isDeepStrictEqual(prepared, await host.call(tool, proposal.value));
  } else {
    if (kind !== 'club' || prepared.managerId !== accountId || !prepared.previous) changed();
    const before = new Set(prepared.previous.readingSchedule.map(({ id }) => id));
    const after = new Set(change.readingSchedule.map(({ id }) => id));
    const publicHost = rezicsAgent({ ...read, topics: ['subjects'] });
    const assignments = await editions(publicHost, change);
    terminal.show(
      terminalText({
        added: [...after].filter((id) => !before.has(id)),
        retained: [...after].filter((id) => before.has(id)),
        removed: [...before].filter((id) => !after.has(id)),
        editions: assignments,
      }),
    );
    terminal.show('This replaces the entire member schedule. Check every date, Edition, assignment, link and removal.');
    if (!after.size) terminal.show('All meetings will be removed.');
    // Preparing twice would issue different IDs for new meetings. Recheck the exact preceding state instead.
    recheck = async () =>
      isDeepStrictEqual(prepared.previous, await host.call('club_read', { realmId: change.realmId })) &&
      isDeepStrictEqual(assignments, await editions(publicHost, change));
  }
  if (terminal.ask('Type approve to authorize this exact change for ten minutes. Enter cancels.') !== 'approve')
    return false;
  const expiresAt = Date.now() + 600_000;
  if (!current() || !(await recheck())) changed();
  const selection: CommunitySelection = {
    version: 1,
    origin,
    accountId,
    key: crypto.randomUUID(),
    expiresAt,
    change,
  };
  const text = JSON.stringify(selection) + '\n';
  if (Buffer.byteLength(text) > limit) throw new AgentError('Reduce the proposal to fit the private selection file.');
  privateParent(destination);
  if (!current() || Date.now() >= expiresAt) changed();
  writeFileSync(destination, text, { flag: 'wx', mode: 0o600 });
  return true;
}

if (import.meta.main) {
  try {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw new AgentError('Review in your own private terminal with interactive input and output.');
    const saved = await reviewCommunity(process.argv.slice(2), { show: (text) => console.log(text), ask: prompt });
    if (saved) console.log('Saved one private selection. No content was published or changed.');
  } catch (error) {
    console.error(JSON.stringify(errorData(error)));
    process.exitCode = 1;
  }
}
