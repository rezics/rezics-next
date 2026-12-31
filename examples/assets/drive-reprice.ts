import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { DriveError, exchange, type DriveCall } from '@rezics/client/drive';
import { CHARGE_CATEGORIES, type DriveRequest, type DriveResponse } from '@rezics/operations/drive';
import { client, UsageError } from './media-client.ts';

const help = `Use bun examples/assets/drive-reprice.ts with one of these commands
  preview DIRECTORY CATEGORY [ACCOUNT_ID [RESOURCE_ID]]
  undo DIRECTORY CATEGORY BATCH_ID [ACCOUNT_ID [RESOURCE_ID]]
  commit DIRECTORY APPROVAL
  resume DIRECTORY`;

type Scope = Omit<DriveRequest['chargeReview'], 'cursor'>;
type Item = DriveResponse['chargeReview']['items'][number];
type Change = Omit<Item, 'quote'>;
type Page = { previous: string | null; changes: Change[] };
type State = {
  origin: string;
  operator: string;
  scope: Scope;
  phase: 'preview' | 'ready' | 'running' | 'complete';
  counts: Record<Item['status'], number>;
  delta: Record<Exclude<keyof Item['current'], 'revision'>, string>;
  cursor: string | null;
  head: string | null;
  offset: number;
  pending: { key: string; quote: string } | null;
  verified: number;
  conflicts: number;
};

function digest(data: string) {
  return createHash('sha256').update(data).digest('hex');
}

async function save(dir: string, name: string, data: string) {
  const temp = join(dir, crypto.randomUUID());
  const file = await open(temp, 'wx', 0o600);
  try {
    await file.writeFile(data);
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(temp, join(dir, name));
  const folder = await open(dir, 'r');
  try {
    await folder.sync();
  } finally {
    await folder.close();
  }
}

async function load(dir: string, name: string) {
  const file = await open(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 65536 || stat.nlink !== 1 || stat.mode & 0o077)
      throw new UsageError('Expected a private checkpoint file.');
    return await file.readFile('utf8');
  } finally {
    await file.close();
  }
}

function approval({ origin, operator, scope, counts, delta, head }: State) {
  return digest(JSON.stringify({ origin, operator, scope, counts, delta, head }));
}

async function preview(call: DriveCall, dir: string, state: State, checkpoint: () => Promise<void>) {
  while (state.phase === 'preview') {
    const page = await call('chargeReview', { ...state.scope, ...(state.cursor && { cursor: state.cursor }) });
    const changes: Change[] = [];
    for (const { quote, ...item } of page.items) {
      state.counts[item.status]++;
      if (!quote) continue;
      changes.push(item);
      for (const key of ['chargedBytes', 'distributionBytes', 'archiveBytes'] as const)
        state.delta[key] = String(BigInt(state.delta[key]) + BigInt(item.proposed[key]) - BigInt(item.current[key]));
    }
    // Link pages backwards. Commit verifies the entire approved chain one page
    // at a time, including after a restart, without loading an account in memory.
    if (changes.length) {
      const data = JSON.stringify({ previous: state.head, changes } satisfies Page);
      state.head = digest(data);
      await save(dir, state.head + '.json', data);
    }
    state.cursor = page.next;
    if (!state.cursor) state.phase = 'ready';
    await checkpoint();
  }
}

async function apply(call: DriveCall, state: State, item: Change, checkpoint: () => Promise<void>) {
  const { category, accountId, resourceId } = item;
  const target = { category, accountId, resourceId };
  const exact = { ...state.scope, ...target };
  let replay = !!state.pending;
  for (;;) {
    if (!state.pending) {
      const [fresh] = (await call('chargeReview', exact)).items;
      if (!fresh?.quote || fresh.basis !== item.basis) return false;
      state.pending = { key: crypto.randomUUID(), quote: fresh.quote };
      await checkpoint();
    }
    try {
      await call('reprice', { ...target, basis: item.basis, quote: state.pending.quote }, state.pending.key);
      break;
    } catch (error) {
      if (!(error instanceof DriveError)) throw error;
      if (error.status === 403 || error.status === 404) {
        // Erasure can close the owner fence before the pricing row is reached.
        // A revoked administrator must stop even if the resource also disappeared.
        const [fresh] = (await call('chargeReview', exact)).items;
        if (fresh?.basis !== item.basis) return false;
      }
      if (error.status !== 412) throw error;
      // A lost response must replay the original key and body first. An expired
      // quote can be replaced only after a definitive rejection and a fresh match.
      if (!replay) return false;
      state.pending = null;
      replay = false;
    }
  }
  const [now] = (await call('chargeReview', { ...exact, mode: 'apply' })).items;
  return (
    !!now &&
    now.status !== 'withdrawn' &&
    now.status !== 'pending' &&
    (now.status === 'already_applied') === (exact.mode === 'apply') &&
    now.current.revision === item.proposed.revision &&
    now.current.chargedBytes === item.proposed.chargedBytes &&
    now.current.distributionBytes === item.proposed.distributionBytes &&
    now.current.archiveBytes === item.proposed.archiveBytes
  );
}

