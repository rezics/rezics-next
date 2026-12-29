import { expect, test } from 'bun:test';
import { access, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { newLibraryId, type LibraryWrite } from '@rezics/library-contract';
import { extensionHost, hostCli } from '../../scripts/host-fixture';
import { createLibraryAutomation, type LibraryReview } from './automation-library';
import { createLibraryHost } from './host';
import { record } from './rpc-values';

const scope = 'local';
const id = '00000000-0000-4000-8000-000000000002';
const targetId = '00000000-0000-4000-8000-000000000003';
const ref = { scope, resourceId: id, targetId } as const;
const project: LibraryWrite = {
  scope,
  id,
  commandId: newLibraryId(),
  expectedRevision: 0,
  draft: { kind: 'project', name: 'Beacon', targets: [{ id: targetId, kind: 'folder', name: 'Web' }] },
};
const earlier: LibraryWrite = {
  ...project,
  id: '00000000-0000-4000-8000-000000000001',
  commandId: newLibraryId(),
  draft: { kind: 'asset', name: 'Aurora', targets: [] },
};

async function fixture(libraryReview?: LibraryReview) {
  const temp = resolve(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'library-commands-'));
  const dataDir = join(root, 'profile');
  const host = await createLibraryHost({
    dataDir,
    catalogUrl: 'https://catalog.example.test',
    webUrl: 'https://example.test',
    launcherVersion: '0.1.0',
    automation: libraryReview ? { libraryReview } : {},
    openExternal: async () => {},
  });
  const folder = join(root, 'private-checkout');
  await mkdir(folder);
  return {
    dataDir,
    host,
    folder,
    cli: hostCli(dataDir).cli,
    async close() {
      await host.close();
      await rm(root, { recursive: true, force: true });
    },
  };
}

test('a trusted CLI follows an empty page, pins a target and repairs a binding without changing files', async () => {
  const f = await fixture();
  const { cli, folder } = f;
  try {
    expect(await cli('agent-library-offer', { scope }, 2)).toMatchObject({ state: 'desktop-required' });
    await cli('library-write', earlier);
    const receipt = await cli('library-write', project);
    expect(await cli('library-write', project)).toEqual(receipt);
    const search = { scope, limit: 1, query: 'beacon' };
    const first = await cli('library-find', search);
    expect(first.items).toEqual([]);
    expect(first.next).toBeTruthy();
    expect(await cli('library-find', { ...search, cursor: first.next })).toMatchObject({ items: [{ id }], next: null });
    const pinned = await cli('library-read', { ref });
    expect((await cli('library-read', { ref: pinned.link })).ref).toEqual({ ...ref, revision: 1 });
    const location = { kind: 'folder', path: folder };
    const { planId } = await cli('library-plan', { edits: [{ action: 'bind', ref, location }] });
    expect(await cli('library-resolve', { ref })).toMatchObject({ status: 'unbound' });
    const applied = await cli('library-apply', { planId });
    expect(applied).toMatchObject({ state: 'done', outcomes: [{ status: 'saved' }] });
    expect(await cli('library-inspect', { planId })).toEqual(applied);
    expect(await cli('library-apply', { planId })).toEqual(applied);
    expect((await cli('library-identify', { scope, location })).items).toContainEqual(expect.objectContaining(ref));

    const { binding } = await cli('library-resolve', { ref });
    const moved = folder + '-moved';
    await rename(folder, moved);
    await mkdir(folder);
    expect((await cli('library-resolve', { ref, bindingId: binding.id })).status).not.toBe('ready');
    const fix = await cli('library-rebind', {
      ref,
      id: binding.id,
      revision: binding.revision,
      location: { kind: 'folder', path: moved },
    });
    expect((await cli('library-apply', { planId: fix.planId })).state).toBe('done');
    expect(await cli('library-resolve', { ref })).toMatchObject({ status: 'ready', location: { path: moved } });
    const [row] = (await cli('library-bindings', { ref })).items;
    const unlink = await cli('library-unlink', { ref, id: row.id, revision: row.revision });
    expect((await cli('library-apply', { planId: unlink.planId })).outcomes).toMatchObject([{ status: 'removed' }]);
    await access(folder);
    await access(moved);
    expect((await cli('library-resolve', { ref })).status).toBe('unbound');
    await cli('library-write', {
      ...project,
      expectedRevision: 1,
      commandId: newLibraryId(),
      draft: { ...project.draft, name: 'Beacon 2' },
    });
    expect(await cli('library-read', { ref: pinned.link }, 2)).toMatchObject({ state: 'changed' });
  } finally {
    await f.close();
  }
}, 30_000);

