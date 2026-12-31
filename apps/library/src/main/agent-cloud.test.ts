import { fixtureAccess } from '../../scripts/device-access-fixture';
import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { extensionHost, hostCli, startCommand } from '../../scripts/host-fixture';
import { collectSubject, createCloud } from './agent-cloud';
import { createLibraryHost } from './host';

const catalogUrl = 'https://catalog.example.test';
const first = '018943aa-abcd-4abc-9abc-0123456789ab';
const second = '018943aa-abcd-4abc-9abc-0123456789ac';
const token = 'private-bearer';
const accountId = 'private-account';
const name = 'Private edition';

async function fixture() {
  const temporary = resolve(import.meta.dir, '../../.temp');
  await mkdir(temporary, { recursive: true });
  const root = await mkdtemp(join(temporary, 'agent-review-'));
  const dataDir = join(root, 'profile');
  const executable = join(root, 'vn.exe');
  const saveDirectory = join(root, 'saved');
  await mkdir(saveDirectory);
  await writeFile(join(saveDirectory, 'slot'), 'Private progress');
  await writeFile(executable, 'fixture');
  const puts: string[] = [];
  const libraryCalls: string[] = [];
  const subject = (id: string) => ({ id, type: 'schema:VideoGame', labels: { en: 'Public ' + id } });
  const fetcher = (async (input, options) => {
    const url = new URL(String(input));
    const headers = new Headers(options?.headers);
    if (url.pathname.startsWith('/v1/subjects')) {
      expect(headers.has('authorization')).toBe(false);
      return Response.json(
        options?.method === 'POST'
          ? { subjects: [subject(first), subject(second)], next: null }
          : { subject: subject(url.pathname.split('/').at(-1)!) },
      );
    }
    expect(url.pathname).toBe('/v1/libraryEntries/' + second);
    expect(headers.get('authorization')).toBe('DPoP ' + token);
    expect(options?.redirect).toBe('error');
    libraryCalls.push(options!.method!);
    if (options?.method === 'GET') return Response.json({ code: 'not_found' }, { status: 404 });
    expect(JSON.parse(String(options?.body))).toEqual({ state: 'planned' });
    puts.push(headers.get('idempotency-key')!);
    if (puts.length === 1) throw new Error(root + token);
    return Response.json({ libraryEntry: { subjectId: second, state: 'planned' } }, { status: 201 });
  }) as typeof fetch;
  const host = await createLibraryHost({
    dataDir,
    catalogUrl,
    webUrl: 'https://rezics.example.test',
    launcherVersion: '0.1.0',
    fetch: fetcher,
    automation: {},
    openExternal: async () => {},
  });
  const instance = await host.core.importInstance({ kind: 'visual-novel', executable, saveDirectory, name });
  const controller = new AbortController();
  const account = { accountId, signal: controller.signal };
  const panel = createCloud({
    core: host.core,
    tasks: host.tasks,
    catalogUrl,
    fetcher,
    currentAccount: () => (controller.signal.aborted ? undefined : account),
    authorize: async (scopes) => {
      expect(scopes).toEqual(['library_entry:read', 'library_entry:update']);
      return { ...account, ...fixtureAccess(catalogUrl, token) };
    },
    changed: () => {},
  });
  const privateValues = [name, root, token, accountId, instance.id, 'Private progress'];
  return {
    dataDir,
    controller,
    instance,
    host,
    api: panel.handlers,
    privateValues,
    puts,
    libraryCalls,
    cli: hostCli(dataDir, { privateValues }).cli,
    async close() {
      await panel.abandonRendererRequests();
      await host.close();
      await rm(root, { recursive: true, force: true });
    },
  };
}

