import { messages } from './messages.ts';
import { Database } from 'bun:sqlite';
import {
  ConfigurationError,
  DAY,
  type Deployment,
  type Destination,
  type Room,
  type Schedule,
  type Source,
  type Target,
} from './model.ts';

type Param = string | number | null;
export type Settings = { placeId: string; follow: number; merge: number; relay: number };
export type Binding = {
  accountId: string;
  grantId: string;
  placeId: string;
  threadId: string | null;
  expires: number;
  actions: string;
};
export type Anchor = Target & { card: number };
export type Mode = 'command' | 'topic' | 'card' | 'relay' | 'contribute';
export type Draft = Room & {
  user: number;
  mode: Mode;
  message: number;
  date: number;
  destination: Destination;
  text: string;
};
export type Job = Room & {
  key: string;
  user: number;
  placeId: string;
  accountId: string;
  grantId: string | null;
  mode: Mode;
  destination: string;
  text: string | null;
  body: string | null;
  first: number;
  last: number;
  created: number;
  due: number;
  failures: number;
};
export type Payload =
  | { kind: 'notice'; text: string }
  | { kind: 'pair'; language: string; key: string }
  | { kind: 'binding'; grantId: string; connected: boolean }
  | { kind: 'card'; target: Target; label: string; full?: boolean };
export type Outgoing = Room & { id: number; payload: string; reply: number | null; created: number; failures: number };
export type Watch = Room & {
  id: number;
  kind: Source['kind'];
  source: string;
  schedule: Schedule;
  start: number;
  since: number;
  scan: number | null;
  cursor: string | null;
  digest: number;
  failures: number;
  deliveryFailures: number;
};

const publisherConstraint = "CHECK ((mode IN ('relay','contribute')) = (grantId IS NULL))";
const schema = `
  PRAGMA locking_mode = EXCLUSIVE;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA secure_delete = ON;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS limits (name TEXT PRIMARY KEY, until INTEGER NOT NULL, hits INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS groups (
    chat INTEGER PRIMARY KEY, placeId TEXT NOT NULL, follow INTEGER DEFAULT 1, merge INTEGER DEFAULT 1, relay INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS contribution_groups(
    chat INTEGER PRIMARY KEY REFERENCES groups(chat) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS pairing (
    user INTEGER PRIMARY KEY, topic INTEGER NOT NULL, nonce TEXT NOT NULL, key TEXT NOT NULL, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bindings (
    user INTEGER PRIMARY KEY, accountId TEXT NOT NULL, grantId TEXT UNIQUE NOT NULL,
    placeId TEXT NOT NULL, threadId TEXT, expires INTEGER NOT NULL, actions TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS optins (
    chat INTEGER, topic INTEGER, user INTEGER, mode TEXT, PRIMARY KEY (chat, topic, user, mode),
    FOREIGN KEY (user) REFERENCES bindings(user) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS topics (
    chat INTEGER, topic INTEGER, threadId TEXT NOT NULL, postId TEXT NOT NULL, PRIMARY KEY (chat, topic)
  );
  CREATE TABLE IF NOT EXISTS anchors (
    chat INTEGER, topic INTEGER, message INTEGER, threadId TEXT NOT NULL, postId TEXT NOT NULL,
    card INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (chat, topic, message)
  );
  CREATE INDEX IF NOT EXISTS old_anchors ON anchors (created);
  CREATE INDEX IF NOT EXISTS post_message ON anchors (chat, topic, postId, card DESC, message DESC);
  CREATE TABLE IF NOT EXISTS jobs (
    key TEXT PRIMARY KEY, chat INTEGER, topic INTEGER, language TEXT NOT NULL, user INTEGER, mode TEXT,
    accountId TEXT NOT NULL, grantId TEXT, placeId TEXT NOT NULL,
    destination TEXT NOT NULL, text TEXT, body TEXT, first INTEGER, last INTEGER,
    firstDate INTEGER, lastDate INTEGER, created INTEGER, due INTEGER, failures INTEGER DEFAULT 0,
    ${publisherConstraint},
    FOREIGN KEY (grantId) REFERENCES bindings(grantId) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS due_jobs ON jobs (due);
  CREATE INDEX IF NOT EXISTS by_user ON jobs (user, chat, topic);
  CREATE TABLE IF NOT EXISTS outgoing (
    id INTEGER PRIMARY KEY, chat INTEGER, topic INTEGER, language TEXT NOT NULL, reply INTEGER, payload TEXT,
    created INTEGER, due INTEGER, failures INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS chat_outgoing ON outgoing (chat);
  CREATE INDEX IF NOT EXISTS due_outgoing ON outgoing (due);
  CREATE TABLE IF NOT EXISTS watches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, chat INTEGER, topic INTEGER, language TEXT NOT NULL, kind TEXT, source TEXT, schedule TEXT,
    start INTEGER, since INTEGER, scan INTEGER, cursor TEXT, poll INTEGER, digest INTEGER,
    failures INTEGER DEFAULT 0, deliveryFailures INTEGER DEFAULT 0, deliver INTEGER DEFAULT 0,
    UNIQUE(chat, topic, kind, source)
  );
  CREATE INDEX IF NOT EXISTS due_watches ON watches (poll);
  CREATE TABLE IF NOT EXISTS pending (
    watch INTEGER, postId TEXT, threadId TEXT, parentId TEXT, time INTEGER,
    PRIMARY KEY(watch, postId), FOREIGN KEY (watch) REFERENCES watches(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS pending_order ON pending (watch, time, postId);
  CREATE TABLE IF NOT EXISTS sent (
    chat INTEGER, topic INTEGER, postId TEXT, created INTEGER, PRIMARY KEY(chat, topic, postId)
  );
  CREATE INDEX IF NOT EXISTS old_sent ON sent (created);
  CREATE INDEX IF NOT EXISTS old_bindings ON bindings (expires);
`;

