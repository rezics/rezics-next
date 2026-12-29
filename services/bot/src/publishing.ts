import { messages } from './messages.ts';
import type { PublishingAs } from '@rezics/client';
import { fromPlainText, type DocumentSnapshot } from '@rezics/document';
import {
  RemoteError,
  retryTime,
  activeGrant,
  type Deployment,
  type Destination,
  type Kernel,
  type Room,
  type Telegram,
} from './model.ts';
import { Store, type Draft, type Job, type Mode } from './store.ts';
import { follow } from './subscriptions.ts';

export function stopPlain(state: Store, room: Room, user: number, mode: Mode) {
  state.run('DELETE FROM optins WHERE chat=? AND topic=? AND user=? AND mode=?', room.chat, room.topic, user, mode);
  state.run('DELETE FROM jobs WHERE chat=? AND topic=? AND user=? AND mode=?', room.chat, room.topic, user, mode);
}

// Called only for an addressed command, a consented card reply or an opted-in public topic.
export async function preparePublication(
  state: Store,
  draft: Draft,
  now: number,
  deployment: Deployment,
): Promise<() => string | null> {
  const { chat, topic, user, message, mode, text, date } = draft;
  const words = messages(draft.language);
  const group = state.settings(chat);
  if (chat < 0 && !group) return () => words.groupOff;
  const opening = 'title' in draft.destination;
  let accountId: string;
  let grantId: string | null;
  let placeId: string;
  if (mode === 'contribute') {
    if (chat >= 0 || !group || !deployment.contributionChats?.has(chat) || !state.contributions(chat))
      return () => words.contributionOff;
    accountId = deployment.account;
    grantId = null;
    placeId = group.placeId;
  } else if (mode === 'relay') {
    if (chat >= 0 || !group?.relay || deployment.relayChat !== chat) return () => words.groupRelayOff;
    accountId = deployment.account;
    grantId = null;
    placeId = group.placeId;
  } else {
    const binding = state.binding(user);
    if (!binding || binding.expires <= now) return () => words.needsBinding;
    if (group && group.placeId !== binding.placeId) return () => words.wrongPlace;
    if (
      !binding.actions.split(' ').includes(opening ? 'thread:create' : 'post:create') ||
      (binding.threadId && (!('threadId' in draft.destination) || binding.threadId !== draft.destination.threadId))
    ) {
      return () => words.wrongScope;
    }
    ({ accountId, grantId, placeId } = binding);
  }
  if (now - date * 1000 > 15 * 60_000) return () => words.tooOld;
  const authored = 'title' in draft.destination ? draft.destination.title + '\n' + text : text;
  if (
    !text.trim() ||
    text.length > 4096 ||
    /#publishing\?|[\da-f-]{36}\.[\da-f-]{36}|t\.me\/(?:c|joinchat)\/|t\.me\/\+/i.test(authored)
  ) {
    return () => words.codes;
  }
  const destination = JSON.stringify(draft.destination);
  const merge =
    mode !== 'relay' &&
    mode !== 'contribute' &&
    !opening &&
    group?.merge !== 0 &&
    text.length <= 280 &&
    !state.opted(draft, user, 'separate');
  // A gap in Telegram message IDs can hide another speaker in privacy mode.
  // This loop is the store's only writer. No database transaction spans inference.
  const candidate = merge
    ? state.one<{ key: string; text: string }>(
        `SELECT key,text FROM jobs
      WHERE chat=? AND topic=? AND user=? AND mode=? AND grantId=? AND destination=?
      AND last=? AND last-first<5 AND firstDate>=? AND lastDate<=? AND due>? AND body IS NULL AND failures=0
      AND length(text)+length(?)<1400 LIMIT 1`,
        chat,
        topic,
        user,
        mode,
        grantId,
        destination,
        message - 1,
        date - 8,
        date,
        now,
        text,
      )
    : null;
  const join =
    candidate &&
    (!state.opted(draft, user, 'smart') ||
      (deployment.mergeModel &&
        !state.limited('smart-merge', now, 60_000, 20) &&
        (await deployment.mergeModel.join(candidate.text, text))));
  return () => {
    if (
      candidate &&
      join &&
      state.run(
        `UPDATE jobs SET text=text || char(10) || ?, last=?, lastDate=?
      WHERE key=? AND last=? AND body IS NULL AND failures=0`,
        text,
        message,
        date,
        candidate.key,
        message - 1,
      )
    )
      return null;
    if (state.limited(`write:${user}`, now, 60_000, 10) || state.limited(`publish:${chat}`, now, 60_000, 16)) {
      return words.limited;
    }
    state.run(
      `INSERT INTO jobs(key,chat,topic,language,user,mode,accountId,grantId,placeId,destination,text,first,last,firstDate,lastDate,created,due)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      crypto.randomUUID(),
      chat,
      topic,
      draft.language ?? 'en',
      user,
      mode,
      accountId,
      grantId,
      placeId,
      destination,
      mode === 'relay' ? words.relaySource + text : text,
      message,
      message,
      date,
      date,
      now,
      merge ? now + 8_000 : now,
    );
    return null;
  };
}

export class Publisher {
  constructor(
    private readonly state: Store,
    private readonly api: Kernel,
    private readonly tg: Telegram,
    private readonly deployment: Deployment,
  ) {}

  private fail(job: Job, text: string) {
    this.state.atomic(() => {
      this.state.run('DELETE FROM jobs WHERE key=?', job.key);
      this.state.enqueue(job, job.first, { kind: 'notice', text }, Date.now());
    });
  }

  async next(now: number) {
    const state = this.state;
    const job = state.one<Job>('SELECT * FROM jobs WHERE due<=? ORDER BY due,rowid LIMIT 1', now);
    if (!job) return false;
    const words = messages(job.language);
    const destination: Destination = JSON.parse(job.destination);
    const binding = state.binding(job.user);
    const settings = state.settings(job.chat);
    const publishingAs: PublishingAs | null = job.grantId ? { accountId: job.accountId, grantId: job.grantId } : null;
    const allowed =
      job.mode === 'contribute'
        ? job.grantId === null &&
          job.chat < 0 &&
          job.accountId === this.deployment.account &&
          this.deployment.contributionChats?.has(job.chat) &&
          state.contributions(job.chat)
        : job.mode === 'relay'
          ? job.grantId === null &&
            job.chat < 0 &&
            job.chat === this.deployment.relayChat &&
            job.accountId === this.deployment.account &&
            settings?.relay === 1
          : publishingAs &&
            binding &&
            binding.grantId === job.grantId &&
            binding.accountId === job.accountId &&
            binding.expires > now &&
            (job.mode === 'command' || state.opted(job, job.user, job.mode));
    try {
      if (now - job.created > 30 * 60_000 || !allowed || (job.chat < 0 && settings?.placeId !== job.placeId)) {
        this.fail(job, words.expired);
        return true;
      }
      const linked = state.topic(job);
      if (
        (job.mode === 'topic' || job.mode === 'card') &&
        ((job.mode === 'topic' && !linked) ||
          (linked &&
            (!('threadId' in destination) ||
              linked.threadId !== destination.threadId ||
              !(await this.tg.publicForum(job.chat)))))
      ) {
        state.stopSync(job, now);
        return true;
      }
      const opening = 'title' in destination;
      if (publishingAs) {
        const grant = await activeGrant(this.api, publishingAs, this.deployment.account);
        if (
          !grant ||
          grant.placeId !== job.placeId ||
          !grant.actions.includes(opening ? 'thread:create' : 'post:create') ||
          (grant.threadId && (opening || grant.threadId !== destination.threadId))
        ) {
          state.atomic(() => {
            state.forgetBinding(job.user, publishingAs.grantId);
            state.enqueue(job, job.first, { kind: 'notice', text: words.stopped }, now);
          });
          return true;
        }
      }
      if (opening) {
        await this.api.page({ kind: 'place', id: job.placeId });
      } else {
        const parent = await this.api.read(destination);
        if (!parent.discussion || parent.placeId !== job.placeId) {
          this.fail(job, words.parentUnavailable);
          return true;
        }
      }
      // fromPlainText allocates paragraph IDs. Save the actual first wire snapshot before any POST.
      const body: DocumentSnapshot = job.body ? JSON.parse(job.body) : fromPlainText(job.text!);
      if (!job.body) state.run('UPDATE jobs SET text=NULL,body=? WHERE key=?', JSON.stringify(body), job.key);
      const target = await this.api.publish({
        key: job.key,
        body,
        placeId: job.placeId,
        destination,
        ...(publishingAs
          ? { publishingAs }
          : {
              relayAccountId: this.deployment.account,
              ...(job.mode === 'contribute'
                ? { externalContribution: { provider: 'telegram' as const, userId: String(job.user) } }
                : {}),
            }),
      });
      state.atomic(() => {
        for (let message = job.first; message <= job.last; message++)
          state.remember(job, message, target, 'source', now);
        state.run('DELETE FROM jobs WHERE key=?', job.key);
        const watching =
          (job.chat > 0 || settings?.follow) &&
          follow(state, job, { kind: 'thread', id: target.threadId }, job.created);
        const count = job.last - job.first + 1;
        const label =
          job.mode === 'contribute'
            ? words.contributed
            : words.zh
              ? `${publishingAs ? '已公开发布' : words.relayPublished}${count > 1 ? ` · 已合并 ${count} 条消息` : ''}${watching ? ' · 已订阅后续回复' : ''}`
              : `${publishingAs ? 'Published' : words.relayPublished}${count > 1 ? ` · ${count} messages combined` : ''}${watching ? ' · following replies' : ''}`;
        state.enqueue(job, job.first, { kind: 'card', target, label }, now);
      });
    } catch (error) {
      if (!(error instanceof RemoteError)) throw error;
      const due = retryTime(Date.now(), job.failures, error);
      if (error.transient && job.failures < 7 && due - job.created <= 30 * 60_000) {
        state.run('UPDATE jobs SET failures=failures+1,due=? WHERE key=?', due, job.key);
      } else {
        this.fail(job, error.transient || job.body ? words.uncertain : words.noAccess);
      }
    }
    return true;
  }
}