test('a desktop offer binds a selected public match to a single approval and retries only unfinished actions', async () => {
  const f = await fixture();
  const { cli, api, host, instance } = f;
  try {
    expect((await cli('agent-discover')).state).toBe('offer-required');
    await api.offerAgentGame(instance.id, 'Public', true);
    const { offerId, subjectIds } = await cli('agent-discover');
    expect(subjectIds).toEqual([first, second]);
    const proposal = { offerId, subjectId: second, favorite: true, backup: true, library: true };
    const { planId } = await cli('agent-plan', proposal);
    expect(await cli('agent-plan', proposal)).toMatchObject({ planId, state: 'review' });
    await cli('agent-plan', { ...proposal, subjectId: first }, 2);
    expect(await cli('agent-apply', { planId })).toMatchObject({ state: 'review', completed: [] });
    expect((await host.core.readVisualNovelSettings(instance.id)).subjectId).toBeUndefined();
    expect(f.libraryCalls).toEqual([]);
    const original = (await api.readAgentReview()).offer!.plan!;
    expect(original.subjectId).toBe(second);
    await expect(api.approveAgentPlan(planId)).rejects.toThrow();
    await api.approveAgentPlan(original.reviewId);
    const blocked = await cli('agent-apply', { planId });
    expect(blocked).toMatchObject({
      state: 'blocked',
      stoppedAt: 'library',
      completed: ['link', 'favorite', 'backup'],
    });
    expect((await host.core.library.list()).favorites).toEqual([instance.id]);
    expect((await host.core.readVisualNovelSettings(instance.id)).subjectId).toBe(second);
    expect(await cli('agent-apply', { planId })).toEqual(blocked);
    await expect(api.approveAgentPlan(original.reviewId)).rejects.toThrow();
    await api.approveAgentPlan((await api.readAgentReview()).offer!.plan!.reviewId);
    const done = await cli('agent-apply', { planId });
    expect(done.state).toBe('done');
    expect(await cli('agent-apply', { planId })).toEqual(done);
    expect(f.puts).toHaveLength(2);
    expect(f.puts[0]).toBeTruthy();
    expect(f.puts[0]).toBe(f.puts[1]);
    expect(await host.core.listSnapshots(instance.id)).toHaveLength(1);
    await api.withdrawAgentGame(offerId);
    expect((await cli('agent-status', { planId })).state).toBe('done');
    const audit = JSON.stringify((await api.readAgentReview()).history);
    for (const value of [...f.privateValues, second, original.reviewId]) expect(audit).not.toContain(value);
  } finally {
    await f.close();
  }
});

test('a changed edition, withdrawn offer or disconnected account cannot spend approval', async () => {
  const f = await fixture();
  const { api, host, instance } = f;
  try {
    const propose = async () => {
      const { offer } = await api.offerAgentGame(instance.id, 'Public', false);
      const argument = { offerId: offer!.offerId, subjectId: first, favorite: false, backup: true, library: false };
      for (const changes of [{ library: true }, { token }, { subjectId: accountId }]) {
        expect((await host.automate({ command: 'agent-plan', argument: { ...argument, ...changes } })).partial).toBe(
          true,
        );
      }
      await host.automate({ command: 'agent-plan', argument });
      const plan = (await api.readAgentReview()).offer!.plan!;
      await api.approveAgentPlan(plan.reviewId);
      return {
        offerId: argument.offerId,
        apply: async () => (await host.automate({ command: 'agent-apply', argument: { planId: plan.planId } })).value,
      };
    };
    const changed = await propose();
    await host.core.setVisualNovelAssociation(instance.id, { expectedSubjectId: null, subjectId: second });
    expect(await changed.apply()).toMatchObject({ state: 'stale', completed: [] });
    await api.withdrawAgentGame(changed.offerId);
    const withdrawn = await propose();
    await api.withdrawAgentGame(withdrawn.offerId);
    expect(await withdrawn.apply()).toMatchObject({ state: 'withdrawn' });
    const expired = await propose();
    f.controller.abort();
    expect(await expired.apply()).toMatchObject({ state: 'desktop-required' });
    expect(await host.core.listSnapshots(instance.id)).toEqual([]);
    expect((await host.core.readVisualNovelSettings(instance.id)).subjectId).toBe(second);
  } finally {
    await f.close();
  }
});

