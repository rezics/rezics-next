import {
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_SCOPES,
  personalAgentActions,
  personalAgentAllows,
  personalAgentLifetimeSeconds,
} from '@rezics/auth-contract';
import { proofClockSkewSeconds } from '@rezics/auth-contract/dpop';
import { expect, test } from 'bun:test';
import { calculateJwkThumbprint, decodeProtectedHeader } from 'jose';
import { randomUUID } from 'node:crypto';
import {
  connectPersonalAgent,
  disconnectPersonalAgent,
  observePersonalAgent,
  resumePersonalAgent,
  type PersonalSessionStore,
} from '../src/personal-agent.ts';

test('private Studio owner checks leave the exact draft commands behind write approval', () => {
  const read = ['agent_studio:read'];
  const write = ['agent_studio:write'];
  const owner = ['manuscript:read', 'manuscript:revise'];
  expect(personalAgentActions(read, 'manuscript.get_document')).toEqual(owner);
  expect(personalAgentActions(read, 'manuscript.get_title')).toEqual(['manuscript:edit_title']);
  for (const operation of ['manuscript.create_document', 'manuscript.revise_document']) {
    expect(personalAgentActions(read, operation)).toBeUndefined();
    expect(personalAgentActions(write, operation)).toEqual(owner);
  }
  const opening = [...owner, 'post:read', 'post:revise', 'realm:read', 'thread:read'];
  expect(personalAgentActions(read, 'own_hosted_catalogues.list')).toEqual(['account:read', ...opening]);
  expect(personalAgentActions(write, 'hosted_catalogue.insert_draft_point')).toEqual(opening);
  expect(personalAgentActions(read, 'hosted_catalogue.prepare_release_comparison')).toEqual(opening);
  for (const operation of ['hosted_catalogue.prepare_release_progress', 'hosted_catalogue.prepare_release_activate'])
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, operation)).toBeUndefined();
  const languages = 'hosted_catalogue.occurrence_languages';
  expect(personalAgentActions(['agent_progress:read'], languages)).toEqual(['post:read']);
  expect(personalAgentActions([...read, 'agent_progress:read'], languages)).toEqual(opening);
  // Reading a public release never adds author actions on the head or point-read routes.
  for (const id of ['hosted_catalogue.get', 'hosted_catalogue.resolve_metadata']) {
    expect(personalAgentActions(read, id)).toBeUndefined();
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, id)).toEqual(['post:read']);
  }
});

test('additional private reads and edit advice follow independent approvals on the selected operation', () => {
  const progress = ['agent_progress:read'];
  const subjects = ['agent_subjects:read'];
  const collections = ['agent_collections:read'];
  const library = ['agent_library:read'];
  const day = 'library_reading_day.list';
  expect(personalAgentActions(progress, day)).not.toContain('progress_session:update');
  expect(personalAgentActions([...progress, 'agent_progress:write'], day)).toContain('progress_session:update');
  for (const id of ['subject.get', 'subject.members', 'subject.suggest']) {
    expect(personalAgentActions(subjects, id)).toEqual(['subject:read']);
    expect(personalAgentActions([...subjects, ...collections], id)).toContain('collection:read');
  }
  for (const operation of ['subject.search', 'subject.suggest', 'subject.facets']) {
    expect(personalAgentActions(['agent_community:read'], operation)).toBeUndefined();
    expect(personalAgentActions(subjects, operation)).toEqual(['subject:read']);
    expect(personalAgentActions([...subjects, 'agent_community:read'], operation)).toEqual([
      'board:read',
      'post:read',
      'realm:read',
      'subject:read',
      'thread:read',
    ]);
  }
  const marker = 'collection_member.update';
  expect(personalAgentActions(['agent_collections:write'], marker)).toEqual(['collection:update']);
  expect(personalAgentActions([...collections, 'agent_collections:write'], marker)).toContain('collection:read');
  const members = 'collection_member.list';
  expect(personalAgentActions([...collections, ...progress], members)).toEqual([
    'collection:read',
    'progress_session:list',
    'progress_session:read',
  ]);
  expect(personalAgentActions([...collections, ...library], members)).toEqual([
    'collection:read',
    'copy:list',
    'copy:read',
    'library_entry:list',
    'library_entry:read',
  ]);
  const report = 'library_reading_insights.report';
  expect(personalAgentActions(progress, report)).not.toContain('copy:list');
  expect(personalAgentActions([...progress, ...library], report)).toContain('copy:list');
  expect(personalAgentActions([...progress, ...library], report)).not.toContain('rating:vote');
  expect(personalAgentActions([...progress, 'agent_ratings:read'], report)).toContain('rating:vote');
});

