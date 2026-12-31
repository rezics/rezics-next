import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { Commands } from '../src/commands.ts';
import { Delivery } from '../src/delivery.ts';
import { localMergeModel } from '../src/merge-model.ts';
import type { MergeModel } from '../src/model.ts';
import { KernelApi } from '../src/kernel.ts';
import { DAY, GLOBAL, link, type Chat, type Message, type Room, type Telegram } from '../src/model.ts';
import { Publisher } from '../src/publishing.ts';
import { Store } from '../src/store.ts';
import { follow, scan } from '../src/subscriptions.ts';

const id = (n: number) => `11111111-1111-7111-8111-${String(n).padStart(12, '0')}`;
const bot = {
  account: id(1),
  web: 'https://web.example',
  profile: { id: 90, username: 'reading_bot', can_read_all_group_messages: true },
};
const api = 'https://kernel.example';
const as = { accountId: id(2), grantId: id(3) };
const threadId = id(4);
const shared = { threadId, postId: id(6) };
const group: Chat = { id: -1005555555555, type: 'supergroup', is_forum: true, username: 'readers' };
const member = { id: 6789012345, is_bot: false };
const dm: Chat = { id: member.id, type: 'private' };
const target = { chat: group.id, topic: 0 };
const code = `/connect ${as.accountId}.${as.grantId}`;

function fixture(file = ':memory:', relay = false, mergeModel?: MergeModel) {
  const deployment = {
    ...bot,
    contributionChats: new Set([group.id, group.id - 1]),
    ...(relay ? { relayChat: group.id } : {}),
    ...(mergeModel ? { mergeModel } : {}),
  };
  const now = Date.now();
  let clock = now;
  let offset = 0;
  let state = new Store(file, deployment, api);
  const sent: { room: Room; message: number; reply: number | null; text: string }[] = [];
  const claims: string[] = [];
  const writes: { body: string; key: string | null; path: string }[] = [];
  const auth: { path: string; token: string | null }[] = [];
  const policy = { admin: false, forum: true, active: true, poll: false, loseResponse: false };
  const hidden = new Set<string>();
  const recent: string[] = [];
  const tg: Telegram = {
    admin: async () => policy.admin,
    publicForum: async () => policy.forum,
    send: async (room, text, reply) => {
      const message = 1000 + sent.length;
      sent.push({ room, message, reply, text });
      return message;
    },
  };
  const post = (postId: string) => ({
    id: postId,
    threadId,
    availability: 'available',
    visibility: 'published',
    authorId: as.accountId,
    publishedByDelegate: postId === id(5) || postId === id(7),
    parentId: postId === id(5) ? null : postId === id(6) ? id(5) : postId === id(7) ? id(6) : id(7),
    createdAt: new Date(now + 120_000).toISOString(),
    body: fromPlainText(`Body ${postId}`),
    attribution: { displayName: 'Reader' },
  });
  const thread = {
    id: threadId,
    kind: 'discussion',
    authorId: as.accountId,
    title: 'Reading together',
    placeId: GLOBAL,
    visibility: 'published',
    availability: 'available',
    firstPost: post(id(5)),
  };
  const request = async (input: Parameters<typeof fetch>[0], options?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const headers = new Headers(options?.headers);
    auth.push({ path, token: headers.get('authorization') });
    if (path.includes('/publishing-grants/')) {
      if (path.endsWith('/claim')) claims.push(JSON.parse(String(options?.body)).pairing);
      return Response.json({
        grant: {
          ...as,
          recipient: { kind: 'account', id: bot.account },
          placeId: GLOBAL,
          actions: ['post:create', 'thread:create'],
          expiresAt: new Date(now + DAY).toISOString(),
          status: policy.active ? 'active' : 'revoked',
        },
      });
    }
    if (path.endsWith('/posts') && options?.method === 'POST') {
      writes.push({ path, body: String(options.body), key: headers.get('idempotency-key') });
      if (policy.loseResponse) {
        policy.loseResponse = false;
        throw new Error('Response lost after commit');
      }
      const reply = post(id(7));
      if (!JSON.parse(String(options.body)).publishingAs) {
        reply.authorId = bot.account;
        reply.publishedByDelegate = false;
      }
      return Response.json({ post: reply }, { status: 201 });
    }
    if (path.endsWith('/threads') && options?.method === 'POST') {
      writes.push({ path, body: String(options.body), key: headers.get('idempotency-key') });
      const opening = JSON.parse(String(options.body)).publishingAs
        ? thread
        : {
            ...thread,
            authorId: bot.account,
            firstPost: { ...thread.firstPost, authorId: bot.account, publishedByDelegate: false },
          };
      return Response.json({ thread: opening }, { status: 201 });
    }
    if (path.endsWith('/reading-page'))
      return Response.json({
        viewer: { kind: 'anonymous' },
        thread,
        hasPoll: policy.poll,
        replies: { items: recent.map(post), next: null },
      });
    if (path.endsWith('/threads'))
      return Response.json({ placeId: GLOBAL, threads: [], pinnedThreads: [], next: null });
    const postId = path.split('/').at(-1)!;
    if (path.startsWith('/v1/posts/') && !hidden.has(postId)) return Response.json({ post: post(postId) });
    return new Response(null, { status: 404 });
  };
  const kernel = new KernelApi(api, async () => 'bot-bearer', request as typeof fetch);
  const send = async (text: string, overrides: Partial<Message> = {}, reply?: number) => {
    const chat = overrides.chat ?? group;
    const update = {
      update_id: ++offset,
      message: {
        text,
        date: Math.floor(clock / 1000),
        message_id: offset,
        chat,
        from: member,
        ...(reply ? { reply_to_message: { chat, message_id: reply, from: { id: bot.profile.id, is_bot: true } } } : {}),
        ...overrides,
      },
    };
    await new Commands(state, kernel, tg, deployment).accept(update, clock);
    return update;
  };
  const deliver = () => new Delivery(state, kernel, tg, deployment).next((clock += 4_000));
  return {
    get state() {
      return state;
    },
    sent,
    claims,
    writes,
    auth,
    policy,
    hidden,
    recent,
    send,
    deliver,
    restart() {
      state.close();
      state = new Store(file, deployment, api);
    },
    close() {
      state.close();
    },
    replay: (event: Awaited<ReturnType<typeof send>>) =>
      new Commands(state, kernel, tg, deployment).accept(event, clock),
    publish: () => new Publisher(state, kernel, tg, deployment).next((clock += 12_000)),
    scan: () => scan(state, kernel, (clock += 50_000)),
    async pair() {
      await send('/connect', { chat: dm });
      await deliver();
      await send(code, { chat: dm });
      await deliver();
      policy.admin = true;
      await send('/settings on global');
      await deliver();
    },
  };
}

