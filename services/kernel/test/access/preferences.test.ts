import { afterAll, beforeAll, expect, test } from 'bun:test';
import { editorCommandIds } from '@rezics/editor/preferences';
import { DEFAULT_NOTIFICATIONS } from '../../src/access/notification-kinds.ts';
import { withReadingPreferencePage, type AccountPreferences } from '../../src/access/preferences.ts';
import type { SidebarSettings } from '../../src/access/sidebar-settings.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { receiptKeyCandidates } from '../../src/command/receipt-key.ts';
import { routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { cookies, nativeFixture, scopes } from './native-account-bindings-fixture.ts';

function shown(
  value: {
    spoilerLevel?: 0 | 1 | 2;
    suitability?: 'blur' | 'show';
    shelf?: AccountPreferences['shelf'];
    editor?: AccountPreferences['editor'];
    sidebar?: AccountPreferences['sidebar'];
    notifications?: AccountPreferences['notifications'];
    version: number;
  },
  writable = true,
) {
  return withReadingPreferencePage(
    {
      spoilerLevel: value.spoilerLevel ?? 0,
      suitability: value.suitability ?? 'blur',
      shelf: value.shelf ?? {},
      editor: value.editor ?? {},
      sidebar: value.sidebar ?? null,
      notifications: { ...DEFAULT_NOTIFICATIONS, ...value.notifications },
      version: value.version,
    },
    { writable },
  );
}

let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let fixture: Awaited<ReturnType<typeof nativeFixture>>;
let kernel: ReturnType<typeof createKernel>;
let owner: Awaited<ReturnType<Awaited<ReturnType<typeof nativeFixture>>['person']>>;
let other: typeof owner;
const routeKey = new Uint8Array(32).fill(29);
const limiter = (maximum = 10000) =>
  createWriteRateLimiter({
    secret: 'preferences-write-rate-secret-32bytes',
    overrides: JSON.stringify({ 'new-account': { write: { maximum, seconds: 86400 } } }),
  });

async function call(accountId: string, bearer?: string, body?: unknown, key = Bun.randomUUIDv7(), app = kernel) {
  const response = await app.handle(
    new Request(`http://kernel.test/v1/accounts/${accountId}/preferences`, {
      method: body === undefined ? 'GET' : 'PATCH',
      headers: {
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(key),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return { response, value: await response.json() };
}
const accountUpdated = 'com.rezics.access.account-updated.v1';
const preferenceEventCount = async (accountId: string) =>
  (
    await db.admin.query('SELECT count(*)::int AS count FROM core.outbox WHERE subject=$1 AND type=$2', [
      accountId,
      accountUpdated,
    ])
  ).rows[0].count;
const preferenceReceipt = (accountId: string, key: string) =>
  db.admin.query(
    'SELECT 1 FROM core.receipt WHERE principal_id=$1 AND command_kind=$2 AND idempotency_key=ANY($3::text[])',
    [
      accountId,
      'access.account.preferences',
      receiptKeyCandidates(testReceiptKeys(), 'access.account.preferences', { kind: 'account', id: accountId }, key),
    ],
  );

const preferenceHistoryCounts = async (accountId: string) =>
  (
    await db.admin.query<{ receipts: number; events: number }>(
      `SELECT count(*) FILTER (WHERE artifact_type='command-receipt/v1')::int AS receipts,
              count(*) FILTER (WHERE artifact_type='outbox-event/v1')::int AS events
       FROM core.history_locator WHERE account_route=$1 AND account_id=$2`,
      [routeOf(accountId), accountId],
    )
  ).rows[0]!;

beforeAll(async () => {
  scopes.push('account:read', 'account:update');
  db = await openGrowthDatabase();
  fixture = await nativeFixture(db.pool);
  kernel = createKernel({
    pool: db.pool,
    routeKey,
    tokens: fixture.referenceKeys,
    receiptKeys: testReceiptKeys(),
    access: () => fixture.access,
    writeRate: limiter(),
  });
  owner = await fixture.person('preferences-owner');
  other = await fixture.person('preferences-other');
}, 120000);

afterAll(async () => {
  try {
    await fixture?.close();
  } finally {
    await db?.close();
  }
});

test('the account preferences API refuses application settings without changing the reading version', async () => {
  const { accountId, bearer } = await fixture.person('preferences-separation');
  const attempted = await call(accountId, bearer, {
    expectedVersion: 0,
    spoilerLevel: 2,
    launcher: { favoriteExtensions: ['test.tool'] },
  });
  expect(attempted.response.status).toBe(400);
  expect((await call(accountId, bearer)).value).toEqual(shown({ version: 0 }));
});

test('sidebar replacement preserves saved feeds and rejects ambiguous or incompatible selections atomically', async () => {
  const { accountId, bearer } = await fixture.person('sidebar-preferences-owner');
  const section = { id: 'mine', title: 'Quick links', visible: true, collapsed: false, limit: 5, items: ['home'] };
  const feed: NonNullable<SidebarSettings['feeds']>[number] = {
    id: Bun.randomUUIDv7(),
    title: 'New books by favorite authors',
    sources: ['books', 'authors'],
    events: ['releases'],
    collectionId: Bun.randomUUIDv7(),
    collectionSources: ['authors'],
    pinned: true,
  };
  const mix = { id: Bun.randomUUIDv7(), title: 'Long reads', pinned: true, stream: 'home' as const };
  const rule = {
    id: mix.id,
    more: ['history'],
    homeOnly: ['architecture'],
    less: ['anime'],
    keep: ['production'],
    allOf: ['interview'],
    anyOf: ['director', 'animator'],
    exclude: ['spoiler'],
    caps: [{ phrase: 'anime', percent: 20 }],
    weights: { position: 1, more: 90, less: 60, affinity: 10, variety: 20 },
    pause: { phrases: ['news'], until: 1_800_000_000_000 },
    variety: true,
    learning: 'private' as const,
  };
  const keyword = {
    property: 'schema:keywords' as const,
    scheme: Bun.randomUUIDv7(),
    concept: Bun.randomUUIDv7(),
    label: 'History',
  };
  const genre = { ...keyword, property: 'schema:genre' as const };
  const renamed = { ...keyword, label: 'Histoire' };
  const topic = { id: Bun.randomUUIDv7(), title: 'History books', terms: [keyword, genre], pinned: false };
  const zone = { id: Bun.randomUUIDv7(), route: '', node: 'recent', group: 'books' };
  const local = { ...topic, id: Bun.randomUUIDv7(), zone };
  const lengths = {
    ...local,
    id: Bun.randomUUIDv7(),
    terms: [],
    characterBands: ['100k-200k', '500k-1m'],
  } satisfies NonNullable<SidebarSettings['topicFeeds']>[number];
  const list = { id: Bun.randomUUIDv7(), title: 'Latest in this Zone', zone, pinned: true };
  const catalogue = {
    id: Bun.randomUUIDv7(),
    title: 'History shelf',
    pinned: false,
    query: `f.schema%3Akeywords=${keyword.concept}&language=en&type=schema%3ABook`,
  };
  const text = { ...catalogue, id: Bun.randomUUIDv7(), query: 'language=en&q=history&type=schema%3ABook' };
  const sidebar: SidebarSettings = {
    interests: [keyword, genre],
    topicFeeds: [topic, local, lengths],
    zoneFeeds: [list],
    searchFeeds: [catalogue, text],
    bookShelfPins: [topic.id, catalogue.id],
    feedTabs: [mix.id, 'home', 'following', feed.id, 'books', topic.id, list.id],
    feedMixes: [mix],
    feedTuning: [rule],
    sections: [section],
    favorites: ['home'],
    hidden: [],
    directories: { zone: Bun.randomUUIDv7() },
    feeds: [feed, { id: 'channels', title: 'Channels', sources: ['channels'], events: ['posts'], pinned: false }],
  };
  const saved = await call(accountId, bearer, { expectedVersion: 0, sidebar });
  expect(saved.value).toEqual(shown({ version: 1, sidebar }));
  for (const change of [
    { sections: [section, { ...section, visible: false }] },
    { feedTuning: [{ ...rule, caps: [{ phrase: 'anime', percent: 17 }] }] },
    { feedTuning: [rule, { ...rule, id: 'home', homeOnly: ['ARCHITECTURE'] }] },
    { feedTuning: [{ ...rule, id: 'following' }] },
    { feedTuning: [{ ...rule, id: feed.id }] },
    { feedTuning: [{ ...rule, homeOnly: ['SPOILER'] }] },
    { feedTuning: [{ ...rule, caps: [...rule.caps, { phrase: 'ＡＮＩＭＥ', percent: 15 }] }] },
    { feedTuning: [{ ...rule, weights: { ...rule.weights, more: 101 } }] },
    { feedTuning: [{ ...rule, exclude: ['word,word'] }] },
    { feedTuning: [{ ...rule, allOf: ['  word'] }] },
    { feedTuning: [{ ...rule, id: catalogue.id }] },
    { searchFeeds: [{ ...catalogue, query: 'cursor=secret&q=architecture' }], bookShelfPins: [] },
    { zoneFeeds: [list, { ...list, id: Bun.randomUUIDv7(), title: 'Duplicate' }] },
    { zoneFeeds: [list, { ...list, id: topic.id, zone: { ...zone, node: 'other' } }] },
    { zoneFeeds: [{ ...list, zone: undefined }] },
    { zoneFeeds: [{ ...list, zone: { ...zone, route: 'subjects/invalid' } }] },
    { zoneFeeds: [{ ...list, terms: [] }] },
    { feedTuning: [{ ...rule, id: list.id }] },
    { bookShelfPins: [list.id] },
    { bookShelfPins: [feed.id] },
    { bookShelfPins: [mix.id] },
    { bookShelfPins: [topic.id, topic.id] },
    { bookShelfPins: [topic.id, local.id, catalogue.id] },
    { bookShelfPins: [Bun.randomUUIDv7()] },
    { searchFeeds: [] },
    { searchFeeds: [{ ...catalogue, query: 'language=en&q=+history&type=schema%3ABook' }] },
    { searchFeeds: [{ ...catalogue, query: 'language=en&q=' + 'a'.repeat(49) + '&type=schema%3ABook' }] },
    { searchFeeds: [{ ...catalogue, query: 'language=en&q=history&syntax=advanced&type=schema%3ABook' }] },
    { searchFeeds: [{ ...catalogue, query: 'language=en&q=history&sort=rating&type=schema%3ABook' }] },
    { searchFeeds: [{ ...catalogue, query: 'language=en&type=schema%3AMovie' }] },
    { feedTabs: [mix.id, mix.id] },
    { feedTabs: [Bun.randomUUIDv7()] },
    { feedMixes: [{ ...mix, id: feed.id }], feedTuning: [], feedTabs: [feed.id] },
    { interests: [keyword, renamed] },
    { interests: [{ ...keyword, label: ' History' }] },
    { interests: [{ ...keyword, label: '<b>History</b>' }] },
    { interests: Array.from({ length: 17 }, () => ({ ...keyword, concept: Bun.randomUUIDv7() })) },
    { topicFeeds: [topic, { ...local, id: mix.id }] },
    { topicFeeds: [{ ...local, terms: [] }] },
    { topicFeeds: [{ ...topic, characterBands: lengths.characterBands }] },
    { topicFeeds: [{ ...lengths, characterBands: ['1m-plus', '1m-plus'] }] },
    { topicFeeds: [lengths, { ...lengths, id: topic.id, characterBands: lengths.characterBands.toReversed() }] },
    { topicFeeds: [topic, { ...topic, id: local.id, terms: [genre, renamed] }] },
    { topicFeeds: [{ ...topic, terms: [keyword, renamed] }] },
    { topicFeeds: [{ ...topic, terms: [keyword, genre, { ...keyword, concept: Bun.randomUUIDv7() }] }] },
    { topicFeeds: [topic, { ...local, zone: { ...zone, route: 'subjects/history' } }] },
    { topicFeeds: [topic, { ...local, zone: { ...zone, group: 'books/top' } }] },
    { feeds: [feed, ...Array.from({ length: 27 }, () => ({ ...feed, id: Bun.randomUUIDv7() }))] },
    { feedTuning: [{ ...rule, id: topic.id }] },
    { feedTuning: [{ ...rule, id: Bun.randomUUIDv7() }] },
    { feedTuning: [rule, rule] },
    { feedTuning: [{ ...rule, pause: { phrases: ['news'], until: -1 } }] },
    { feedTuning: [{ ...rule, more: [' '] }] },
    { feedTuning: [{ ...rule, more: ['x'.repeat(49)] }] },
    { feeds: [feed, { ...feed, pinned: false }] },
    { feeds: [{ ...feed, events: ['updates'] }] },
    { feeds: [{ ...feed, events: ['releases', 'posts'] }] },
    { feeds: [{ ...feed, collectionSources: ['games'] }] },
    { feeds: [{ ...feed, collectionSources: undefined }] },
    { feeds: [{ ...feed, collectionId: undefined }] },
  ]) {
    const invalid = await call(accountId, bearer, {
      expectedVersion: 1,
      spoilerLevel: 2,
      sidebar: { ...sidebar, ...change },
    });
    expect(invalid.response.status).toBe(400);
  }
  expect((await call(accountId, bearer)).value).toEqual(saved.value);
  const cleared = { ...sidebar, directories: {}, bookShelfPins: [topic.id, text.id] };
  await call(accountId, bearer, { expectedVersion: 1, sidebar: cleared });
  expect((await call(accountId, bearer)).value).toEqual(shown({ version: 2, sidebar: cleared }));
  const reset = await call(accountId, bearer, { expectedVersion: 2, sidebar: null });
  expect(reset.value).toEqual(shown({ version: 3 }));
});

test('editor preferences share native version, no-op, receipt and reset semantics with the other domains', async () => {
  const person = await fixture.person('editor-preferences-owner');
  const initial = await call(person.accountId, person.bearer);
  expect(initial.value.editor).toEqual({});
  const editor = {
    typeface: 'serif',
    customFont: 'Writer 😀',
    textSize: 20,
    lineSpacing: 1.8,
    writingWidth: 80,
    toolbar: 'fixed',
    outline: true,
    markdownShortcuts: false,
    spellcheck: false,
    pasteMode: 'plain',
    pinnedCommands: ['bold', 'table'],
    hiddenCommands: ['image'],
    commandOrder: [...editorCommandIds],
    keyboardBindings: { bold: 'Mod-Shift-j' },
  };
  const key = Bun.randomUUIDv7();
  const body = { expectedVersion: 0, editor, shelf: { gridSize: 'large' }, notifications: { reply: false } };
  const saved = await call(person.accountId, person.bearer, body, key);
  expect(saved.response.status).toBe(200);
  expect(saved.value.editor).toEqual(editor);
  expect(saved.value.version).toBe(1);
  expect((await call(person.accountId, person.bearer)).value).toEqual(saved.value);
  expect((await call(person.accountId, person.bearer, body, key)).value).toEqual(saved.value);
  const events = await preferenceEventCount(person.accountId);
  const history = await preferenceHistoryCounts(person.accountId);
  const equalKey = Bun.randomUUIDv7();
  const equalBody = { expectedVersion: 1, editor };
  const equal = await call(person.accountId, person.bearer, equalBody, equalKey);
  expect(equal.response.status).toBe(200);
  expect(equal.value).toEqual(saved.value);
  expect(equal.value.version).toBe(1);
  const equalHistory = await preferenceHistoryCounts(person.accountId);
  expect(equalHistory).toEqual({ receipts: history.receipts + 1, events: history.events });
  const equalReplay = await call(person.accountId, person.bearer, equalBody, equalKey);
  expect(equalReplay.response.status).toBe(200);
  expect(equalReplay.value).toEqual(equal.value);
  expect(equalReplay.response.headers.get('rezics-session-token')).toBe(
    equal.response.headers.get('rezics-session-token'),
  );
  expect((await preferenceReceipt(person.accountId, equalKey)).rows).toHaveLength(1);
  expect(await preferenceHistoryCounts(person.accountId)).toEqual(equalHistory);
  expect(await preferenceEventCount(person.accountId)).toBe(events);
  expect((await call(person.accountId, person.bearer, { expectedVersion: 0, editor: null })).response.status).toBe(409);
  const memberReset = await call(person.accountId, person.bearer, {
    expectedVersion: 1,
    editor: { textSize: null, keyboardBindings: { bold: null } },
  });
  expect(memberReset.value.editor.textSize).toBeUndefined();
  expect(memberReset.value.editor.keyboardBindings).toEqual({});
  const reset = await call(person.accountId, person.bearer, { expectedVersion: 2, editor: null });
  expect(reset.value.editor).toEqual({});
  expect(reset.value.shelf).toEqual(saved.value.shelf);
  expect(reset.value.notifications).toEqual(saved.value.notifications);
  expect(reset.value.spoilerLevel).toBe(saved.value.spoilerLevel);
  expect((await call(person.accountId, undefined, { expectedVersion: 3, editor })).response.status).toBe(401);
  expect((await call(person.accountId, other.bearer, { expectedVersion: 3, editor })).response.status).toBe(403);
  for (const invalid of [
    { customFont: '\ud800' },
    { customFont: '\udc00' },
    { textSize: 99 },
    { unknown: true },
    { pinnedCommands: ['bold', 'bold'] },
    { keyboardBindings: { bold: 'Mod-v' } },
    { keyboardBindings: { italic: 'Mod-b' } },
  ]) {
    expect((await call(person.accountId, person.bearer, { expectedVersion: 3, editor: invalid })).response.status).toBe(
      400,
    );
  }
  expect((await call(person.accountId, person.bearer)).value).toEqual(reset.value);
});

test('default and equal settings return durable eventless exact retries', async () => {
  const read = await call(owner.accountId, owner.bearer);
  expect(read.response.status).toBe(200);
  expect(read.value).toEqual(shown({ version: 0 }));
  expect(read.value.shelfAdvice.defaults).toEqual({});
  expect(read.value.shelfAdvice.effective).toEqual({});
  expect(read.value.shelfAdvice.limits.maxLayouts).toBe(32);
  expect(read.value.shelfAdvice.supported.layouts).toEqual(['grid', 'list', 'table']);
  const events = await preferenceEventCount(owner.accountId);
  for (const patch of [
    { expectedVersion: 0, spoilerLevel: 0, suitability: 'blur' },
    { expectedVersion: 0, shelf: {} },
    { expectedVersion: 0, notifications: DEFAULT_NOTIFICATIONS },
  ]) {
    const key = Bun.randomUUIDv7();
    const beforeHistory = await preferenceHistoryCounts(owner.accountId);
    const same = await call(owner.accountId, owner.bearer, patch, key);
    expect(await preferenceHistoryCounts(owner.accountId)).toEqual({
      receipts: beforeHistory.receipts + 1,
      events: beforeHistory.events,
    });
    const replay = await call(owner.accountId, owner.bearer, patch, key);
    expect(await preferenceHistoryCounts(owner.accountId)).toEqual({
      receipts: beforeHistory.receipts + 1,
      events: beforeHistory.events,
    });
    expect(same.response.status).toBe(200);
    expect(same.value).toEqual(read.value);
    expect(same.response.headers.get('rezics-session-token')).toBeTruthy();
    expect(replay.value).toEqual(same.value);
    expect(replay.response.headers.get('rezics-session-token')).toBe(same.response.headers.get('rezics-session-token'));
    expect((await preferenceReceipt(owner.accountId, key)).rows).toHaveLength(1);
  }
  expect(await preferenceEventCount(owner.accountId)).toBe(events);
  expect(
    (
      await db.admin.query('SELECT * FROM access.account_preferences WHERE route=$1 AND account_id=$2', [
        routeOf(owner.accountId),
        owner.accountId,
      ])
    ).rows,
  ).toHaveLength(0);
});

test('versioned partial writes replay once, reject stale versions and bind the idempotency key', async () => {
  const events = await preferenceEventCount(owner.accountId);
  const key = Bun.randomUUIDv7();
  const body = { expectedVersion: 0, spoilerLevel: 2 };
  const first = await call(owner.accountId, owner.bearer, body, key);
  expect(first.response.status).toBe(200);
  expect(first.value).toEqual(shown({ spoilerLevel: 2, version: 1 }));
  expect(first.response.headers.has('rezics-session-token')).toBe(true);
  expect((await call(owner.accountId, owner.bearer, body, key)).value).toEqual(first.value);
  // The receipt stores the derived command-key token for the account principal, not the raw header value.
  const storedKeys = receiptKeyCandidates(
    testReceiptKeys(),
    'access.account.preferences',
    { kind: 'account', id: owner.accountId },
    key,
  );
  expect(
    (
      await db.admin.query(
        "SELECT 1 FROM core.receipt WHERE command_kind='access.account.preferences' AND idempotency_key = ANY($1)",
        [storedKeys],
      )
    ).rows,
  ).toHaveLength(1);
  expect((await call(owner.accountId, owner.bearer, { ...body, spoilerLevel: 1 }, key)).response.status).toBe(422);
  const conflict = await call(owner.accountId, owner.bearer, { expectedVersion: 0, suitability: 'show' });
  expect(conflict.response.status).toBe(409);
  expect(conflict.value.page).toEqual(shown({ spoilerLevel: 2, version: 1 }).page);
  expect((await call(owner.accountId, owner.bearer, { expectedVersion: 1, suitability: 'show' })).value).toEqual(
    shown({ spoilerLevel: 2, suitability: 'show', version: 2 }),
  );
  const unchanged = await call(owner.accountId, owner.bearer, { expectedVersion: 2, suitability: 'show' });
  expect(unchanged.value).toEqual(shown({ spoilerLevel: 2, suitability: 'show', version: 2 }));
  const stored = await db.admin.query(
    'SELECT count(*)::int AS count FROM access.account_preferences WHERE account_id=$1',
    [owner.accountId],
  );
  expect(stored.rows[0].count).toBe(1);
  expect((await call(owner.accountId, owner.bearer)).value).toEqual(unchanged.value);
  const resetBody = { expectedVersion: 2, spoilerLevel: 0, suitability: 'blur' };
  const reset = await call(owner.accountId, owner.bearer, resetBody);
  expect(reset.value).toEqual(shown({ version: 3 }));
  const storedAfterReset = await db.admin.query(
    'SELECT version,xmin::text FROM access.account_preferences WHERE account_id=$1',
    [owner.accountId],
  );
  const resetKey = Bun.randomUUIDv7();
  const resetAgainBody = { ...resetBody, expectedVersion: 3 };
  const resetAgain = await call(owner.accountId, owner.bearer, resetAgainBody, resetKey);
  const replay = await call(owner.accountId, owner.bearer, resetAgainBody, resetKey);
  expect(resetAgain.value).toEqual(reset.value);
  expect(replay.value).toEqual(resetAgain.value);
  expect(replay.response.headers.get('rezics-session-token')).toBe(
    resetAgain.response.headers.get('rezics-session-token'),
  );
  expect((await preferenceReceipt(owner.accountId, resetKey)).rows).toHaveLength(1);
  expect(await preferenceEventCount(owner.accountId)).toBe(events + 3);
  expect(
    (
      await db.admin.query('SELECT version,xmin::text FROM access.account_preferences WHERE account_id=$1', [
        owner.accountId,
      ])
    ).rows,
  ).toEqual(storedAfterReset.rows);
});

test('another account and anonymous callers cannot read or set preferences', async () => {
  for (const body of [undefined, { expectedVersion: 0, spoilerLevel: 1 }]) {
    expect((await call(owner.accountId, other.bearer, body)).response.status).toBe(403);
    expect((await call(owner.accountId, undefined, body)).response.status).toBe(401);
  }
});

test('invalid values and unknown properties are refused', async () => {
  for (const body of [
    { expectedVersion: 0, spoilerLevel: -1 },
    { expectedVersion: 0, spoilerLevel: 3 },
    { expectedVersion: 0, spoilerLevel: 1.5 },
    { expectedVersion: 0, spoilerLevel: '1' },
    { expectedVersion: 0, suitability: 'hide' },
    { expectedVersion: 0, suitability: null },
    { expectedVersion: -1 },
    { expectedVersion: 0.5 },
    { spoilerLevel: 1 },
    { expectedVersion: 0, accountId: owner.accountId },
  ])
    expect((await call(other.accountId, other.bearer, body)).response.status).toBe(400);
});

test('an operator-opened session reads and sets its automated account only', async () => {
  const bot = await fixture.automated('preferences-bot', owner);
  const operationKey = 'preferences-opening';
  const operation = {
    kind: 'opening' as const,
    operatorAccountId: owner.accountId,
    subjectAccountId: bot.accountId,
    authorization: 'approval-request',
  };
  const approval = await fixture
    .approval()
    .approve(owner.bearer, { operationKey, operation }, { pool: db.pool, deadline: Date.now() + 10000 });
  const opened = await fixture.host.workflows.openOperatorSession({
    key: operationKey,
    authorization: approval.reference,
    operatorAccountId: owner.accountId,
    subjectAccountId: bot.accountId,
    headers: owner.headers,
  });
  expect(opened.status).toBe(200);
  const token = await fixture.request('/token', {}, cookies(opened));
  const { access_token: bearer } = (await token.json()) as { access_token: string };
  expect((await call(bot.accountId, bearer)).value).toEqual(shown({ version: 0 }));
  const result = await call(bot.accountId, bearer, { expectedVersion: 0, suitability: 'show', spoilerLevel: 1 });
  expect(result.response.status).toBe(200);
  expect(result.value).toEqual(shown({ spoilerLevel: 1, suitability: 'show', version: 1 }));
  expect((await call(owner.accountId, bearer)).response.status).toBe(403);
  expect((await call(bot.accountId, owner.bearer, { expectedVersion: 1, spoilerLevel: 2 })).response.status).toBe(403);
});

test('PATCH passes through write-rate admission before a preference or receipt write', async () => {
  const limited = createKernel({
    pool: db.pool,
    routeKey,
    tokens: fixture.referenceKeys,
    receiptKeys: testReceiptKeys(),
    access: () => fixture.access,
    writeRate: limiter(1),
  });
  const person = await fixture.person('preferences-limited');
  const first = await call(
    person.accountId,
    person.bearer,
    { expectedVersion: 0, spoilerLevel: 1 },
    Bun.randomUUIDv7(),
    limited,
  );
  expect(first.response.status).toBe(200);
  const deniedKey = Bun.randomUUIDv7();
  const denied = await call(
    person.accountId,
    person.bearer,
    { expectedVersion: 1, suitability: 'show' },
    deniedKey,
    limited,
  );
  expect(denied.response.status).toBe(429);
  expect((await call(person.accountId, person.bearer)).value).toEqual(shown({ spoilerLevel: 1, version: 1 }));
  expect((await db.admin.query('SELECT 1 FROM core.receipt WHERE idempotency_key=$1', [deniedKey])).rows).toHaveLength(
    0,
  );
});

test('concurrent first writes compare the same expected version without losing an update', async () => {
  const person = await fixture.person('preferences-concurrent');
  const results = await Promise.all([
    call(person.accountId, person.bearer, { expectedVersion: 0, spoilerLevel: 1 }),
    call(person.accountId, person.bearer, { expectedVersion: 0, suitability: 'show' }),
  ]);
  expect(results.map(({ response }) => response.status).sort()).toEqual([200, 409]);
  const winner = results.find(({ response }) => response.status === 200)!;
  expect((await call(person.accountId, person.bearer)).value).toEqual(winner.value);
});

const shelfRow = (accountId: string) =>
  db.admin.query('SELECT shelf, version, xmin::text FROM access.account_preferences WHERE route=$1 AND account_id=$2', [
    routeOf(accountId),
    accountId,
  ]);

test('a shelf is empty until saved, merges by part and entry, and null removes', async () => {
  const person = await fixture.person('preferences-shelf');
  const events = await preferenceEventCount(person.accountId);
  expect((await call(person.accountId, person.bearer)).value.shelf).toEqual({});
  const empty = await call(person.accountId, person.bearer, { expectedVersion: 0, shelf: {} });
  expect(empty.value).toEqual(shown({ version: 0 }));
  expect((await shelfRow(person.accountId)).rows).toHaveLength(0);
  const book = 'https://rezics.com/vocab/Book';
  const first = await call(person.accountId, person.bearer, {
    expectedVersion: 0,
    shelf: {
      layouts: { all: 'grid', [book]: 'table' },
      sorts: { all: { field: 'title', direction: 'asc' } },
      gridSize: 'large',
      bookAction: 'contents',
      tableColumns: ['title', 'cover'],
    },
  });
  expect(first.response.status).toBe(200);
  expect(first.value).toEqual(
    shown({
      shelf: {
        layouts: { all: 'grid', [book]: 'table' },
        sorts: { all: { field: 'title', direction: 'asc' } },
        gridSize: 'large',
        bookAction: 'contents',
        tableColumns: ['title', 'cover'],
      },
      version: 1,
    }),
  );
  const second = await call(person.accountId, person.bearer, {
    expectedVersion: 1,
    shelf: {
      layouts: { all: null, 'https://rezics.com/vocab/Film': 'list' },
      sorts: { planned: { field: 'added', direction: 'desc' }, all: { direction: 'desc' } },
      tableColumns: ['status'],
    },
  });
  expect(second.value.shelf).toEqual({
    layouts: { [book]: 'table', 'https://rezics.com/vocab/Film': 'list' },
    sorts: { planned: { field: 'added', direction: 'desc' }, all: { field: 'title', direction: 'desc' } },
    gridSize: 'large',
    bookAction: 'contents',
    tableColumns: ['status'],
  });
  expect(second.value.version).toBe(2);
  const removed = await call(person.accountId, person.bearer, {
    expectedVersion: 2,
    shelf: { gridSize: null, bookAction: null, sorts: null, layouts: { [book]: null } },
  });
  expect(removed.value.shelf).toEqual({
    layouts: { 'https://rezics.com/vocab/Film': 'list' },
    tableColumns: ['status'],
  });
  expect((await call(person.accountId, person.bearer)).value).toEqual(removed.value);
  const cleared = await call(person.accountId, person.bearer, { expectedVersion: 3, shelf: null });
  expect(cleared.value).toEqual(shown({ version: 4 }));
  expect(cleared.value.shelfAdvice.effective).toEqual({});
  expect((await shelfRow(person.accountId)).rows[0].shelf).toEqual({});
  const stored = (await shelfRow(person.accountId)).rows;
  const resetBody = { expectedVersion: 4, shelf: null };
  const resetKey = Bun.randomUUIDv7();
  const reset = await call(person.accountId, person.bearer, resetBody, resetKey);
  const replay = await call(person.accountId, person.bearer, resetBody, resetKey);
  expect(reset.value).toEqual(cleared.value);
  expect(replay.value).toEqual(reset.value);
  expect(replay.response.headers.get('rezics-session-token')).toBe(reset.response.headers.get('rezics-session-token'));
  expect((await preferenceReceipt(person.accountId, resetKey)).rows).toHaveLength(1);
  expect(await preferenceEventCount(person.accountId)).toBe(events + 4);
  expect((await shelfRow(person.accountId)).rows).toEqual(stored);
});

test('a patch that leaves the shelf unchanged keeps the version and writes no row', async () => {
  const person = await fixture.person('preferences-shelf-same');
  const shelf = { gridSize: 'small', layouts: { all: 'list' } };
  expect((await call(person.accountId, person.bearer, { expectedVersion: 0, shelf })).value.version).toBe(1);
  for (const patch of [shelf, { gridSize: 'small' }, { sorts: null }, { layouts: { 'urn:x:none': null } }, {}]) {
    const same = await call(person.accountId, person.bearer, { expectedVersion: 1, shelf: patch });
    expect(same.response.status).toBe(200);
    expect(same.value.version).toBe(1);
  }
  expect((await shelfRow(person.accountId)).rows[0].version).toBe(1);
});

test('shelf values outside the allowed shape or bounds are refused and change nothing', async () => {
  const person = await fixture.person('preferences-shelf-invalid');
  const saved = await call(person.accountId, person.bearer, {
    expectedVersion: 0,
    shelf: { gridSize: 'medium', sorts: { all: { field: 'title', direction: 'asc' } } },
  });
  expect(saved.response.status).toBe(200);
  const many = Object.fromEntries(Array.from({ length: 33 }, (_, index) => [`https://x.test/t${index}`, 'grid']));
  const bad: unknown[] = [
    { layouts: { all: 'cards' } },
    { layouts: { Book: 'grid' } },
    { layouts: { 'https://x.test/a b': 'grid' } },
    { layouts: { [`https://x.test/${'a'.repeat(250)}`]: 'grid' } },
    { layouts: many },
    { layouts: [] },
    { sorts: { everything: { field: 'title', direction: 'asc' } } },
    { sorts: { planned: { field: 'title' } } },
    { sorts: { planned: { field: 'size', direction: 'asc' } } },
    { sorts: { planned: { field: 'title', direction: 'up' } } },
    { sorts: { planned: { field: 'title', direction: 'asc', extra: 1 } } },
    { sorts: { all: { field: null } } },
    { bookAction: 'invalid' },
    { gridSize: 'huge' },
    { gridSize: 1 },
    { tableColumns: [] },
    { tableColumns: ['title', 'title'] },
    { tableColumns: ['title', 'nope'] },
    { tableColumns: 'title' },
    {
      tableColumns: [
        'cover',
        'title',
        'creator',
        'type',
        'status',
        'progress',
        'rating',
        'added',
        'started',
        'finished',
        'last_activity',
        'cover',
      ],
    },
    { unknown: 1 },
    { unknown: null },
    'grid',
    [],
  ];
  for (const shelf of bad) {
    const refused = await call(person.accountId, person.bearer, { expectedVersion: 1, shelf });
    expect([shelf, refused.response.status]).toEqual([shelf, 400]);
  }
  const layouts32 = Object.fromEntries(Array.from({ length: 32 }, (_, index) => [`https://x.test/t${index}`, 'grid']));
  expect(
    (await call(person.accountId, person.bearer, { expectedVersion: 1, shelf: { layouts: layouts32 } })).value.version,
  ).toBe(2);
  expect(
    (
      await call(person.accountId, person.bearer, {
        expectedVersion: 2,
        shelf: { layouts: { 'https://x.test/extra': 'list' } },
      })
    ).response.status,
  ).toBe(400);
  expect(
    (
      await call(person.accountId, person.bearer, {
        expectedVersion: 2,
        shelf: { layouts: { 'https://x.test/t0': null, 'https://x.test/extra': 'list' } },
      })
    ).response.status,
  ).toBe(200);
  const stored = (await shelfRow(person.accountId)).rows[0];
  expect(stored.version).toBe(3);
  expect(Object.keys(stored.shelf.layouts)).toHaveLength(32);
});

test('another account cannot read or set a shelf, and an operator-opened session sets its automated account', async () => {
  const patch = { expectedVersion: 0, shelf: { gridSize: 'small' } };
  expect((await call(owner.accountId, other.bearer, patch)).response.status).toBe(403);
  expect((await call(owner.accountId, undefined, patch)).response.status).toBe(401);
  const bot = await fixture.automated('preferences-shelf-bot', other);
  const operationKey = 'preferences-shelf-opening';
  const operation = {
    kind: 'opening' as const,
    operatorAccountId: other.accountId,
    subjectAccountId: bot.accountId,
    authorization: 'approval-request',
  };
  const approval = await fixture
    .approval()
    .approve(other.bearer, { operationKey, operation }, { pool: db.pool, deadline: Date.now() + 10000 });
  const opened = await fixture.host.workflows.openOperatorSession({
    key: operationKey,
    authorization: approval.reference,
    operatorAccountId: other.accountId,
    subjectAccountId: bot.accountId,
    headers: other.headers,
  });
  expect(opened.status).toBe(200);
  const token = await fixture.request('/token', {}, cookies(opened));
  const { access_token: bearer } = (await token.json()) as { access_token: string };
  const result = await call(bot.accountId, bearer, patch);
  expect(result.response.status).toBe(200);
  expect(result.value.shelf).toEqual({ gridSize: 'small' });
  expect((await call(bot.accountId, other.bearer)).response.status).toBe(403);
});

test('a readable owner whose update is disallowed still returns current reading advice', async () => {
  const person = await fixture.person('preferences-read-only');
  const access = fixture.access;
  const restricted = new Proxy(access, {
    get(target, prop, receiver) {
      if (prop === 'authorize')
        return async (
          client: Parameters<typeof access.authorize>[0],
          actor: Parameters<typeof access.authorize>[1],
          action: Parameters<typeof access.authorize>[2],
          resource: Parameters<typeof access.authorize>[3],
          evidence: Parameters<typeof access.authorize>[4],
          time: Parameters<typeof access.authorize>[5],
        ) => {
          if (action === 'account:update' && resource.id === person.accountId) return false;
          return target.authorize(client, actor, action, resource, evidence, time);
        };
      return Reflect.get(target, prop, receiver);
    },
  });
  const app = createKernel({
    pool: db.pool,
    routeKey,
    tokens: fixture.referenceKeys,
    receiptKeys: testReceiptKeys(),
    access: () => restricted,
    writeRate: limiter(),
  });
  const read = await call(person.accountId, person.bearer, undefined, Bun.randomUUIDv7(), app);
  expect(read.response.status).toBe(200);
  expect(read.value).toEqual(shown({ spoilerLevel: 0, suitability: 'blur', version: 0 }, false));
  expect(
    (await call(person.accountId, person.bearer, { expectedVersion: 0, spoilerLevel: 1 }, Bun.randomUUIDv7(), app))
      .response.status,
  ).toBe(403);
});

test('record defaults merge independently and a display reset preserves them', async () => {
  const { accountId, bearer } = await fixture.person('record-defaults');
  const first = await call(accountId, bearer, {
    expectedVersion: 0,
    shelf: { layouts: { all: 'grid' }, recordAudiences: { state: 'public', like: 'private' } },
  });
  expect(first.response.status).toBe(200);
  const next = await call(accountId, bearer, {
    expectedVersion: first.value.version,
    shelf: { recordAudiences: { rating: 'public', like: 'public', collection: 'public' } },
  });
  expect(next.response.status).toBe(200);
  const defaults = { state: 'public', like: 'public', rating: 'public', collection: 'public' };
  expect(next.value.shelf).toEqual({ layouts: { all: 'grid' }, recordAudiences: defaults });
  const reset = await call(accountId, bearer, {
    expectedVersion: next.value.version,
    shelf: { layouts: null, sorts: null, gridSize: null, tableColumns: null },
  });
  expect(reset.value.shelf).toEqual({ recordAudiences: defaults });
  for (const recordAudiences of [
    { state: 'unlisted' },
    { collection: 'unlisted' },
    { vote: 'public' },
    { favorite: 'public' },
  ]) {
    const denied = await call(accountId, bearer, { expectedVersion: reset.value.version, shelf: { recordAudiences } });
    expect(denied.response.status).toBe(400);
  }
  expect((await call(accountId, bearer)).value.shelf).toEqual({ recordAudiences: defaults });
});