// Use a live stdio conversation so later requests use the actual opaque handles from this client.
async function client(dataDir: string, privatePath: string) {
  const child = Bun.spawn([...extensionHost, '--data-dir', dataDir, 'agent-mcp'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    signal: AbortSignal.timeout(20_000),
  });
  const reader = child.stdout.getReader();
  const stderr = new Response(child.stderr).text();
  const decoder = new TextDecoder();
  let id = 0;
  let pending = '';
  async function send(method: string, params: object, notification = false) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...(!notification && { id: ++id }), method, params }) + '\n');
    await child.stdin.flush();
    if (notification) return;
    while (!pending.includes('\n')) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error('The MCP host disconnected.');
      pending += decoder.decode(chunk.value, { stream: true });
    }
    const line = pending.slice(0, pending.indexOf('\n'));
    pending = pending.slice(line.length + 1);
    expect(line).not.toContain(JSON.stringify(privatePath).slice(1, -1));
    expect(line).not.toContain('private-checkout');
    return JSON.parse(line);
  }
  await send('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'fixture', version: '1' },
  });
  await send('notifications/initialized', {}, true);
  return {
    async call(name: string, args: object, error = false) {
      const reply = await send('tools/call', { name, arguments: args });
      expect(reply.result.isError).toBe(error);
      return JSON.parse(reply.result.content[0].text);
    },
    async close() {
      await child.stdin.end();
      expect(await child.exited, await stderr).toBe(0);
    },
  };
}

