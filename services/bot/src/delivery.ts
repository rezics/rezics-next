import { messages } from './messages.ts';
import {
  activeGrant,
  GLOBAL,
  link,
  RemoteError,
  retryTime,
  type Candidate,
  type Card,
  type Deployment,
  type Kernel,
  type Room,
  type Telegram,
} from './model.ts';
import { Store, type Outgoing, type Payload, type Watch } from './store.ts';
import { digestDelay } from './subscriptions.ts';

function snippet(value: string, max: number) {
  const text = value.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim();
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
}

export class Delivery {
  constructor(
    private readonly state: Store,
    private readonly api: Kernel,
    private readonly tg: Telegram,
    private readonly deployment: Deployment,
  ) {}

  private kind(room: Room, card: Card) {
    const linked = this.state.topic(room);
    return card.discussion &&
      (room.chat > 0 || this.state.settings(room.chat)?.placeId === card.placeId) &&
      (!linked || linked.threadId === card.threadId)
      ? 'marked'
      : 'read';
  }

  private card(room: Room, card: Card, label: string, full = false) {
    const words = messages(room.language);
    const canReply = this.kind(room, card) === 'marked';
    const instructions = room.chat > 0 ? words.privateCard : words.groupCard;
    return [
      card.publishedByDelegate ? label + (words.zh ? ' · 由协作者发布' : ' · Via a delegate') : label,
      snippet(card.title, 160) || (words.zh ? '无标题讨论' : 'Untitled discussion'),
      `${card.author ? snippet(card.author, 70) + ' · ' : ''}${snippet(card.text, full ? 3000 : 900) || (words.zh ? '在 REZICS 查看原文。' : 'Open on REZICS to read.')}`,
      link(this.deployment.web, card, room.language),
      ...(canReply ? [instructions] : []),
    ].join('\n\n');
  }

  private async guest(target: { threadId: string; postId: string }) {
    try {
      return await this.api.read(target);
    } catch (error) {
      if (error instanceof RemoteError && [403, 404, 410].includes(error.status)) return null;
      throw error;
    }
  }

  private async send(room: Room, text: string, reply: number | null) {
    // Reserve before dispatch. A lost response can never cause a burst on restart.
    const now = Date.now();
    this.state.run(
      'INSERT OR REPLACE INTO limits VALUES(?,?,1)',
      `chat:${room.chat}`,
      now + (room.chat < 0 ? 3100 : 1100),
    );
    this.state.set('sendAfter', now + 50);
    return this.tg.send(room, text, reply);
  }

  private async pairingSummary(row: Outgoing, payload: Extract<Payload, { kind: 'binding' }>) {
    // A receipt can be queued across a disconnect or a change of author.
    if (row.chat <= 0) return null;
    const binding = this.state.binding(row.chat);
    if (!binding || binding.grantId !== payload.grantId) return null;
    const words = messages(row.language);
    const { accountId, grantId } = binding;
    const grant = await activeGrant(this.api, { accountId, grantId }, this.deployment.account).catch(
      (error: unknown) => {
        if (error instanceof RemoteError && !error.transient) return undefined;
        throw error;
      },
    );
    if (grant === undefined) return words.unavailable;
    if (!grant) {
      this.state.atomic(() => {
        this.state.forgetBinding(row.chat, binding.grantId);
        this.state.run(
          'UPDATE outgoing SET payload=? WHERE id=?',
          JSON.stringify({ kind: 'notice', text: words.stopped }),
          row.id,
        );
      });
      return words.stopped;
    }
    const place = grant.placeId === GLOBAL ? (words.zh ? '综合论坛' : 'Global') : grant.placeId;
    const actions = grant.actions.map((action) =>
      action === 'thread:create'
        ? words.zh
          ? '/thread 发起讨论'
          : '/thread start discussions'
        : words.zh
          ? '/reply 回复帖子'
          : '/reply reply to posts',
    );
    return [
      ...(payload.connected ? [words.paired] : []),
      words.zh ? `署名账号 ${grant.accountId}` : `Publishing as ${grant.accountId}`,
      words.zh ? `发布位置 ${place}` : `Place ${place}`,
      ...(grant.threadId ? [words.zh ? `仅限讨论 ${grant.threadId}` : `Only in thread ${grant.threadId}`] : []),
      actions.join(' · '),
      words.zh ? `授权到期时间 ${grant.expiresAt}` : `Grant expires ${grant.expiresAt}`,
      words.accountControls,
      `${this.deployment.web}/${row.language ?? 'en'}/settings#publishing`,
    ].join('\n\n');
  }

  private async direct(row: Outgoing, now: number) {
    const payload: Payload = JSON.parse(row.payload);
    const words = messages(row.language);
    let text: string | null = null;
    let card: Card | null = null;
    if (payload.kind === 'notice') text = payload.text;
    else if (payload.kind === 'binding') text = await this.pairingSummary(row, payload);
    else if (payload.kind === 'pair') {
      const pending = this.state.one<{ nonce: string }>(
        'SELECT nonce FROM pairing WHERE user=? AND topic=? AND key=? AND expires>?',
        row.chat,
        row.topic,
        payload.key,
        now,
      );
      if (pending && row.chat > 0)
        text = [
          words.zh
            ? `将你的 REZICS 账号绑定到 @${this.deployment.profile.username}`
            : `Pair @${this.deployment.profile.username} with your REZICS account`,
          words.pairReview,
          `${this.deployment.web}/${payload.language}/settings#publishing?bot=${this.deployment.account}&pairing=${pending.nonce}`,
          words.pairReturn,
        ].join('\n\n');
    } else {
      card = await this.guest(payload.target);
      text = card ? this.card(row, card, payload.label, payload.full) : words.hidden;
    }
    const id = text ? await this.send(row, text, row.reply) : null;
    this.state.atomic(() => {
      if (id && card) this.state.remember(row, id, card, this.kind(row, card), now);
      this.state.run('DELETE FROM outgoing WHERE id=?', row.id);
    });
  }