test('reading my answers or editing private criteria never grants a shared vote or a protected Realm', () => {
  const ratings = ['agent_ratings:read', 'agent_ratings:write'];
  expect(personalAgentActions([ratings[0]!], 'rating.personal_answer_set')).toBeUndefined();
  expect(personalAgentActions([ratings[1]!], 'rating.vote_get')).toBeUndefined();
  expect(personalAgentActions(ratings, 'rating.personal_question_lifecycle')).toContain('rating:vote');
  for (const id of ['rating.vote_put', 'rating.vote_delete'])
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, id)).toBeUndefined();
  const catalogue = [...ratings, 'agent_subjects:read'];
  for (const id of ['rating.question_get', 'rating.populations_get', 'rating.aggregate_get']) {
    expect(personalAgentActions(catalogue, id)).not.toContain('realm:read');
    expect(personalAgentActions([...catalogue, 'agent_community:read'], id)).toContain('realm:read');
  }
});

test('organizing labels does not allow removing the whole label or changing entry status', () => {
  const labels = ['agent_labels:write'];
  const library = ['agent_library:read', 'agent_library:write'];
  expect(personalAgentActions(labels, 'library_label.assign')).toContain('library_entry:update');
  expect(personalAgentActions(library, 'library_label.assign')).toBeUndefined();
  expect(personalAgentActions(labels, 'library_entry.put')).toBeUndefined();
  for (const id of ['library_label.delete', 'library_label.restore'])
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, id)).toBeUndefined();
  for (const suffix of ['review', 'confirm', 'apply', 'retry', 'cancel']) {
    const id = 'library_label.consolidation_' + suffix;
    expect(personalAgentActions(labels, id)).toBeUndefined();
    expect(personalAgentActions(library, id)).toBeUndefined();
    expect(personalAgentActions([...labels, 'agent_library:read'], id)).toEqual(['library_entry:read', 'library_entry:update']);
  }
});

test('saving and reviewing a rule can inspect only the approved private families', () => {
  const editor = ['agent_collections:read', 'agent_collections:write'];
  const library = [...editor, 'agent_library:read'];
  const progress = [...editor, 'agent_progress:read'];
  const rules = ['collection.create', 'collection_rule.get', 'collection_rule.update'];
  for (const operation of rules) {
    const base = operation === 'collection.create' ? 'collection:create' : 'collection:update';
    expect(personalAgentActions([...editor, 'agent_library:write', 'agent_progress:write'], operation)).toEqual([base]);
    expect(personalAgentActions(library, operation)).toEqual([base, 'copy:read', 'library_entry:read']);
    expect(personalAgentActions(progress, operation)).toEqual([base, 'progress_session:read']);
  }
  for (const operation of [...rules, 'collection_member.list'])
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, operation)).not.toContain('geo:read');
  expect(personalAgentActions(PERSONAL_AGENT_SCOPES, 'collection.update')).toEqual(['collection:update']);
});