test('MCP uses only the desktop offer, guards a picked object and never discloses the review paths', async () => {
  let picked = '';
  let allow = false;
  let hide = () => {};
  const reviews: string[] = [];
  const f = await fixture({
    active: () => true,
    onHide(withdraw) {
      hide = withdraw;
      return () => {
        hide = () => {};
      };
    },
    pick: async () => picked,
    async approve(_message, details, action) {
      reviews.push(details);
      return action !== 'Apply changes' || allow;
    },
  });
  picked = f.folder;
  const opened: unknown[] = [];
  let withdrawDuringReview = false;
  f.host.resources.connect({
    currentAccount: () => undefined,
    cloud() {
      throw new Error('Offline example.');
    },
    async review(request) {
      reviews.push(JSON.stringify(request));
      if (withdrawDuringReview) hide();
      return true;
    },
    async dispatch(destination) {
      opened.push(destination);
    },
  });
  const mcp = await client(f.dataDir, picked);
  const { call } = mcp;
  try {
    const { offerId } = await call('library_offer', { scope });
    const request = { offerId, ref };
    await f.cli('library-write', earlier);
    expect(await call('library_write', { offerId, ...project })).toMatchObject({ id, revision: 1 });
    const { next: cursor } = await call('library_list', { offerId, scope, limit: 1 });
    await call('library_find', { offerId, scope, query: 'Beacon', cursor }, true);
    expect((await call('library_list', { limit: 1, scope, cursor, offerId })).items).toMatchObject([{ id }]);
    expect((await call('library_read', request)).item).toMatchObject(project.draft!);
    expect(await call('library_list', { offerId, scope: 'personal' }, true)).toMatchObject({ state: 'invalid-input' });
    const plan = (location: unknown, error = false) =>
      call('library_plan', { offerId, edits: [{ action: 'bind', ref, location }] }, error);
    await plan({ kind: 'folder', path: picked }, true);
    const pick = async () => (await call('library_pick', { offerId, kind: 'folder' })).location;
    const previous = await pick();
    await rename(picked, picked + '-old');
    await mkdir(picked);
    expect(await plan(previous, true)).toMatchObject({ state: 'stale-handle' });
    expect(await call('library_match', { ...request, location: previous }, true)).toMatchObject({
      state: 'stale-handle',
    });
    const location = await pick();
    const scan = await call('library_discover', { ...request, root: location });
    expect(scan.items).toEqual([{ kind: 'folder', match: 'picked', location: expect.any(String) }]);
    await call('library_discover', { ...request, root: scan.items[0].location }, true);
    const { planId, edits } = await plan(scan.items[0].location);
    expect(edits[0]).toMatchObject({ ref: { ...ref, revision: 1 }, location: scan.items[0].location });
    const ticket = { offerId, planId };
    expect(await call('library_apply', ticket, true)).toMatchObject({ state: 'cancelled' });
    expect((await call('library_resolve', request)).status).toBe('unbound');
    allow = true;
    const applied = await call('library_apply', ticket);
    expect(applied).toMatchObject({ state: 'done', outcomes: [{ status: 'saved' }] });
    expect(await call('library_inspect', ticket)).toEqual(applied);
    const recognized = await call('library_discover', { ...request, root: location });
    expect(recognized.items).toEqual([
      { kind: 'folder', match: 'recognized', association: 'linked', location: expect.any(String) },
    ]);
    const existing = await call('library_match', { ...request, location });
    expect(existing).toEqual({ state: 'linked', revision: 1, id: expect.any(String) });
    expect((await call('library_identify', { offerId, scope, location })).items).toContainEqual(
      expect.objectContaining(ref),
    );
    const direct = await f.cli('library-resolve', { ref });
    expect(direct.location.path).toBe(picked);
    expect(existing.id).not.toBe(direct.binding.id);
    expect((await call('library_resolve', { ...request, bindingId: existing.id })).status).toBe('ready');
    const other = await f.cli('library-plan', {
      edits: [{ action: 'bind', ref, location: { kind: 'folder', path: picked + '-old' } }],
    });
    await f.cli('library-apply', { planId: other.planId });
    const rows = (await call('library_bindings', { ...request, location })).items;
    const matches = rows.filter((item: { matchesLocation: boolean }) => item.matchesLocation);
    expect(rows).toHaveLength(2);
    expect(matches).toHaveLength(1);
    const [binding] = matches;
    expect(await call('library_resolve', { ...request, bindingId: binding.id })).toMatchObject({
      status: 'ready',
      kind: 'folder',
    });
    expect(reviews.join(' ')).toContain('private-checkout');
    expect(binding.id).not.toBe(direct.binding.id);
    await call('library_resolve', { ...request, bindingId: direct.binding.id }, true);
    const selected = { ...request, bindingId: binding.id };
    expect(await call('library_open', selected)).toMatchObject({ status: 'opened', ref: { ...ref, revision: 1 } });
    expect(opened).toEqual([{ kind: 'folder', path: picked }]);
    withdrawDuringReview = true;
    await call('library_open', selected, true);
    expect(opened).toHaveLength(1);
    expect(await call('library_read', request, true)).toMatchObject({ state: 'offer-required' });
    const replacement = await call('library_offer', { scope });
    expect(await call('library_end', { offerId: replacement.offerId })).toMatchObject({ state: 'withdrawn' });
  } finally {
    await mcp.close();
    await f.close();
  }
}, 30_000);