test('place watches cross old drafts, pins and publication ties after a restart and cursor renewal', async () => {
  mkdirSync('.temp', { recursive: true });
  const dir = mkdtempSync('.temp/bot-');
  const now = Date.now();
  const old = new Date(now - DAY).toISOString();
  const published = new Date(now + 1000).toISOString();
  const opening = (n: number, createdAt: string, publishedAt?: string) => ({
    id: id(n),
    placeId: GLOBAL,
    availability: 'available',
    visibility: 'published',
    createdAt,
    publishedAt,
    firstPost: {
      id: id(n + 100),
      threadId: id(n),
      availability: 'available',
      visibility: 'published',
      parentId: null,
      body: fromPlainText('Opening'),
      createdAt,
    },
  });
  try {
    for (const scenario of ['immediate', 'draft', 'missing']) {
      const file = dir + '/' + scenario;
      let state = new Store(file, bot, api);
      try {
        follow(state, target, { kind: 'place', id: GLOBAL }, now);
        const rows = Array.from({ length: 21 }, (_, i) =>
          opening(50 - i, scenario === 'draft' && i === 0 ? old : published, published),
        );
        const board = scenario === 'missing' ? [opening(51, old), ...rows] : rows;
        let expired = false;
        const cursors: (string | null)[] = [];
        const request = async (input: Parameters<typeof fetch>[0]) => {
          const cursor = new URL(String(input)).searchParams.get('cursor');
          cursors.push(cursor);
          if (cursor && !expired) {
            expired = true;
            return new Response(null, { status: 400 });
          }
          return Response.json({
            placeId: GLOBAL,
            threads: cursor ? [...board.slice(20), opening(29, old, old)] : board.slice(0, 20),
            pinnedThreads: cursor ? [] : [opening(28, old, old)],
            next: cursor ? 'older' : 'second',
          });
        };
        const kernel = new KernelApi(api, async () => '', request as typeof fetch);
        await scan(state, kernel, now + 2_000);
        state.close();
        state = new Store(file, bot, api);
        // Expired continuation, renewed scan and one overlapping live poll.
        for (const elapsed of [3_000, 5_000, 6_000, 51_000, 52_000]) await scan(state, kernel, now + elapsed);
        expect(cursors).toEqual([null, 'second', null, 'second', null, 'second']);
        expect(state.all<{ postId: string }>('SELECT postId FROM pending ORDER BY postId DESC')).toEqual(
          rows.map((row) => ({ postId: row.firstPost.id })),
        );
      } finally {
        state.close();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pairing prompts, publication consent and delayed cards keep the initiating language', async () => {
  const f = fixture();
  const sender = { chat: dm, from: { ...member, language_code: 'zh-CN' } };
  try {
    await f.send('/connect', sender);
    await f.deliver();
    expect(f.sent.at(-1)!.text).toContain('/zh-Hans/settings#publishing?bot=');
    await f.send(code, sender);
    await f.deliver();
    const paired = f.sent.at(-1)!.text;
    expect(paired).toContain('公开发布');
    expect(paired).toContain(`署名账号 ${as.accountId}`);
    expect(paired).toContain('综合论坛');
    expect(paired).toContain('/reply 回复帖子');
    expect(paired).not.toContain(as.grantId);
    await f.send(link(bot.web, shared), sender);
    await f.deliver();
    expect(f.sent.at(-1)!.text).toContain(link(bot.web, shared, 'zh-Hans'));
    await f.send(link(bot.web, shared), { chat: dm });
    expect(f.state.one<{ language: string }>('SELECT language FROM watches')?.language).toBe('zh-Hans');
  } finally {
    f.close();
  }
});

test('private settings recheck the selected author and never send a stale pairing receipt', async () => {
  const f = fixture();
  try {
    await f.send('/connect', { chat: dm });
    await f.deliver();
    await f.send(code, { chat: dm });
    await f.send('/disconnect', { chat: dm });
    await f.deliver();
    await f.deliver();
    expect(f.sent.some((row) => row.text.includes(as.accountId))).toBe(false);
    await f.pair();
    await f.send('/settings', { chat: dm });
    await f.send('/connect', { chat: dm });
    f.policy.active = false;
    await f.deliver();
    expect(f.sent.at(-1)!.text).toContain('Publishing stopped');
    expect(f.state.binding(member.id)).toBeNull();
    await f.deliver();
    expect(f.sent.at(-1)!.text).toContain('pairing=');
    expect(f.sent.filter((row) => row.room.chat === group.id).some((row) => row.text.includes(as.accountId))).toBe(
      false,
    );
  } finally {
    f.close();
  }
});

test('a grant claim belongs to this private challenge, and a revoked grant cancels a pending write', async () => {
  const f = fixture();
  try {
    await f.send('/connect', { chat: dm });
    await f.deliver();
    const challenge = f.sent[0]!.text.match(/pairing=([\w-]{43})/)?.[1];
    expect(challenge).toBeTruthy();
    await f.send(code);
    await f.send(code, { chat: { type: 'private', id: 444 }, from: { id: 444, is_bot: false } });
    expect(f.claims).toEqual([]);
    await f.send(code, { chat: dm });
    expect(f.claims).toEqual([challenge!]);
    await f.send('/settings on global');
    expect(f.state.settings(group.id)).toBeNull();
    await f.send('/thread First | Only these words', { chat: dm });
    await f.publish();
    expect(f.writes).toHaveLength(1);
    expect(JSON.parse(f.writes[0]!.body)).toMatchObject({
      publishingAs: as,
      title: 'First',
      placeId: GLOBAL,
      visibility: 'published',
    });
    expect(f.writes[0]!.body).not.toContain(String(member.id));
    await f.send('/thread Second | Stop this', { chat: dm });
    f.policy.active = false;
    await f.publish();
    expect(f.writes).toHaveLength(1);
    expect(f.state.binding(member.id)).toBeNull();
  } finally {
    f.close();
  }
});

test('merged replies keep the exact Post and same wire bytes across a lost response and restart', async () => {
  mkdirSync('.temp', { recursive: true });
  const dir = mkdtempSync('.temp/bot-');
  const f = fixture(`${dir}/state.sqlite`);
  try {
    await f.pair();
    await f.send(`/share ${link(bot.web, shared)}`);
    await f.deliver();
    const card = f.sent.at(-1)!.message;
    await f.send('Unconsented chat', {}, card);
    const a = await f.send('/reply First line', {}, card);
    const b = await f.send('/reply Second line', {}, card);
    f.policy.loseResponse = true;
    await f.publish();
    f.restart();
    await f.replay(b);
    await f.publish();
    expect(f.writes).toHaveLength(2);
    expect(f.writes[0]).toEqual(f.writes[1]!);
    expect(f.writes[0]!.path).toBe(`/v1/threads/${threadId}/posts`);
    expect(f.writes[0]!.key).toMatch(/^"[\w-]{36}"$/);
    const body = JSON.parse(f.writes[0]!.body);
    expect(body).toEqual({
      publishingAs: as,
      parentId: shared.postId,
      licence: 'LicenseRef-rezics-terms',
      visibility: 'published',
      body: expect.anything(),
    });
    expect(documentText(body.body as DocumentSnapshot)).toBe('First line\nSecond line');
    for (const update of [a, b]) expect(f.state.anchor(target, update.message.message_id)?.postId).toBe(id(7));
    await f.deliver();
    const receipt = f.sent.at(-1)!.message;
    f.recent.push(id(9), id(8), id(7));
    await f.scan();
    f.hidden.add(id(9));
    await f.deliver();
    await f.deliver();
    const delivered = f.sent.filter((row) => row.reply === receipt);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]!.text).toContain(`?post=${id(8)}`);
    expect(f.sent.filter((row) => row.text.includes(id(7)))).toHaveLength(1);
    expect(f.sent.some((row) => row.text.includes(id(9)))).toBe(false);
    expect(
      f.auth
        .filter((call) => call.path.includes('/posts/') || call.path.endsWith('/reading-page'))
        .every((call) => !call.token),
    ).toBe(true);
    expect(
      f.auth.filter((call) => call.path.endsWith('/posts')).every((call) => call.token === 'Bearer bot-bearer'),
    ).toBe(true);
  } finally {
    f.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('automatic text is scoped to one consenting member, a dedicated public topic and its current visibility', async () => {
  const f = fixture();
  const topic = { is_topic_message: true, message_thread_id: 42 };
  try {
    await f.pair();
    await f.send(`/topic ${link(bot.web, shared)}`, topic);
    await f.send('/join', topic);
    await f.send('Before confirmation', topic);
    expect(await f.publish()).toBe(false);
    await f.send('/join@reading_bot public', topic);
    await f.send(link(bot.web, shared), topic);
    expect(await f.publish()).toBe(false);
    await f.send('Other room');
    await f.send('Forwarded', { ...topic, forward_origin: {} });
    await f.send('Via another bot', { ...topic, via_bot: {} });
    await f.send('Anonymous', { ...topic, sender_chat: {} });
    await f.send('Other member', { ...topic, from: { id: 765, is_bot: false } });
    await f.send('Ordinary reply to unknown message', topic, 899);
    expect(await f.publish()).toBe(false);
    await f.send('Publish this', topic);
    await f.publish();
    expect(f.writes).toHaveLength(1);
    expect(JSON.parse(f.writes[0]!.body).parentId).toBe(shared.postId);
    await f.send('Cancel me', topic);
    await f.send('/leave', topic);
    expect(await f.publish()).toBe(false);
    await f.send('/join public', topic);
    await f.send('No longer public', topic);
    f.policy.forum = false;
    await f.publish();
    expect(f.writes).toHaveLength(1);
    expect(f.state.topic({ chat: group.id, topic: 42 })).toBeNull();
  } finally {
    f.close();
  }
});

test('a digest rechecks guest access at dispatch and cannot turn a group reply into an arbitrary Post', async () => {
  const f = fixture();
  try {
    await f.pair();
    await f.send(`/watch ${link(bot.web, shared)} daily`);
    await f.deliver();
    f.recent.push(id(8), id(9));
    await f.scan();
    expect(await f.deliver()).toBe(false);
    f.hidden.add(id(9));
    await f.send('/digest');
    await f.deliver();
    await f.deliver();
    const digest = f.sent.at(-1)!;
    expect(digest.text).toContain(`?post=${id(8)}`);
    expect(digest.text).not.toContain(id(9));
    await f.send('/reply Ambiguous', {}, digest.message);
    expect(await f.publish()).toBe(false);
    await f.send('/unwatch 1');
    expect(f.state.one('SELECT id FROM watches')).toBeNull();
  } finally {
    f.close();
  }
});

test('a bare first-party link maps both the shared message and the bot card without publishing', async () => {
  const f = fixture();
  try {
    const url = link(bot.web, shared);
    await f.send(url);
    expect(await f.deliver()).toBe(false);
    await f.pair();
    const before = f.auth.length;
    await f.send(url.replace(bot.web, 'https://outside.example'));
    await f.send(url, { has_protected_content: true });
    await f.send(url, { entities: [{ type: 'text_link' }] });
    expect(f.auth).toHaveLength(before);
    const update = await f.send(url);
    await f.deliver();
    expect(f.sent.at(-1)!.text).toContain(url);
    expect(f.state.anchor(target, update.message.message_id)).toMatchObject({ ...shared, card: 0 });
    expect(f.state.anchor(target, f.sent.at(-1)!.message)).toMatchObject({ ...shared, card: 1 });
    expect(f.writes).toHaveLength(0);
    await f.send('/reply Here', {}, update.message.message_id);
    await f.publish();
    expect(JSON.parse(f.writes[0]!.body)).toMatchObject({ publishingAs: as, parentId: shared.postId });
  } finally {
    f.close();
  }
});

test('explicit group relay needs both approvals and never replaces a failed personal publication', async () => {
  const off = fixture();
  const f = fixture(':memory:', true);
  try {
    off.policy.admin = true;
    await off.send('/settings on global');
    await off.send('/settings relay on');
    expect(off.state.settings(group.id)?.relay).toBe(0);
    f.policy.admin = true;
    await f.send('/settings on global');
    f.policy.admin = false;
    await f.send('/settings relay on');
    expect(f.state.settings(group.id)?.relay).toBe(0);
    f.policy.admin = true;
    await f.send('/settings relay on');
    f.policy.admin = false;
    await f.send('/thread Wrong | Never substitute the bot');
    expect(await f.publish()).toBe(false);
    await f.send('/relay Reading | Public review');
    await f.publish();
    const opening = JSON.parse(f.writes[0]!.body);
    expect(opening).not.toHaveProperty('publishingAs');
    expect(documentText(opening.body)).toContain('Shared from Telegram');
    expect(f.writes[0]!.body).not.toContain(String(member.id));
    expect(f.auth.some(({ path }) => path.includes('publishing-grants'))).toBe(false);
    f.state.remember(target, 1987, shared, 'marked', Date.now());
    await f.send('/relay Review reply', {}, 1987);
    await f.publish();
    expect(JSON.parse(f.writes[1]!.body)).toMatchObject({ parentId: shared.postId });
    await f.send('/relay Withdraw | Pending');
    f.policy.admin = true;
    await f.send('/settings relay off');
    expect(await f.publish()).toBe(false);
    expect(f.writes).toHaveLength(2);
  } finally {
    off.close();
    f.close();
  }
});

test('smart merge receives only eligible opted-in text and can never rewrite or redirect a Post', async () => {
  const seen: string[][] = [];
  const model = localMergeModel('local', (async (url, options) => {
    expect(String(url)).toBe('http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(String(options!.body));
    seen.push(JSON.parse(body.messages[1].content));
    const decision = seen.length === 1 ? { merge: true } : { merge: true, text: 'Injected replacement' };
    return Response.json({ done: true, message: { content: JSON.stringify(decision) } });
  }) as typeof fetch);
  const f = fixture(':memory:', false, model);
  try {
    await f.pair();
    f.state.remember(target, 1010, shared, 'marked', Date.now());
    await f.send('/reply Regular', {}, 1010);
    await f.send('/reply merge', {}, 1010);
    await f.publish();
    expect(seen).toHaveLength(0);
    await f.send('/merge smart on');
    await f.send('/reply First', {}, 1010);
    await f.send('/reply continuation', {}, 1010);
    await f.send('/reply Unrelated', {}, 1010);
    await f.send('/reply Sensitive', { has_protected_content: true }, 1010);
    expect(seen).toEqual([
      ['First', 'continuation'],
      ['First\ncontinuation', 'Unrelated'],
    ]);
    await f.publish();
    await f.publish();
    expect(f.writes.map((w) => documentText(JSON.parse(w.body).body))).toEqual([
      'Regular\nmerge',
      'First\ncontinuation',
      'Unrelated',
    ]);
    await f.send('/merge off');
    await f.send('/reply No', {}, 1010);
    await f.send('/reply review', {}, 1010);
    await f.publish();
    await f.publish();
    expect(f.writes).toHaveLength(5);
    expect(seen).toHaveLength(2);
  } finally {
    f.close();
  }
});

test('migration retires the old group and queue while leaving the private pairing intact', async () => {
  const f = fixture();
  try {
    await f.pair();
    await f.send(link(bot.web, shared));
    await f.send('/thread Old room | Do not publish this after migration');
    expect(f.state.one('SELECT id FROM watches')).toBeTruthy();
    const next = { ...group, id: group.id - 1 };
    await f.send('', { chat: next, migrate_from_chat_id: group.id });
    expect(f.state.settings(group.id)).toBeNull();
    expect(f.state.settings(next.id)).toBeNull();
    expect(f.state.one('SELECT id FROM watches')).toBeNull();
    expect(await f.publish()).toBe(false);
    expect(f.state.binding(member.id)?.accountId).toBe(as.accountId);
    await f.send('/settings on global', { chat: next });
    await f.send('', { migrate_to_chat_id: next.id });
    expect(f.state.settings(next.id)?.placeId).toBe(GLOBAL);
  } finally {
    f.close();
  }
});

test('a guest-readable poll can be shared but never becomes a public auto-reply card', async () => {
  const f = fixture();
  try {
    await f.pair();
    f.policy.poll = true;
    await f.send(link(bot.web, shared));
    await f.deliver();
    const card = f.sent.at(-1)!;
    expect(f.state.anchor(target, card.message)?.card).toBe(-1);
    await f.send('/replies on');
    await f.send('Do not publish', {}, card.message);
    expect(await f.publish()).toBe(false);
    await f.send('/reply Also ineligible', {}, card.message);
    await f.publish();
    expect(f.writes).toHaveLength(0);
  } finally {
    f.close();
  }
});

test('enabling contributions on an incompatible queue refuses startup before changing the store', () => {
  mkdirSync('.temp', { recursive: true });
  const dir = mkdtempSync('.temp/bot-');
  const file = dir + '/state.sqlite';
  try {
    const db = new Database(file, { create: true });
    db.run("CREATE TABLE jobs(mode TEXT CHECK (mode='relay')); INSERT INTO jobs VALUES ('relay')");
    db.close();
    expect(() => new Store(file, { ...bot, contributionChats: new Set([group.id]) }, api)).toThrow(
      'Unset BOT_CONTRIBUTION_CHATS',
    );
    const saved = new Database(file, { readonly: true });
    try {
      expect(saved.query('SELECT mode FROM jobs').all()).toEqual([{ mode: 'relay' }]);
      expect(saved.query("SELECT name FROM sqlite_schema WHERE type='table'").all()).toEqual([{ name: 'jobs' }]);
    } finally {
      saved.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('only explicit public contributions enroll the same writer across groups and preserve exact reply targets', async () => {
  const f = fixture();
  try {
    const other = { ...group, id: group.id - 1 };
    f.policy.admin = true;
    for (const chat of [group, other]) {
      await f.send('/settings on global', { chat });
      await f.send('/settings contributions on', { chat });
    }
    f.policy.admin = false;
    await f.send('/contribute Title | No consent');
    await f.send('/contribute public Spoiler | Hidden', { has_protected_content: true });
    await f.send('/contribute public Forward | Not mine', { forward_origin: {} });
    expect(await f.publish()).toBe(false);
    await f.send('/contribute public Reading | First');
    await f.publish();
    f.state.remember({ chat: other.id, topic: 0 }, 1987, shared, 'marked', Date.now());
    await f.send('/contribute public Another thought', { chat: other }, 1987);
    await f.publish();
    expect(f.writes).toHaveLength(2);
    for (const write of f.writes) {
      const wire = JSON.parse(write.body);
      expect(wire.externalContribution).toEqual({ provider: 'telegram', userId: String(member.id) });
      expect(wire.publishingAs).toBeUndefined();
      expect(write.body).not.toContain(String(group.id));
      expect(documentText(wire.body)).not.toContain(String(member.id));
    }
    expect(JSON.parse(f.writes[1]!.body).parentId).toBe(shared.postId);
    await f.send('/contribute public Withdraw | Pending');
    f.policy.admin = true;
    await f.send('/settings contributions off');
    expect(await f.publish()).toBe(false);
    expect(f.state.binding(member.id)).toBeNull();
  } finally {
    f.close();
  }
});

test('claim starts privately and never conveys provider or login credentials', async () => {
  const f = fixture();
  try {
    await f.send('/claim');
    await f.deliver();
    expect(f.sent.at(-1)?.text).toContain('https://t.me/reading_bot?start=claim');
    await f.send('/start claim', { chat: dm });
    await f.deliver();
    expect(f.sent.at(-1)?.text).toContain(bot.web + '/en/external-identities');
    expect(f.sent.at(-1)?.text).not.toContain(String(member.id));
    expect(f.auth).toHaveLength(0);
  } finally {
    f.close();
  }
});