test('private Collection populations require explicit family reads even for unfiltered discovery', () => {
  const library = ['agent_library:read', 'agent_collections:read'];
  const both = [...library, 'agent_progress:read'];
  expect(personalAgentActions(library, 'library_record.list')).not.toContain('progress_session:list');
  expect(personalAgentActions(both, 'library_record.list')).toContain('progress_session:list');
  const subjects = ['agent_subjects:read'];
  for (const operation of ['subject.facets', 'subject.suggest']) {
    expect(personalAgentActions([...subjects, ...library], operation)).not.toContain('progress_session:list');
    expect(personalAgentActions([...subjects, 'agent_library:read', 'agent_progress:read'], operation)).not.toContain(
      'copy:list',
    );
    expect(personalAgentActions([...subjects, 'agent_collections:read'], operation)).toEqual([
      'collection:read',
      'subject:read',
    ]);
    expect(personalAgentActions([...subjects, ...both], operation)).toEqual([
      'collection:read',
      'copy:list',
      'library_entry:list',
      'progress_session:list',
      'subject:read',
    ]);
  }
  expect(personalAgentActions(PERSONAL_AGENT_SCOPES, 'subject.search')).not.toContain('progress_session:list');
});

test('only a joint Library and progress grant can read ordered shelves and FULL assignments by label', () => {
  const library = ['agent_library:read'];
  const joint = [...library, 'agent_progress:read'];
  expect(personalAgentActions(library, 'library_completion.list')).toBeUndefined();
  expect(personalAgentActions(['agent_progress:read'], 'library_completion.list')).toBeUndefined();
  expect(personalAgentActions(joint, 'library_completion.list')).toEqual([
    'library_entry:list',
    'progress_session:list',
  ]);
  for (const id of ['library_entry.list', 'library_label.assignment_list']) {
    expect(personalAgentActions(library, id)).toContain('library_entry:list');
    expect(personalAgentActions(library, id)).not.toContain('progress_session:list');
    expect(personalAgentActions([...library, 'agent_feeds:read'], id)).not.toContain('progress_session:list');
    expect(personalAgentActions(['agent_progress:read'], id)).toBeUndefined();
    expect(personalAgentActions(joint, id)).toContain('progress_session:list');
  }
  for (const id of ['library_shelf.summary', 'library_shelf.types'])
    expect(personalAgentActions(joint, id)).not.toContain('progress_session:list');
  expect(personalAgentActions([...library, 'agent_ratings:read'], 'library_entry.list')).not.toContain('rating:vote');
  expect(personalAgentActions([...joint, 'agent_ratings:write'], 'library_entry.list')).not.toContain('rating:vote');
  expect(personalAgentActions([...joint, 'agent_ratings:read'], 'library_entry.list')).toContain('rating:vote');
});

test('a captured query keeps copy and progress disclosure separate on both operation reads', () => {
  const read = ['agent_library:read', 'agent_collections:read'];
  for (const operation of ['library_operation.get', 'library_operation.outcomes']) {
    expect(personalAgentActions(read, operation)).toContain('copy:list');
    expect(personalAgentActions([...read, 'agent_feeds:read'], operation)).not.toContain('progress_session:list');
    expect(personalAgentActions([...read, 'agent_progress:read'], operation)).toContain('progress_session:list');
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, operation)).not.toContain('rating:vote');
  }
});

test('first-reading history guards require a progress read on each authorized write, independent of feed access', () => {
  const write = ['agent_progress:write'];
  const read = ['agent_progress:read'];
  // A catalogue may list a native action for another operation. It cannot supply the missing approval.
  const feed = [...write, 'agent_feeds:read'];
  expect(personalAgentActions(feed, 'openapi.read')).toContain('progress_session:list');
  for (const id of ['progress_session.create', 'progress_session.complete', 'progress_session_journal.update']) {
    expect(personalAgentActions(write, id)).not.toContain('progress_session:list');
    expect(personalAgentActions(feed, id)).not.toContain('progress_session:list');
    expect(personalAgentActions(read, id)).toBeUndefined();
    expect(personalAgentActions([...read, ...write], id)).toContain('progress_session:list');
  }
  expect(personalAgentActions([...read, ...write], 'progress_session.record')).not.toContain('progress_session:list');
});