  private async subscription(watch: Watch, now: number) {
    if (this.state.topic(watch) && !(await this.tg.publicForum(watch.chat))) {
      this.state.stopSync(watch, now);
      return;
    }
    const words = messages(watch.language);
    const live = watch.schedule === 'live';
    const rows = this.state.all<Candidate>(
      'SELECT * FROM pending WHERE watch=? ORDER BY time,postId LIMIT ?',
      watch.id,
      live ? 1 : 5,
    );
    const unseen = rows.filter(
      (target) =>
        !this.state.one(
          'SELECT 1 FROM sent WHERE chat=? AND topic=? AND postId=?',
          watch.chat,
          watch.topic,
          target.postId,
        ),
    );
    const refreshed = await Promise.all(unseen.map((target) => this.guest(target)));
    const cards = refreshed.filter((card): card is Card => card !== null);
    const first = cards[0];
    let id: number | undefined;
    if (first && live) {
      const parent = first.parentId
        ? this.state.one<{ message: number }>(
            'SELECT message FROM anchors WHERE chat=? AND topic=? AND postId=? ORDER BY card DESC,message DESC LIMIT 1',
            watch.chat,
            watch.topic,
            first.parentId,
          )
        : null;
      id = await this.send(
        watch,
        this.card(watch, first, watch.kind === 'thread' ? words.newReply : words.newThread),
        parent?.message ?? null,
      );
    } else if (first) {
      const items = cards.map(
        (card) =>
          `${card.publishedByDelegate ? words.via : ''}${snippet(card.title, 90)}\n${snippet(card.text, 160)}\n${link(this.deployment.web, card, watch.language)}`,
      );
      id = await this.send(
        watch,
        [
          words.zh
            ? watch.schedule === 'weekly'
              ? 'REZICS 周报'
              : 'REZICS 日报'
            : `REZICS · ${watch.schedule} digest`,
          ...items,
        ].join('\n\n'),
        null,
      );
    }
    this.state.atomic(() => {
      if (id && first && live) this.state.remember(watch, id, first, this.kind(watch, first), now);
      for (const row of rows) {
        this.state.run('DELETE FROM pending WHERE watch=? AND postId=?', watch.id, row.postId);
        this.state.run('INSERT OR REPLACE INTO sent VALUES(?,?,?,?)', watch.chat, watch.topic, row.postId, now);
      }
      const more = this.state.one('SELECT 1 FROM pending WHERE watch=?', watch.id);
      this.state.run(
        'UPDATE watches SET deliveryFailures=0,deliver=0,digest=? WHERE id=?',
        more ? watch.digest : now + digestDelay(watch.schedule),
        watch.id,
      );
    });
  }

  async next(now: number) {
    if (Number(this.state.get('sendAfter') ?? 0) > now) return false;
    const direct = this.state.one<Outgoing>(
      `SELECT row.* FROM outgoing row
      LEFT JOIN limits l ON l.name='chat:'||row.chat
      WHERE row.due<=? AND coalesce(l.until,0)<=? ORDER BY row.due,row.id LIMIT 1`,
      now,
      now,
    );
    const watch = direct
      ? null
      : this.state.one<Watch>(
          `SELECT w.* FROM watches w
      LEFT JOIN limits l ON l.name='chat:'||w.chat
      WHERE w.cursor IS NULL AND w.deliver<=? AND w.digest<=? AND coalesce(l.until,0)<=?
        AND EXISTS(SELECT 1 FROM pending WHERE watch=w.id)
        AND NOT EXISTS(SELECT 1 FROM jobs WHERE chat=w.chat AND topic=w.topic AND body IS NOT NULL)
      ORDER BY w.digest,w.id LIMIT 1`,
          now,
          now,
          now,
        );
    if (!direct && !watch) return false;
    try {
      if (direct) await this.direct(direct, now);
      else if (watch) await this.subscription(watch, now);
    } catch (error) {
      if (!(error instanceof RemoteError)) throw error;
      const failures = direct?.failures ?? watch!.deliveryFailures;
      const due = retryTime(Date.now(), failures, error);
      if (error.service === 'Telegram' && error.status === 429) this.state.set('sendAfter', due);
      if (error.service === 'Telegram' && error.status === 403) {
        this.state.atomic(() => this.state.reset((direct ?? watch!).chat));
      } else if (direct) {
        if (error.transient && failures < 7)
          this.state.run('UPDATE outgoing SET failures=failures+1,due=? WHERE id=?', due, direct.id);
        else this.state.run('DELETE FROM outgoing WHERE id=?', direct.id);
      } else if (watch) {
        if (error.transient)
          this.state.run('UPDATE watches SET deliveryFailures=deliveryFailures+1,deliver=? WHERE id=?', due, watch.id);
        else this.state.stopWatch(watch, now);
      }
    }
    return true;
  }
}