// One long-poll consumer owns the file. Delivery state and the next Telegram offset commit together.
export class Store {
  private readonly db: Database;

  constructor(file: string, deployment: Deployment, kernel: string) {
    this.db = new Database(file, { create: true, strict: true });
    // CREATE TABLE IF NOT EXISTS cannot change an installed queue's constraint.
    // Refuse before modifying state, registering commands or consuming an update.
    if (deployment.contributionChats?.size) {
      const jobs = this.one<{ sql: string }>("SELECT sql FROM sqlite_schema WHERE type='table' AND name='jobs'");
      if (jobs && !jobs.sql.includes(publisherConstraint)) {
        this.db.close();
        throw new ConfigurationError(
          'This queue cannot accept contributions. Unset BOT_CONTRIBUTION_CHATS and restart with the existing store.',
        );
      }
    }
    this.db.run(schema);
    const identity = JSON.stringify([deployment.profile.id, deployment.account, deployment.web, kernel]);
    if (this.get('deployment') && this.get('deployment') !== identity)
      throw new Error('State belongs to another deployment');
    this.set('deployment', identity);
    const model = deployment.mergeModel?.name ?? '';
    if (this.get('mergeModel') !== model) {
      this.run("UPDATE OR REPLACE optins SET mode='separate' WHERE mode='smart'");
      this.set('mergeModel', model);
    }
    // Dropping the deployment allowlist also withdraws the group's consent.
    this.run(
      'DELETE FROM contribution_groups WHERE chat NOT IN (SELECT value FROM json_each(?))',
      JSON.stringify([...(deployment.contributionChats ?? [])]),
    );
    this.run("DELETE FROM jobs WHERE mode='contribute' AND chat NOT IN (SELECT chat FROM contribution_groups)");
    this.run("DELETE FROM jobs WHERE mode='relay' AND chat<>?", deployment.relayChat ?? 0);
    this.run('UPDATE groups SET relay=0 WHERE relay=1 AND chat<>?', deployment.relayChat ?? 0);
  }

  close() {
    this.db.close();
  }
  run(sql: string, ...params: Param[]) {
    return this.db.run(sql, ...params).changes;
  }
  one<T>(sql: string, ...params: Param[]) {
    return this.db.query<T, Param[]>(sql).get(...params);
  }
  all<T>(sql: string, ...params: Param[]) {
    return this.db.query<T, Param[]>(sql).all(...params);
  }
  atomic<T>(action: () => T) {
    return this.db.transaction(action)();
  }
  get(name: string) {
    return this.one<{ value: string }>('SELECT value FROM meta WHERE name=?', name)?.value;
  }
  set(name: string, value: string | number) {
    this.run('INSERT OR REPLACE INTO meta VALUES(?, ?)', name, String(value));
  }

  limited(name: string, now: number, span: number, max: number) {
    const entry = this.one<{ hits: number; until: number }>('SELECT * FROM limits WHERE name=?', name);
    if (entry && entry.until > now && entry.hits >= max) return true;
    if (entry && entry.until > now) this.run('UPDATE limits SET hits=hits+1 WHERE name=?', name);
    else this.run('INSERT OR REPLACE INTO limits VALUES(?,?,1)', name, now + span);
    return false;
  }