test('research tables require their own read, creation and revision decisions', () => {
  const notes = ['agent_notes:read', 'agent_notes:create', 'agent_notes:revise'];
  const read = ['agent_tables:read'];
  for (const id of ['knowledge_table.read', 'knowledge_table.list', 'knowledge_table.create', 'knowledge_table.revise'])
    expect(personalAgentAllows(notes, id)).toBe(false);
  expect(personalAgentActions([...read, 'agent_subjects:read'], 'knowledge_table.read')).toEqual(['account:read']);
  expect(personalAgentAllows(read, 'knowledge_document.private_read')).toBe(false);
  expect(personalAgentAllows(read, 'knowledge_table.revise')).toBe(false);
  expect(personalAgentAllows(['agent_tables:create'], 'knowledge_table.revise')).toBe(false);
  expect(personalAgentActions(['agent_tables:revise'], 'knowledge_table.revise')).toEqual(['account:update']);
  expect(personalAgentAllows(PERSONAL_AGENT_SCOPES, 'knowledge_table.delete')).toBe(false);
});

test('restoring a status can use a separate catalogue grant and never restores a removed entry', () => {
  const write = ['agent_library:write'];
  const restore = 'library_entry_state_history.restore';
  expect(personalAgentActions(['agent_library:read'], restore)).toBeUndefined();
  expect(personalAgentActions(write, restore)).toEqual(['library_entry:update']);
  expect(personalAgentActions([...write, 'agent_subjects:read'], restore)).toContain('subject:read');
  expect(personalAgentAllows(PERSONAL_AGENT_SCOPES, 'library_entry.restore')).toBe(false);
});

test('goal edit advice depends on write approval and bookmark reads stay separate from removal', () => {
  const read = ['agent_progress:read'];
  const edit = [...read, 'agent_progress:write'];
  expect(personalAgentActions(read, 'library_yearly_goal.read')).toEqual(['progress_session:list']);
  expect(personalAgentActions(edit, 'library_yearly_goal.read')).toContain('progress_session:update');
  expect(personalAgentActions(read, 'passage_bookmarks.save')).toBeUndefined();
  expect(personalAgentActions(edit, 'passage_bookmarks.list')).toEqual(['progress_session:list']);
  expect(personalAgentAllows(PERSONAL_AGENT_SCOPES, 'passage_bookmarks.remove')).toBe(false);
});

test('public identity and editorial discovery never inherit profile editing or Context restoration', () => {
  expect(personalAgentActions(PERSONAL_AGENT_SCOPES, 'account.read_public_identity')).toEqual([
    'account:read_public_identity',
  ]);
  expect(personalAgentActions(PERSONAL_AGENT_SCOPES, 'context.list')).toEqual(['context:read']);
  for (const operation of ['author_threads.list', 'author_posts.list'])
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, operation)).not.toContain('account:update');
});

test('even all personal scopes exclude public endorsements and inbox-wide acknowledgements', () => {
  expect(personalAgentAllows(['agent_community:write'], 'notifications.mark_one_seen')).toBe(true);
  for (const id of ['notifications.mark_seen', 'subject_designation.put', 'collection_designation.put']) {
    expect(personalAgentAllows(PERSONAL_AGENT_SCOPES, id)).toBe(false);
    expect(personalAgentActions(PERSONAL_AGENT_SCOPES, id)).toBeUndefined();
  }
});