test('agent MCP exposes only reviewed operations and cannot approve a plan or read installation details', async () => {
  const f = await fixture();
  try {
    const { offer } = await f.api.offerAgentGame(f.instance.id, 'Public', false);
    const proposal = { offerId: offer!.offerId, subjectId: first, library: false, favorite: false, backup: true };
    function frame(id: number | undefined, method: string, params?: object) {
      return JSON.stringify({ jsonrpc: '2.0', id, method, params });
    }
    const frames = [
      frame(1, 'initialize', {
        protocolVersion: '2025-11-25',
        clientInfo: { name: 'fixture', version: '1' },
        capabilities: {},
      }),
      frame(undefined, 'notifications/initialized'),
      frame(2, 'tools/list'),
      frame(3, 'tools/call', { name: 'agent_discover' }),
      frame(4, 'tools/call', { name: 'agent_plan', arguments: proposal }),
      frame(5, 'tools/call', { name: 'agent_approve', arguments: proposal }),
      frame(6, 'tools/call', { name: 'agent_plan', arguments: { ...proposal, token } }),
      frame(7, 'tools/call', { name: 'run', arguments: { file: f.dataDir } }),
    ];
    const { code, stdout, stderr } = await startCommand([...extensionHost, '--data-dir', f.dataDir, 'agent-mcp'], {
      stdin: Buffer.from(frames.join('\n') + '\n'),
    }).done;
    expect(code, stderr).toBe(0);
    for (const value of f.privateValues) expect(stdout + stderr).not.toContain(value);
    const replies = stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(replies[1].result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      'agent_apply',
      'agent_discover',
      'agent_overlay',
      'agent_plan',
      'agent_status',
      'library_apply',
      'library_bindings',
      'library_choices',
      'library_discover',
      'library_end',
      'library_find',
      'library_identify',
      'library_ids',
      'library_inspect',
      'library_list',
      'library_match',
      'library_offer',
      'library_open',
      'library_page',
      'library_pick',
      'library_plan',
      'library_read',
      'library_rebind',
      'library_resolve',
      'library_retry',
      'library_teams',
      'library_unlink',
      'library_write',
    ]);
    expect(JSON.parse(replies[3].result.content[0].text).state).toBe('review');
    expect(replies.slice(4).map((reply) => reply.error.code)).toEqual([-32602, -32602, -32602]);
    expect((await f.api.readAgentReview()).offer?.plan?.state).toBe('review');
    expect(await f.host.core.listSnapshots(f.instance.id)).toEqual([]);
  } finally {
    await f.close();
  }
});

test('collect keeps existing progress and never treats an authorization failure as a missing entry', async () => {
  const methods: string[] = [];
  const fetcher = (async (_request, options) => {
    methods.push(options!.method!);
    if (methods.length === 1) return Response.json({ libraryEntry: { subjectId: second, state: 'completed' } });
    return Response.json({ code: 'denied' }, { status: 403 });
  }) as typeof fetch;
  const collect = () =>
    collectSubject(catalogUrl, fixtureAccess(catalogUrl, token), new AbortController().signal, second, first, fetcher);
  await collect();
  await expect(collect()).rejects.toThrow();
  expect(methods).toEqual(['GET', 'GET']);
});

test('concurrent apply consumes approval once and older receipts leave the bounded session log', async () => {
  const f = await fixture();
  const { api, host, instance } = f;
  try {
    async function propose() {
      const { offer } = await api.offerAgentGame(instance.id, 'Public', false);
      const argument = { offerId: offer!.offerId, subjectId: first, favorite: false, backup: true, library: false };
      await host.automate({ command: 'agent-plan', argument });
      return (await api.readAgentReview()).offer!;
    }
    const offer = await propose();
    const planId = offer.plan!.planId;
    await api.approveAgentPlan(offer.plan!.reviewId);
    const execute = () => host.automate({ command: 'agent-apply', argument: { planId } });
    const [firstCall, duplicate] = await Promise.all([execute(), execute()]);
    expect(duplicate.value).toMatchObject({ state: 'running' });
    expect(firstCall.value).toMatchObject({ state: 'done' });
    expect(await host.core.listSnapshots(instance.id)).toHaveLength(1);
    await api.withdrawAgentGame(offer.offerId);
    for (let index = 0; index < 16; index++) await api.withdrawAgentGame((await propose()).offerId);
    expect((await api.readAgentReview()).history).toHaveLength(32);
    expect((await execute()).value).toEqual({ state: 'unknown' });
    expect(await host.core.listSnapshots(instance.id)).toHaveLength(1);
  } finally {
    await f.close();
  }
});