  settings(chat: number) {
    return this.one<Settings>('SELECT * FROM groups WHERE chat=?', chat);
  }
  contributions(chat: number) {
    return !!this.one('SELECT 1 FROM contribution_groups WHERE chat=?', chat);
  }
  stopContributions(chat: number) {
    this.run('DELETE FROM contribution_groups WHERE chat=?', chat);
    this.run("DELETE FROM jobs WHERE chat=? AND mode='contribute'", chat);
  }
  binding(user: number) {
    return this.one<Binding>('SELECT * FROM bindings WHERE user=?', user);
  }
  topic(room: Room) {
    return this.one<Target>('SELECT threadId,postId FROM topics WHERE chat=? AND topic=?', room.chat, room.topic);
  }
  opted(room: Room, user: number, mode: Mode | 'smart' | 'separate') {
    return !!this.one(
      'SELECT 1 FROM optins WHERE chat=? AND topic=? AND user=? AND mode=?',
      room.chat,
      room.topic,
      user,
      mode,
    );
  }

  anchor(room: Room, message: number) {
    return this.one<Anchor>(
      'SELECT threadId,postId,card FROM anchors WHERE chat=? AND topic=? AND message=?',
      room.chat,
      room.topic,
      message,
    );
  }

  remember(room: Room, message: number, target: Target, kind: 'source' | 'marked' | 'read', now: number) {
    this.run(
      'INSERT OR REPLACE INTO anchors VALUES(?,?,?,?,?,?,?)',
      room.chat,
      room.topic,
      message,
      target.threadId,
      target.postId,
      kind === 'marked' ? 1 : kind === 'read' ? -1 : 0,
      now,
    );
    this.run('INSERT OR REPLACE INTO sent VALUES(?,?,?,?)', room.chat, room.topic, target.postId, now);
  }

  enqueue(room: Room, reply: number | null, payload: Payload, now: number) {
    if (payload.kind === 'notice' && this.one('SELECT 1 FROM outgoing WHERE chat=? LIMIT 1 OFFSET 19', room.chat))
      return;
    this.run(
      'INSERT INTO outgoing(chat,topic,language,reply,payload,created,due) VALUES(?,?,?,?,?,?,?)',
      room.chat,
      room.topic,
      room.language ?? 'en',
      reply,
      JSON.stringify(payload),
      now,
      now,
    );
  }

  reset(chat: number, topic?: number) {
    for (const table of ['watches', 'topics', 'optins', 'jobs', 'outgoing', 'sent', 'anchors']) {
      if (topic === undefined) this.run(`DELETE FROM ${table} WHERE chat=?`, chat);
      else this.run(`DELETE FROM ${table} WHERE chat=? AND topic=?`, chat, topic);
    }
    if (topic === undefined) {
      this.run('DELETE FROM groups WHERE chat=?', chat);
      if (chat > 0) this.disconnect(chat);
    }
  }

  stopSync(room: Room, now: number) {
    this.atomic(() => {
      this.reset(room.chat, room.topic);
      this.enqueue(room, null, { kind: 'notice', text: messages(room.language).syncEnded }, now);
    });
  }

  stopWatch(watch: Watch, now: number) {
    if (watch.kind === 'thread' && this.topic(watch)?.threadId === watch.source) return this.stopSync(watch, now);
    this.atomic(() => {
      this.run('DELETE FROM watches WHERE id=?', watch.id);
      this.enqueue(
        watch,
        null,
        {
          kind: 'notice',
          text: messages(watch.language).zh
            ? `第 ${watch.id} 项订阅的来源或接收位置已不可用，已停止推送。`
            : `Subscription ${watch.id} stopped. Its source or destination is unavailable.`,
        },
        now,
      );
    });
  }

  // A revoked or expired grant can coexist with an unrelated pairing challenge.
  forgetBinding(user: number, grantId: string) {
    this.run('DELETE FROM bindings WHERE user=? AND grantId=?', user, grantId);
  }

  disconnect(user: number) {
    this.run('DELETE FROM pairing WHERE user=?', user);
    this.run('DELETE FROM bindings WHERE user=?', user);
  }

  cleanup(now: number) {
    this.run('DELETE FROM limits WHERE until<=?', now);
    this.run('DELETE FROM pairing WHERE expires<=?', now);
    this.run('DELETE FROM bindings WHERE expires<=?', now);
    this.run('DELETE FROM outgoing WHERE created<?', now - DAY);
    this.run('DELETE FROM anchors WHERE created<?', now - 90 * DAY);
    this.run('DELETE FROM sent WHERE created<?', now - 90 * DAY);
  }
}