// Local, synthetic issuer responses. Auth and Kernel cover actual token verification together.
function fixture(lifetime: 'once' | 'session' = 'session', issuerOffset = 0) {
  let version = 0;
  let value: unknown = null;
  const store: PersonalSessionStore = {
    load: () => ({ version, value: structuredClone(value) }),
    save(expected, next) {
      if (version !== expected) return false;
      version++;
      value = structuredClone(next);
      return true;
    },
  };
  const accountId = randomUUID();
  const issuer = 'https://auth.rezics.com';
  const origin = 'https://api.rezics.com';
  const permissions = ['agent_memos:create', 'agent_memos:read'];
  const grantId = 'g'.repeat(43);
  const now = () => Math.floor(Date.now() / 1000) + issuerOffset;
  const approvedUntil = now() + personalAgentLifetimeSeconds(lifetime);
  const controller = new AbortController();
  const host = { loseRotation: false, loseRevocation: false, cancelOnReply: false, scope: permissions.join(' ') };
  const requests: string[] = [];
  const calls: string[] = [];
  const secrets: string[] = [];
  let generation = 0;
  const fetcher = (async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const { jwk } = decodeProtectedHeader(headers.get('dpop')!);
    if (url.origin === origin) {
      expect(headers.get('authorization')).toBe('DPoP ' + secrets.at(-1));
      calls.push(url.pathname);
      return Response.json({ ok: true });
    }
    const fields = init?.body as URLSearchParams;
    expect(url.origin).toBe(issuer);
    expect(fields.get('client_id')).toBe(PERSONAL_AGENT_CLIENT_ID);
    requests.push(url.pathname);
    if (url.pathname === '/device_authorization')
      return Response.json({
        verification_uri: issuer + '/device',
        expires_in: 600,
        device_code: 'x'.repeat(43),
        user_code: 'ABCDE-FGHJK',
      });
    if (url.pathname === '/revoke') {
      if (host.loseRevocation) throw new Error('Lost response');
      return new Response(null, { status: 200 });
    }
    expect(url.pathname).toBe('/token');
    if (host.loseRotation) throw new Error('Lost response');
    const payload = {
      iat: now(),
      client_id: PERSONAL_AGENT_CLIENT_ID,
      iss: issuer,
      aud: origin,
      sub: accountId,
      sid: 'private-session',
      scope: host.scope,
      grant_id: grantId,
      cnf: { jkt: await calculateJwkThumbprint(jwk!) },
    };
    const access = 'e30.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.signature';
    const refresh = 'r'.repeat(43) + ++generation;
    secrets.push(refresh, access);
    if (host.cancelOnReply) controller.abort();
    return Response.json({
      token_type: 'DPoP',
      access_token: access,
      scope: host.scope,
      expires_in: 250,
      account_id: accountId,
      grant_id: grantId,
      refresh_token: refresh,
      refresh_expires_in: approvedUntil - now(),
      agent_lifetime: lifetime,
      approval_expires_at: approvedUntil,
    });
  }) as typeof fetch;
  return {
    accountId,
    approvedUntil,
    requests,
    calls,
    secrets,
    host,
    store,
    origin,
    connect: (expected = accountId) =>
      connectPersonalAgent(store, {
        accountId: expected,
        name: 'Desk',
        scopes: permissions,
        fetch: fetcher,
        signal: controller.signal,
        showCode() {},
        timing: { now: () => 0, wait: async () => {} },
      }),
    open: (expected = accountId) => resumePersonalAgent(store, expected, fetcher),
    disconnect: () => disconnectPersonalAgent(store, accountId, fetcher),
  };
}

test('a clock difference never adds time to the first approval or its rotation', async () => {
  for (const offset of [-proofClockSkewSeconds, proofClockSkewSeconds]) {
    const f = fixture('once', offset);
    const connected = await f.connect();
    expect(connected.approvedUntil).toBe(f.approvedUntil * 1000);
    expect(connected.expiresAt).toBeLessThanOrEqual(connected.approvedUntil);
    expect(connected.expiresAt).toBeLessThanOrEqual(Date.now() + 300_000);
    const session = await f.open();
    expect(session.approvedUntil).toBe(connected.approvedUntil);
    expect(session.expiresAt).toBeLessThanOrEqual(connected.expiresAt);
    expect(session.isActive()).toBe(true);
  }
});

test('an out-of-window issuer time or cancellation on redemption cleans up the new family', async () => {
  const stale = fixture('session', -proofClockSkewSeconds - 10);
  const cancelled = fixture();
  cancelled.host.cancelOnReply = true;
  for (const f of [stale, cancelled]) {
    await expect(f.connect()).rejects.toThrow('Account Security');
    expect(f.requests).toEqual(['/device_authorization', '/token', '/revoke']);
    expect(f.store.load().value).toBeNull();
  }
});

