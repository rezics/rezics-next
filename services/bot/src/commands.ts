import { messages } from './messages.ts';
import { randomBytes } from 'node:crypto';
import type { PublishingAs } from '@rezics/client';
import {
  address,
  GLOBAL,
  locale,
  RemoteError,
  resourceId,
  validGrant,
  type Address,
  type Deployment,
  type Kernel,
  type Message,
  type Room,
  type Schedule,
  type Source,
  type Target,
  type Telegram,
  type Update,
} from './model.ts';
import { preparePublication, stopPlain } from './publishing.ts';
import { Store, type Anchor, type Draft, type Watch } from './store.ts';
import { follow } from './subscriptions.ts';

type Input = Room & {
  user: number;
  message: number;
  language: string;
  date: number;
  command: string;
  args: string;
  anchor: Anchor | null;
  replying: boolean;
  plain: boolean;
  addressed: boolean;
};
type Effect = () => void;
const ignore = () => {};

function parse(state: Store, bot: Deployment, msg: Message): Input | null {
  const { chat, from, text } = msg;
  if (
    !text ||
    !from ||
    from.is_bot ||
    msg.sender_chat ||
    msg.sender_business_bot ||
    msg.business_connection_id ||
    msg.forward_origin ||
    msg.is_automatic_forward ||
    msg.via_bot ||
    msg.external_reply ||
    chat.type === 'channel' ||
    (chat.type === 'private' && chat.id !== from.id) ||
    !Number.isSafeInteger(chat.id) ||
    !Number.isSafeInteger(from.id) ||
    from.id <= 0 ||
    !Number.isSafeInteger(msg.date) ||
    !Number.isSafeInteger(msg.message_id) ||
    msg.message_id <= 0
  )
    return null;
  const topic = msg.is_topic_message ? msg.message_thread_id : 0;
  if (topic === undefined || !Number.isSafeInteger(topic)) return null;
  const room = { chat: chat.id, topic };
  const reply = msg.reply_to_message;
  if (reply && reply.chat.id !== room.chat) return null;
  const command = text.match(/^\/([A-Za-z0-9_]{1,32})(?:@([A-Za-z0-9_]+))?(?:\s+([\s\S]*))?$/);
  if (command?.[2] && command[2].toLowerCase() !== bot.profile.username.toLowerCase()) return null;
  if (!command && text.trimStart().startsWith('/')) return null;
  const pair = !command && chat.type === 'private' && /^[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(text.trim());
  const plain =
    !msg.has_protected_content &&
    !chat.has_protected_content &&
    !msg.entities?.some((entity) => entity.type === 'spoiler' || entity.type === 'text_link');
  // Only a sole link to this installation is a share. Never treat it as
  // authored text in a topic, even when its sender opted into automatic sync.
  const share =
    !command &&
    plain &&
    text.trim().startsWith(bot.web + '/') &&
    (chat.type === 'private' || !!state.settings(chat.id)) &&
    !!address(bot.web, text.trim());
  if (!command && !pair && !share && (!plain || chat.type === 'private')) return null;
  const replying = !!reply && !(topic && reply.message_id === topic && reply.forum_topic_created);
  const anchor = replying && reply ? state.anchor(room, reply.message_id) : null;
  if (anchor?.card && reply?.from?.id !== bot.profile.id) return null;
  return {
    ...room,
    user: from.id,
    message: msg.message_id,
    date: msg.date,
    language: locale(from.language_code),
    command: pair ? 'connect' : share ? 'share' : (command?.[1]?.toLowerCase() ?? ''),
    args: command ? (command[3]?.trim() ?? '') : share ? text.trim() : text,
    plain,
    anchor,
    replying,
    addressed: !!command?.[2] || room.chat > 0 || !!anchor?.card,
  };
}

function help(name: string, language: string) {
  const words = messages(language);
  return [
    words.helpTitle,
    words.zh
      ? `请私聊 https://t.me/${name}?start=connect 绑定你的 REZICS 账号。不要把配对码发到群里。`
      : `Start privately at https://t.me/${name}?start=connect to publish under your REZICS account. Never paste a pairing code in a group.`,
    words.helpShare,
    words.helpPost,
    words.claim,
    words.helpPrivate,
    words.helpWatch,
    words.zh
      ? `群内命令可以带上 @${name}，例如 /share@${name} 链接。`
      : `In groups, address commands to @${name}, for example /share@${name} link.`,
  ].join('\n\n');
}

export class Commands {
  constructor(
    private readonly state: Store,
    private readonly api: Kernel,
    private readonly tg: Telegram,
    private readonly bot: Deployment,
  ) {}

  offset(now: number) {
    // Telegram can randomize the first ID after a week without updates.
    return now - Number(this.state.get('lastUpdate') ?? 0) > 6 * 86_400_000 ? 0 : Number(this.state.get('offset') ?? 0);
  }

  async accept(update: Update, now: number) {
    if (!Number.isSafeInteger(update.update_id) || update.update_id < this.offset(now)) return;
    let effect: Effect = ignore;
    const changed = update.my_chat_member;
    const msg = update.message;
    const previous = msg?.migrate_from_chat_id ?? (msg?.migrate_to_chat_id ? msg.chat.id : undefined);
    if (previous !== undefined && Number.isSafeInteger(previous) && previous < 0) {
      // A Telegram upgrade is a new destination. Either delivery of the
      // migration service message retires the previous room, without copying consent.
      effect = () => this.state.reset(previous);
    } else if (changed && ['kicked', 'left', 'restricted'].includes(changed.new_chat_member.status)) {
      effect = () => this.state.reset(changed.chat.id);
    } else if (update.message) {
      const input = parse(this.state, this.bot, update.message);
      if (input) {
        try {
          effect = await this.prepare(input, now);
        } catch (error) {
          if (!(error instanceof RemoteError)) throw error;
          effect = () => this.notice(input, messages(input.language).unavailable, now);
        }
      }
    }
    // No side effect runs twice when Telegram redelivers an acknowledged batch.
    // The only remote mutation in prepare is a claim with a durable session key.
    this.state.atomic(() => {
      effect();
      this.state.set('offset', update.update_id + 1);
      this.state.set('lastUpdate', now);
    });
  }

  private notice(input: Input, text: string, now: number) {
    this.state.enqueue(input, input.message, { kind: 'notice', text }, now);
  }

  private async prepare(input: Input, now: number): Promise<Effect> {
    const words = messages(input.language);
    const state = this.state;
    const { chat, topic, user, command, args, anchor } = input;
    const notice = (text: string) => () => this.notice(input, text, now);
    const binding = state.binding(user);
    const group = state.settings(chat);
    const admin = () => this.tg.admin(chat, user);
    const resolved = (): Address | null => (args ? address(this.bot.web, args) : anchor);
    const write = async (
      destination: Draft['destination'],
      text: string,
      mode: Draft['mode'] = 'command',
    ): Promise<Effect> => {
      if (!input.plain) return notice(words.plainOnly);
      const commit = await preparePublication(state, { ...input, destination, text, mode }, now, this.bot);
      return () => {
        const error = commit();
        if (
          error &&
          (mode === 'command' ||
            mode === 'relay' ||
            mode === 'contribute' ||
            !state.limited(`warn:${user}`, now, 60_000, 1))
        )
          this.notice(input, error, now);
      };
    };

    if (!command) {
      if (!group || !binding) return ignore;
      const bound = state.topic(input);
      if (bound && anchor && anchor.threadId !== bound.threadId) return ignore;
      if (anchor?.card === 1 && state.opted(input, user, 'card')) {
        return write({ threadId: anchor.threadId, postId: anchor.postId }, args, 'card');
      }
      if (!bound || !state.opted(input, user, 'topic')) return ignore;
      if (!input.replying) return write(bound, args, 'topic');
      if (!anchor || anchor.card || anchor.threadId !== bound.threadId) return ignore;
      return write({ threadId: anchor.threadId, postId: anchor.postId }, args, 'topic');
    }
    if (command === 'disconnect' && chat > 0)
      return () => {
        state.disconnect(user);
        this.notice(input, words.disconnected, now);
      };
    if (command === 'cancel')
      return () => {
        const count = state.run(
          'DELETE FROM jobs WHERE chat=? AND topic=? AND user=? AND body IS NULL',
          chat,
          topic,
          user,
        );
        this.notice(input, count ? words.cancelled : words.alreadySent, now);
      };
    if (command === 'leave' || (command === 'replies' && args === 'off'))
      return () => {
        stopPlain(state, input, user, 'card');
        if (command === 'leave') stopPlain(state, input, user, 'topic');
        this.notice(input, command === 'leave' ? words.left : words.cardOff, now);
      };
    if (command === 'merge' && args === 'off' && binding) {
      return () => {
        state.run("DELETE FROM optins WHERE chat=? AND topic=? AND user=? AND mode='smart'", chat, topic, user);
        state.run("INSERT OR IGNORE INTO optins VALUES(?,?,?,'separate')", chat, topic, user);
        this.notice(input, words.mergeOff, now);
      };
    }
    // A busy group cannot rate-limit an admin out of withdrawing consent.
    const withdrawing =
      (command === 'topic' && args === 'off') ||
      (command === 'settings' && (args === 'off' || args === 'relay off' || args === 'contributions off'));
    if (
      !withdrawing &&
      (state.limited(`commands:${user}`, now, 60_000, 24) || state.limited(`commands-in:${chat}`, now, 60_000, 35))
    )
      return ignore;
    if (command === 'claim' || (command === 'start' && args === 'claim')) {
      if (chat < 0)
        return notice(
          (words.zh ? '私聊认领帖子 ' : 'Review your posts privately at ') +
            'https://t.me/' +
            this.bot.profile.username +
            '?start=claim',
        );
      return notice(words.claim + '\n' + this.bot.web + '/' + input.language + '/external-identities');
    }
    if ((command === 'start' && args !== 'connect') || command === 'help')
      return notice(help(this.bot.profile.username, input.language));
    if (command === 'connect' || command === 'disconnect' || command === 'start') {
      if (chat < 0)
        return () =>
          state.enqueue(
            input,
            null,
            {
              kind: 'notice',
              text: words.zh
                ? `请私聊 https://t.me/${this.bot.profile.username}?start=connect 管理绑定。不要分享配对码。`
                : `Manage your connection privately at https://t.me/${this.bot.profile.username}?start=connect. Keep your code private.`,
            },
            now,
          );
      return this.connect(input, now);
    }

    if (command === 'merge') {
      if (!binding) return notice(words.pairFirst);
      if (chat < 0 && !group?.merge) return notice(words.noMerge);
      const model = this.bot.mergeModel;
      if (args !== 'on' && !(model && args === 'smart on')) {
        const current = state.opted(input, user, 'separate')
          ? 'off'
          : state.opted(input, user, 'smart')
            ? 'smart'
            : 'on';
        return notice(
          [
            words.mergeStatus +
              (words.zh ? { off: '已关闭', smart: '本地模型判断', on: '按时间合并' }[current] : current) +
              words.mergeInstructions,
            ...(model ? [words.mergeExplain + model.name + words.mergePrivacy] : []),
          ].join('\n\n'),
        );
      }
      return () => {
        state.run(
          "DELETE FROM optins WHERE chat=? AND topic=? AND user=? AND mode IN ('smart','separate')",
          chat,
          topic,
          user,
        );
        if (args === 'smart on') state.run("INSERT INTO optins VALUES(?,?,?,'smart')", chat, topic, user);
        this.notice(input, args === 'smart on' ? words.modelOn : words.modelOff, now);
      };
    }
    if (command === 'settings') {
      if (chat > 0) {
        if (!binding) return notice(words.connectHint);
        return () =>
          state.enqueue(input, input.message, { kind: 'binding', grantId: binding.grantId, connected: false }, now);
      }
      if (!args)
        return notice(
          [
            group
              ? words.zh
                ? `本群已开启公开发布。位置 ${group.placeId === GLOBAL ? '综合论坛' : group.placeId}，自动跟帖${group.follow ? '已开' : '已关'}，短消息合并${group.merge ? '已开' : '已关'}。`
                : `Public publishing is on here for ${group.placeId === GLOBAL ? 'Global' : group.placeId}. Automatic follows ${group.follow ? 'on' : 'off'}. Short merges ${group.merge ? 'on' : 'off'}.`
              : words.readOnly,
            words.adminHint,
            ...(this.bot.relayChat === chat ? [group?.relay ? words.relayOn : words.relayHint] : []),
            ...(this.bot.contributionChats?.has(chat)
              ? [state.contributions(chat) ? words.contributionHint : words.contributionOff]
              : []),
            words.topicHint,
          ].join('\n\n'),
        );
      if (!(await admin())) return notice(words.groupOnly);
      if (args === 'off')
        return () => {
          state.reset(chat);
          this.notice(input, words.disabled, now);
        };
      if (args === 'id')
        return notice(
          words.zh
            ? `本群的 Telegram ID 为 ${chat}。请仅提供给本机器人的运营者。`
            : `Telegram group ID ${chat}. Share it only with your deployment operator.`,
        );
      if (args === 'contributions on' || args === 'contributions off') {
        if (!group || !this.bot.contributionChats?.has(chat)) return notice(words.contributionOff);
        return () => {
          const enabled = args === 'contributions on';
          if (enabled) state.run('INSERT OR IGNORE INTO contribution_groups(chat) VALUES(?)', chat);
          else state.stopContributions(chat);
          this.notice(input, enabled ? words.contributionHint : words.contributionOff, now);
        };
      }
      if (args === 'relay on' || args === 'relay off') {
        if (!group || this.bot.relayChat !== chat) return notice(words.relayDenied);
        const enable = args === 'relay on';
        return () => {
          state.run('UPDATE groups SET relay=? WHERE chat=?', enable ? 1 : 0, chat);
          if (!enable) state.run("DELETE FROM jobs WHERE chat=? AND mode='relay'", chat);
          this.notice(input, enable ? words.relayReady : words.relayDisabled, now);
        };
      }
      const setting = args.match(/^(follow|merge) (on|off)$/);
      if (setting && group)
        return () => {
          state.run(`UPDATE groups SET ${setting[1]}=? WHERE chat=?`, setting[2] === 'on' ? 1 : 0, chat);
          this.notice(
            input,
            words.zh
              ? `已保存群设置 · ${setting[1]} ${setting[2]}`
              : `Group setting saved · ${setting[1]} ${setting[2]}.`,
            now,
          );
        };
      const place = args.match(/^on (\S+)$/)?.[1];
      const id = place === 'global' ? GLOBAL : place;
      if (!resourceId(id)) return notice(words.pickPlace);
      if (group && group.placeId !== id) return notice(words.changePlace);
      await this.api.page({ kind: 'place', id });
      return () => {
        state.run('INSERT OR IGNORE INTO groups(chat,placeId) VALUES(?,?)', chat, id);
        this.notice(input, words.enabled, now);
      };
    }

    if (command === 'topic') {
      if (!group || !topic || topic === 1 || !(await admin())) return notice(words.needTopic);
      if (args === 'off')
        return () => {
          state.reset(chat, topic);
          this.notice(input, words.topicOff, now);
        };
      if (state.topic(input)) return notice(words.topicReplace);
      const target = resolved();
      if (!target) return notice(words.missing);
      if (!(await this.tg.publicForum(chat))) return notice(words.publicTopic);
      if (!this.bot.profile.can_read_all_group_messages && !(await this.tg.admin(chat, this.bot.profile.id))) {
        return notice(words.privacy);
      }
      const card = await this.api.read(target);
      if (!card.discussion || card.placeId !== group.placeId) return notice(words.pickThread);
      return () => {
        if (!follow(state, input, { kind: 'thread', id: card.threadId }, now, 'live'))
          return this.notice(input, words.dropFirst, now);
        state.run('INSERT INTO topics VALUES(?,?,?,?)', chat, topic, card.threadId, card.postId);
        state.enqueue(
          input,
          input.message,
          {
            kind: 'card',
            target: { threadId: card.threadId, postId: card.postId },
            label: words.linked,
          },
          now,
        );
      };
    }
    if (command === 'join' || command === 'replies') {
      if (!group || !binding || !binding.actions.includes('post:create') || binding.placeId !== group.placeId)
        return notice(words.pairReplies);
      const target = state.topic(input);
      if (
        command === 'join' &&
        (!target || (binding.threadId && binding.threadId !== target.threadId) || !(await this.tg.publicForum(chat)))
      )
        return notice(words.joinScope);
      if (command === 'join' && args !== 'public')
        return notice(
          words.zh
            ? `发送 /join@${this.bot.profile.username} public 后，你的普通文本和对指定卡片的回复将以你的 REZICS 账号公开发布。用 /leave 停止。`
            : `To publish your own plain text and marked card replies publicly under your REZICS account here, send /join@${this.bot.profile.username} public. Use /leave to stop.`,
        );
      if (command === 'replies' && args !== 'on') return notice(words.cardConsent);
      return () => {
        state.run("INSERT OR IGNORE INTO optins VALUES(?,?,?,'card')", chat, topic, user);
        if (command === 'join') state.run("INSERT OR IGNORE INTO optins VALUES(?,?,?,'topic')", chat, topic, user);
        this.notice(input, command === 'join' ? words.joined : words.cardOn, now);
      };
    }

    if (command === 'contribute') {
      if (!group || !this.bot.contributionChats?.has(chat) || !state.contributions(chat))
        return notice(words.contributionOff);
      const content = args.match(/^public\s+([\s\S]+)$/)?.[1]?.trim();
      if (!content) return notice(words.contributionHint);
      if (input.replying)
        return anchor?.card === 1
          ? write({ threadId: anchor.threadId, postId: anchor.postId }, content, 'contribute')
          : notice(words.contributionHint);
      const split = content.search(/[|\n]/);
      const title = content.slice(0, split).trim();
      const text = content.slice(split + 1).trim();
      if (split <= 0 || !title || title.length > 1024 || !text) return notice(words.contributionHint);
      return write({ title }, text, 'contribute');
    }
    if (command === 'relay') {
      if (!group?.relay || this.bot.relayChat !== chat) return notice(words.relayOff);
      if (input.replying) {
        if (anchor?.card !== 1 || !args) return notice(words.relayReply);
        return write({ threadId: anchor.threadId, postId: anchor.postId }, args, 'relay');
      }
    }
    if (command === 'thread' || command === 'relay') {
      const split = args.search(/[|\n]/);
      if (command === 'relay' && split < 0)
        return notice(
          words.zh
            ? '用 /relay 标题 | 正文 以机器人名义公开发帖。'
            : 'Use /relay Title | Text to publish publicly as the bot.',
        );
      const title = split < 0 ? args : args.slice(0, split).trim();
      const body = split < 0 ? args : args.slice(split + 1).trim();
      if (!title || title.length > 1024 || !body)
        return notice(
          words.zh
            ? `请用 /${command} 标题 | 正文。标题最多 1,024 个字符。`
            : `Use /${command} Title | Text. The title can have at most 1,024 characters.`,
        );
      return write({ title }, body, command === 'relay' ? 'relay' : 'command');
    }
    if (command === 'post') {
      const topicTarget = state.topic(input);
      if (!topicTarget || !args || input.replying) return notice(words.postHint);
      return write(topicTarget, args);
    }
    if (command === 'reply') {
      if (input.replying) {
        if (!anchor || !args) return notice(words.replyHint);
        return write({ threadId: anchor.threadId, postId: anchor.postId }, args);
      }
      const parts = args.match(/^(\S+)\s+([\s\S]+)$/);
      const target = parts && address(this.bot.web, parts[1]!);
      if (!target || !parts?.[2]) return notice(words.replyLink);
      const { threadId, postId } = await this.api.read(target);
      return write({ threadId, postId }, parts[2]);
    }
    if (command === 'share' || command === 'read' || command === 'parent') {
      const target = resolved();
      if (!target) return notice(words.missing);
      const card = await this.api.read(target);
      if (command === 'parent' && !card.parentId)
        return notice(words.zh ? '该帖没有上一层回复。' : 'This Post has no direct parent.');
      const selected: Target = { threadId: card.threadId, postId: command === 'parent' ? card.parentId! : card.postId };
      return () => {
        if (command === 'share') state.remember(input, input.message, selected, 'source', now);
        const following =
          command === 'share' &&
          (chat > 0 || (group?.follow && card.placeId === group.placeId)) &&
          follow(state, input, { kind: 'thread', id: card.threadId }, now);
        const label = following
          ? words.following
          : command === 'parent'
            ? words.zh
              ? '上层帖子'
              : 'Parent Post'
            : 'REZICS';
        state.enqueue(input, input.message, { kind: 'card', target: selected, label, full: command !== 'share' }, now);
      };
    }
    if (command === 'subscriptions') {
      const watches = state.all<Watch>('SELECT * FROM watches WHERE chat=? AND topic=? ORDER BY id', chat, topic);
      const lines = watches.map((w) => {
        if (!words.zh) return `${w.id} · ${w.schedule} · ${w.kind} ${w.source}`;
        const source = { subject: '条目', place: '发布位置', thread: '讨论' }[w.kind];
        return `${w.id} · ${words.cadence[w.schedule]} · ${source} ${w.source === GLOBAL ? '综合论坛' : w.source}`;
      });
      return notice([...(lines.length ? lines : [words.noSubs]), words.watchHint].join('\n'));
    }
    if (command === 'watch' || command === 'unwatch' || command === 'digest') {
      if (chat < 0 && !(await admin())) return notice(words.groupOnly);
      if (command === 'unwatch') {
        if (!/^[1-9]\d{0,14}$/.test(args)) return notice(words.selectSub);
        const watch = state.one<Watch>(
          'SELECT * FROM watches WHERE id=? AND chat=? AND topic=?',
          Number(args),
          chat,
          topic,
        );
        if (!watch) return notice(words.selectSub);
        if (watch.kind === 'thread' && state.topic(input)?.threadId === watch.source) return notice(words.topicEnd);
        return () => {
          state.run('DELETE FROM watches WHERE id=?', watch.id);
          this.notice(input, words.unwatched, now);
        };
      }
      if (command === 'digest')
        return () => {
          const changed = state.run(
            "UPDATE watches SET poll=?,digest=? WHERE chat=? AND topic=? AND schedule!='live'",
            now,
            now,
            chat,
            topic,
          );
          this.notice(input, changed ? words.checking : words.digestHint, now);
        };
      const tokens = args.trim().split(/\s+/);
      const schedule: Schedule = tokens.at(-1) === 'weekly' ? 'weekly' : tokens.at(-1) === 'daily' ? 'daily' : 'live';
      if (tokens.at(-1) === schedule) tokens.pop();
      const raw = tokens.join(' ');
      const scoped = raw.match(/^(place|subject):(\S+)$/);
      let source: Source;
      if (scoped) {
        const id = scoped[1] === 'place' && scoped[2] === 'global' ? GLOBAL : scoped[2];
        if (!resourceId(id)) return notice(words.sources);
        source = { kind: scoped[1] === 'place' ? 'place' : 'subject', id };
      } else {
        const target = raw ? address(this.bot.web, raw) : anchor;
        if (!target) return notice(words.missing);
        source = { kind: 'thread', id: (await this.api.read(target)).threadId };
      }
      if (schedule !== 'live' && source.kind === 'thread' && state.topic(input)?.threadId === source.id)
        return notice(words.topicLive);
      await this.api.page(source);
      return () => {
        const ok = follow(state, input, source, now, schedule);
        this.notice(
          input,
          ok
            ? words.zh
              ? `已订阅新${source.kind === 'thread' ? '回复' : '讨论'} · ${words.cadence[schedule]}。用 /subscriptions 管理。`
              : `Following new ${source.kind === 'thread' ? 'replies' : 'discussions'} · ${schedule}. Manage with /subscriptions.`
            : words.subLimit,
          now,
        );
      };
    }
    return input.addressed ? notice(words.unknown) : ignore;
  }

  private async connect(input: Input, now: number): Promise<Effect> {
    const { user, topic } = input;
    const words = messages(input.language);
    const state = this.state;
    const value = input.command === 'start' ? '' : input.args.trim();
    if (!value)
      return () => {
        const key = crypto.randomUUID();
        state.run(
          'INSERT OR REPLACE INTO pairing VALUES(?,?,?,?,?)',
          user,
          topic,
          randomBytes(32).toString('base64url'),
          key,
          now + 15 * 60_000,
        );
        state.enqueue(input, input.message, { kind: 'pair', language: input.language, key }, now);
      };
    const pending = state.one<{ nonce: string; key: string; expires: number }>(
      'SELECT * FROM pairing WHERE user=? AND topic=? AND expires>?',
      user,
      topic,
      now,
    );
    const [accountId, grantId, ...rest] = value.split('.');
    if (!pending || !resourceId(accountId) || !resourceId(grantId) || rest.length) {
      return () => this.notice(input, words.restartPair, now);
    }
    const as: PublishingAs = { accountId, grantId };
    const grant = await this.api.claim(as, pending.nonce, pending.key);
    if (!validGrant(grant, as, this.bot.account, Date.now()) || Date.now() >= pending.expires) {
      return () => this.notice(input, words.grantFailed, now);
    }
    return () => {
      state.disconnect(user);
      state.run(
        'INSERT INTO bindings VALUES(?,?,?,?,?,?,?)',
        user,
        accountId,
        grantId,
        grant.placeId,
        grant.threadId ?? null,
        Date.parse(grant.expiresAt),
        grant.actions.join(' '),
      );
      state.enqueue(input, input.message, { kind: 'binding', grantId, connected: true }, now);
    };
  }
}