async function commit(call: DriveCall, dir: string, state: State, checkpoint: () => Promise<void>) {
  while (state.head) {
    if (!/^[a-f0-9]{64}$/.test(state.head)) throw new UsageError('Invalid checkpoint.');
    const data = await load(dir, state.head + '.json');
    if (digest(data) !== state.head) throw new UsageError('Preview page changed.');
    const { changes, previous }: Page = JSON.parse(data);
    while (state.offset < changes.length) {
      const item = changes[state.offset]!;
      if (await apply(call, state, item, checkpoint)) state.verified++;
      else {
        state.conflicts++;
        console.error(JSON.stringify({ conflict: item.resourceId, accountId: item.accountId }));
      }
      state.pending = null;
      state.offset++;
      await checkpoint();
    }
    state.head = previous;
    state.offset = 0;
    await checkpoint();
  }
  state.phase = 'complete';
  await checkpoint();
}

async function run([verb, dir, ...args]: string[]) {
  if (!dir || !verb) throw new UsageError(help);
  const kernel = client(true);
  const origin = process.env.REZICS_ORIGIN!;
  const call: DriveCall = (op, input, key) => exchange(kernel, op, input, key);
  const { accountId: operator, actions } = await call('capabilities', {});
  if (!actions.includes('admin')) throw new UsageError('Drive administration is required.');
  let state: State;
  const checkpoint = () => save(dir, 'state.json', JSON.stringify(state));
  if (verb === 'preview' || verb === 'undo') {
    const selected = args.shift();
    const category = CHARGE_CATEGORIES.find((name) => name === selected);
    const batchId = verb === 'undo' ? args.shift() : crypto.randomUUID();
    const [accountId, resourceId] = args;
    if (!category || !batchId || args.length > 2 || args.some((arg) => !arg)) throw new UsageError(help);
    state = {
      origin,
      operator,
      scope: {
        category,
        batchId,
        mode: verb === 'undo' ? 'undo' : 'apply',
        ...(accountId && { accountId }),
        ...(resourceId && { resourceId }),
      },
      phase: 'preview',
      counts: { change: 0, unchanged: 0, withdrawn: 0, pending: 0, already_applied: 0 },
      delta: { chargedBytes: '0', distributionBytes: '0', archiveBytes: '0' },
      cursor: null,
      head: null,
      offset: 0,
      pending: null,
      verified: 0,
      conflicts: 0,
    };
    await mkdir(dir, { mode: 0o700 });
    await checkpoint();
  } else {
    if (!(verb === 'commit' && args.length === 1) && !(verb === 'resume' && !args.length)) throw new UsageError(help);
    state = JSON.parse(await load(dir, 'state.json'));
    if (state.origin !== origin || state.operator !== operator)
      throw new UsageError('Use the same origin and operator.');
    if (verb === 'commit') {
      if (state.phase !== 'ready' || args[0] !== approval(state)) throw new UsageError('Confirm a completed preview.');
      state.phase = 'running';
      await checkpoint();
    }
  }
  if (state.phase === 'preview') await preview(call, dir, state, checkpoint);
  if (state.phase === 'running') await commit(call, dir, state, checkpoint);
  const { scope, phase, counts, delta, verified, conflicts } = state;
  if (conflicts) process.exitCode = 2;
  return { scope, phase, counts, delta, verified, conflicts, ...(phase === 'ready' && { approval: approval(state) }) };
}

try {
  console.log(JSON.stringify(await run(Bun.argv.slice(2)), null, 2));
} catch (error) {
  console.error(
    error instanceof UsageError || error instanceof DriveError
      ? error.message
      : 'Check the arguments, origin and private checkpoint directory.',
  );
  process.exitCode = 1;
}