test('pin the selected account at exchange and renewal, and accept only the narrowed operation set', async () => {
  const f = fixture();
  await expect(f.connect(randomUUID())).rejects.toThrow('different account');
  expect(f.store.load().value).toBeNull();
  expect(f.requests.at(-1)).toBe('/revoke');
  const connected = await f.connect();
  for (const secret of f.secrets) expect(JSON.stringify(connected)).not.toContain(secret);
  expect(JSON.stringify(f.store.load())).not.toContain(f.secrets.at(-1)!);
  const count = f.requests.length;
  await expect(f.open(randomUUID())).rejects.toThrow('different account');
  expect(f.requests).toHaveLength(count);
  f.host.scope = 'agent_memos:read';
  const session = await f.open();
  expect(session.allows('knowledge_memo.search')).toBe(true);
  for (const op of ['account.read_preferences', 'knowledge_memo.create', 'knowledge_memo.trash', 'conversation.list'])
    expect(session.allows(op)).toBe(false);
  await f.disconnect();
  expect(session.isActive()).toBe(false);
  await expect(session.fetch(f.origin + '/v1/openapi.json')).rejects.toThrow();
  expect(f.calls).toEqual([]);
});

test('an owner can observe a pairing through renewal without rotating it or acquiring a signer', async () => {
  const f = fixture();
  const initial = await f.connect();
  const { version } = f.store.load();
  const requests = f.requests.length;
  const observed = observePersonalAgent({ load: f.store.load }, f.accountId);
  expect(observed.isActive()).toBe(true);
  expect(observed.sessionId).toBe(initial.sessionId);
  expect('fetch' in observed).toBe(false);
  for (const secret of f.secrets) expect(JSON.stringify(observed)).not.toContain(secret);
  expect(f.requests).toHaveLength(requests);
  expect(f.store.load().version).toBe(version);
  const renewed = await f.open();
  expect(observed.isActive()).toBe(true);
  expect(observed.expiresAt).toBe(renewed.expiresAt);
  f.host.scope = 'agent_memos:read';
  await f.open();
  expect(observed.isActive()).toBe(false);
  const narrow = observePersonalAgent(f.store);
  await f.disconnect();
  expect(narrow.isActive()).toBe(false);
});

test('never retry an ambiguous rotation, and retain the family for revocation until acknowledged', async () => {
  const f = fixture();
  await f.connect();
  f.host.loseRotation = true;
  await expect(f.open()).rejects.toThrow('renewal interrupted');
  f.host.loseRotation = false;
  await expect(f.open()).rejects.toThrow('renewal interrupted');
  expect(f.requests.filter((path) => path === '/token')).toHaveLength(2);
  f.host.loseRevocation = true;
  await expect(f.disconnect()).rejects.toThrow('unconfirmed');
  expect(f.store.load().value).not.toBeNull();
  f.host.loseRevocation = false;
  await f.disconnect();
  expect(f.store.load().value).toBeNull();
});

test('one request survives catalogue discovery and blocks a second host while the first reply is delivered', async () => {
  const f = fixture('once');
  await f.connect();
  const one = await f.open();
  const two = await f.open();
  await one.fetch(f.origin + '/v1/openapi.json');
  await expect(one.fetch('https://other.example/v1/openapi.json')).rejects.toThrow();
  const path = '/v1/accounts/' + f.accountId + '/knowledge/memos';
  const first = one.fetch(f.origin + path);
  await expect(two.fetch(f.origin + path)).rejects.toThrow();
  expect((await first).status).toBe(200);
  expect(one.isActive()).toBe(true);
  expect(one.allows('knowledge_memo.list')).toBe(false);
  expect(two.isActive()).toBe(false);
  expect(f.calls).toEqual(['/v1/openapi.json', path]);
  await expect(f.open()).rejects.toThrow('single request');
});