test('lost apply replies require fresh retry review and a principal change cancels pending disclosure', async () => {
  const f = await fixture();
  try {
    const base = f.host.resources.session();
    await base.reader.save(project);
    let epoch = base.epoch;
    let attempts = 0;
    let approveRetry = false;
    const bindings = base.bindings;
    const apply = bindings.apply.bind(bindings);
    bindings.apply = async (planId) => {
      const result = await apply(planId);
      if (++attempts === 1) throw new Error(f.folder);
      return result;
    };
    const dispatch = createLibraryAutomation(
      {
        session: () => ({
          ...base,
          epoch,
          bindings,
        }),
      },
      {
        active: () => true,
        pick: async () => f.folder,
        async approve(_message, _details, action) {
          if (action === 'Share definition') epoch = newLibraryId();
          return action !== 'Retry changes' || approveRetry;
        },
      },
    );
    const offer = record((await dispatch('offer', true, { scope, resourceId: id })).value);
    const offerId = offer.offerId;
    expect((await dispatch('list', true, { offerId, scope })).partial).toBe(true);
    const { location } = record((await dispatch('pick', true, { offerId, kind: 'folder' })).value);
    const { planId } = record(
      (await dispatch('plan', true, { offerId, edits: [{ action: 'bind', ref, location }] })).value,
    );
    const ticket = { offerId, planId };
    const first = await dispatch('apply', true, ticket);
    expect(first.value).toMatchObject({ state: 'uncertain', retryable: true });
    expect(JSON.stringify(first.value)).not.toContain('private-checkout');
    expect(await dispatch('apply', true, ticket)).toEqual(first);
    expect((await dispatch('retry', true, ticket)).value).toMatchObject({ state: 'cancelled' });
    expect(attempts).toBe(1);
    approveRetry = true;
    expect((await dispatch('retry', true, ticket)).value).toMatchObject({ state: 'done' });
    expect((await dispatch('retry', true, ticket)).value).toMatchObject({ state: 'done' });
    expect(attempts).toBe(2);
    expect((await bindings.list(ref)).items).toHaveLength(1);
    expect((await dispatch('read', true, { offerId, ref })).value).toMatchObject({ state: 'changed' });
    expect((await dispatch('inspect', true, ticket)).value).toMatchObject({ state: 'offer-required' });
    expect((await dispatch('open', true, { offerId, ref })).partial).toBe(true);
  } finally {
    await f.close();
  }
});

test('personal team discovery shares only approved page labels and requires a fresh offer for the team', async () => {
  let share = false;
  let removed = false;
  let withdrawDuringReview = false;
  const f = await fixture({
    active: () => true,
    pick: async () => null,
    approve: async (_message, details, action) => {
      if (action !== 'Share this page') return true;
      expect(details).toContain('North');
      expect(details).not.toContain('private-handle');
      if (withdrawDuringReview) removed = true;
      return share;
    },
  });
  const { host } = f;
  const teamId = newLibraryId();
  const team = 'organization:' + teamId;
  const account = { accountId: newLibraryId(), signal: new AbortController().signal };
  let requested = 0;
  host.resources.connect({
    currentAccount: () => account,
    cloud: () => ({
      async find() {
        return { items: [], next: null };
      },
      async get() {
        throw new Error('Unexpected read.');
      },
      async save() {
        throw new Error('Unexpected write.');
      },
      async teams() {
        requested++;
        if (removed) return { items: [], next: null };
        return { items: [{ id: teamId, displayName: 'North', handle: 'private-handle', owner: true }], next: null };
      },
    }),
    review: async () => false,
    dispatch: async () => {},
  });
  const offer = async (scope: string, resourceId?: string) =>
    record((await host.automate({ command: 'agent-library-offer', argument: { scope, resourceId } })).value).offerId;
  const lookup = (offerId: unknown) => host.automate({ command: 'agent-library-teams', argument: { offerId } });
  const list = (offerId: unknown) =>
    host.automate({ command: 'agent-library-list', argument: { offerId, scope: team } });
  try {
    expect((await lookup(await offer('personal', id))).partial).toBe(true);
    expect(requested).toBe(0);
    const personal = await offer('personal');
    expect((await lookup(personal)).value).toMatchObject({ state: 'cancelled' });
    share = true;
    expect((await lookup(personal)).value).toEqual({ items: [{ scope: team, name: 'North' }], next: null });
    withdrawDuringReview = true;
    expect((await lookup(personal)).value).toMatchObject({ state: 'changed' });
    removed = false;
    expect((await list(personal)).partial).toBe(true);
    const selected = await offer(team);
    expect((await list(selected)).value).toEqual({ items: [], next: null });
    expect((await lookup(selected)).partial).toBe(true);
  } finally {
    await f.close();
  }
});
