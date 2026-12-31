import { expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { rezicsAgent, type CommunitySelection } from '@rezics/client/agent';
import { optionsFromEnvironment } from './environment.ts';
import { reviewCommunity } from './review-community.ts';

const origin = 'https://kernel.test';
const accountId = Bun.randomUUIDv7();
const token = 'fixture.' + Buffer.from(JSON.stringify({ sub: accountId })).toString('base64url') + '.fixture';
const env = {
  REZICS_ORIGIN: origin,
  REZICS_ACCOUNT_ID: accountId,
  REZICS_ACCESS_TOKEN: token,
  REZICS_AGENT_TOPICS: 'community',
};

function files(kind: string, proposal: object) {
  const scratch = join(import.meta.dir, '../../.temp');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'community-review-'));
  const source = join(dir, 'proposal.json');
  const destination = join(dir, 'approval.json');
  writeFileSync(source, JSON.stringify(proposal), { mode: 0o600 });
  const output: string[] = [];
  return {
    args: [kind, source, destination],
    source,
    destination,
    output,
    terminal: { show: (value: string) => output.push(value), ask: () => 'approve' },
    saved: () => JSON.parse(readFileSync(destination, 'utf8')) as CommunitySelection,
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('only an owner decision creates a private exact publication and replacement ends the active grant', async () => {
  const draft = {
    placeId: '00000000-0000-8000-8000-000000000000',
    destination: { kind: 'thread', title: 'A reading group' },
    text: 'Hello\n\u001b[2J\u202eReview the last line.',
  };
  const f = files('discussion', { draft });
  const requests: Request[] = [];
  const transport = (async (input, init) => {
    requests.push(new Request(input, init));
    throw Error();
  }) as typeof fetch;
  try {
    const cancel = { ...f.terminal, ask: () => '' };
    expect(await reviewCommunity(f.args, cancel, env, transport)).toBe(false);
    expect(existsSync(f.destination)).toBe(false);
    expect(await reviewCommunity(f.args, f.terminal, env, transport)).toBe(true);
    expect(statSync(f.destination).mode & 0o777).toBe(0o600);
    const selection = f.saved();
    expect(selection).toMatchObject({
      version: 1,
      origin,
      accountId,
      change: { authorId: accountId, draft, licence: 'LicenseRef-rezics-terms', audience: { visibility: 'public' } },
    });
    const shown = f.output.join('\n');
    expect(shown).toContain('\\u001b[2J\\u202eReview the last line.');
    expect(shown).not.toContain(token);
    expect(shown).not.toContain(selection.key);
    await expect(reviewCommunity(f.args, f.terminal, env, transport)).rejects.toThrow('new approval');
    const options = await optionsFromEnvironment({
      ...env,
      REZICS_AGENT_ACCESS: 'publish',
      REZICS_AGENT_COMMUNITY_SELECTION_FILE: f.destination,
    });
    const host = rezicsAgent({ ...options, fetch: transport });
    expect(host.tools.filter((tool) => !tool.annotations.readOnlyHint).map((tool) => tool.name)).toEqual([
      'discussion_publish_own',
    ]);
    await expect(host.call('discussion_publish_own', { change: { ...selection.change, draft: {} } })).rejects.toThrow();
    renameSync(f.destination, f.destination + '.old');
    writeFileSync(f.destination, JSON.stringify(selection), { mode: 0o600 });
    await expect(host.call('discussion_publish_own', { change: selection.change })).rejects.toThrow();
    expect(requests).toHaveLength(0);
  } finally {
    f.close();
  }
});

test('a model cannot provide the grant, replace the reviewed input or mix in a different connection', async () => {
  const draft = {
    placeId: '00000000-0000-8000-8000-000000000000',
    destination: { kind: 'thread', title: 'Question' },
    text: 'Where should we meet?',
  };
  const f = files('discussion', { draft, key: crypto.randomUUID(), approve: true });
  const transport = (async () => {
    throw Error();
  }) as typeof fetch;
  try {
    await expect(reviewCommunity(f.args, f.terminal, env, transport)).rejects.toThrow('Invalid arguments');
    writeFileSync(f.source, JSON.stringify({ draft }));
    const mixed = { ...env, REZICS_AGENT_SESSION: 'another' };
    await expect(reviewCommunity(f.args, f.terminal, mixed, transport)).rejects.toThrow('read-only');
    const ask = () => {
      renameSync(f.source, f.source + '.old');
      writeFileSync(f.source, JSON.stringify({ draft }), { mode: 0o600 });
      return 'approve';
    };
    await expect(reviewCommunity(f.args, { ...f.terminal, ask }, env, transport)).rejects.toThrow('changed');
    expect(existsSync(f.destination)).toBe(false);
  } finally {
    f.close();
  }
});

test('a club review shows removals, checks Editions anonymously and refuses a changed Realm before saving', async () => {
  const realmId = Bun.randomUUIDv7();
  const headRevisionId = Bun.randomUUIDv7();
  const editionId = Bun.randomUUIDv7();
  const old = crypto.randomUUID();
  const entry = { date: '2027-10-01', editionId, reading: '  Chapter 4  ' };
  const f = files('club', { realmId, headRevisionId, readingSchedule: [entry] });
  let head = headRevisionId;
  const reads: Request[] = [];
  const transport = (async (input, init) => {
    const request = new Request(input, init);
    reads.push(request);
    if (new URL(request.url).pathname.endsWith('/subjects/' + editionId))
      return Response.json({
        subject: {
          id: editionId,
          type: 'bf:Instance',
          labels: { en: 'Morning Edition' },
          statements: {},
          release: 'catalogue',
          revision: 8,
        },
      });
    return Response.json({
      realm: {
        realmId,
        headRevisionId: head,
        title: 'Morning club',
        visibility: 'protected',
        state: 'active',
        ownershipState: 'owned',
        governanceReadOnly: false,
      },
      actions: { state: 'current', manage: { state: 'available' } },
      viewer: { readability: 'allowed' },
      presentation: {
        realmId,
        readingSchedule: [{ id: old, date: '2027-08-01', reading: 'Old meeting', edition: null }],
      },
    });
  }) as typeof fetch;
  try {
    const ask = () => {
      head = Bun.randomUUIDv7();
      return 'approve';
    };
    await expect(reviewCommunity(f.args, { ...f.terminal, ask }, env, transport)).rejects.toThrow('changed');
    expect(existsSync(f.destination)).toBe(false);
    head = headRevisionId;
    expect(await reviewCommunity(f.args, f.terminal, env, transport)).toBe(true);
    const { change } = f.saved();
    expect(change).toMatchObject({ kind: 'schedule', headRevisionId, readingSchedule: [{ reading: 'Chapter 4' }] });
    const overview = JSON.parse(f.output.at(-2)!);
    expect(overview).toMatchObject({ removed: [old], editions: [{ id: editionId, revision: 8 }] });
    if (change.kind !== 'schedule') throw Error();
    expect(overview.added).toEqual([change.readingSchedule[0]!.id]);
    for (const request of reads) {
      expect(request.method).toBe('GET');
      const authenticated = request.headers.has('authorization');
      expect(authenticated).toBe(new URL(request.url).pathname.endsWith('/home'));
    }
  } finally {
    f.close();
  }
});
