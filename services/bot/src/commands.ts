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
const missing = 'Reply to a REZICS card or supply an exact REZICS Thread or Post link.';
const groupOnly = 'A current, identifiable Telegram group admin must make this change.';
const unavailable = 'This request could not be confirmed. Check public access and your permissions, then try again.';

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

function help(name: string) {
  return [
    'REZICS · Public discussions',
    `Start privately at https://t.me/${name}?start=connect to publish under your REZICS account. Never paste a pairing code in a group.`,
    'Paste a REZICS link by itself, or use /share link when privacy mode is on. Reply to a card with /read or /parent.',
    '/thread Title | Text starts a public discussion. Reply to a card with /reply Text to publish under that exact Post. Short replies may combine for eight seconds. /merge controls this for you. /cancel stops pending messages here.',
    'Ordinary chat stays here unless you opt in. /replies on publishes plain replies to marked cards. /join reviews automatic publishing in a linked public topic. /leave stops both here.',
    '/watch link daily follows replies. Use /subscriptions, /digest and /unwatch number to manage delivery. See /settings for group controls.',
    `In groups, address commands to @${name}, for example /share@${name} link.`,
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
          effect = () => this.notice(input, unavailable, now);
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
      if (!input.plain) return notice('Send unprotected plain text without spoilers or hidden links.');
      const commit = await preparePublication(state, { ...input, destination, text, mode }, now, this.bot);
      return () => {
        const error = commit();
        if (error && (mode === 'command' || mode === 'relay' || !state.limited(`warn:${user}`, now, 60_000, 1)))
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
        this.notice(
          input,
          'Disconnected. Pending publications and opt-ins removed. Revoke the bot’s grant in REZICS Settings to withdraw its authority.',
          now,
        );
      };
    if (command === 'cancel')
      return () => {
        const count = state.run(
          'DELETE FROM jobs WHERE chat=? AND topic=? AND user=? AND body IS NULL',
          chat,
          topic,
          user,
        );
        this.notice(
          input,
          count
            ? 'Pending messages canceled.'
            : 'No unsent messages. A publication already attempted may appear on REZICS.',
          now,
        );
      };
    if (command === 'leave' || (command === 'replies' && args === 'off'))
      return () => {
        stopPlain(state, input, user, 'card');
        if (command === 'leave') stopPlain(state, input, user, 'topic');
        this.notice(
          input,
          command === 'leave' ? 'Automatic publishing is off for you here.' : 'Plain card replies stay here.',
          now,
        );
      };
    if (command === 'merge' && args === 'off' && binding) {
      return () => {
        state.run("DELETE FROM optins WHERE chat=? AND topic=? AND user=? AND mode='smart'", chat, topic, user);
        state.run("INSERT OR IGNORE INTO optins VALUES(?,?,?,'separate')", chat, topic, user);
        this.notice(input, 'Your future short replies here will stay separate. Model review is off.', now);
      };
    }
    // A busy group cannot rate-limit an admin out of withdrawing consent.
    const withdrawing =
      (command === 'topic' && args === 'off') || (command === 'settings' && (args === 'off' || args === 'relay off'));
    if (
      !withdrawing &&
      (state.limited(`commands:${user}`, now, 60_000, 24) || state.limited(`commands-in:${chat}`, now, 60_000, 35))
    )
      return ignore;
    if ((command === 'start' && args !== 'connect') || command === 'help')
      return notice(help(this.bot.profile.username));
    if (command === 'connect' || command === 'disconnect' || command === 'start') {
      if (chat < 0)
        return () =>
          state.enqueue(
            input,
            null,
            {
              kind: 'notice',
              text: `Manage your connection privately at https://t.me/${this.bot.profile.username}?start=connect. Keep your code private.`,
            },
            now,
          );
      return this.connect(input, now);
    }

    if (command === 'merge') {
      if (!binding) return notice('Pair your account with /connect in private first.');
      if (chat < 0 && !group?.merge) return notice('Short-message merging is off for this group.');
      const model = this.bot.mergeModel;
      if (args !== 'on' && !(model && args === 'smart on')) {
        const current = state.opted(input, user, 'separate')
          ? 'off'
          : state.opted(input, user, 'smart')
            ? 'smart'
            : 'on';
        return notice(
          [
            'Short replies here · ' +
              current +
              '. /merge on combines consecutive replies for eight seconds. /merge off keeps them separate.',
            ...(model
              ? [
                  'With /merge smart on, the operator’s local model (' +
                    model.name +
                    ') sees the text of your eligible short replies here. It can keep different thoughts separate. It cannot rewrite your words.',
                ]
              : []),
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
        this.notice(
          input,
          args === 'smart on'
            ? 'Local model review is on for your short replies here. /merge off stops it.'
            : 'Short replies combine for eight seconds. Model review is off.',
          now,
        );
      };
    }
    if (command === 'settings') {
      if (chat > 0)
        return notice(
          binding
            ? `Paired for ${binding.actions}. Place ${binding.placeId}${binding.threadId ? ' · Thread ' + binding.threadId : ''}. Grant expires ${new Date(binding.expires).toISOString()}. /disconnect removes this pairing.`
            : 'Use /connect to pair your REZICS account. /help lists public commands.',
        );
      if (!args)
        return notice(
          [
            group
              ? `Public publishing is on here for ${group.placeId === GLOBAL ? 'Global' : group.placeId}. Automatic follows ${group.follow ? 'on' : 'off'}. Short merges ${group.merge ? 'on' : 'off'}.`
              : 'Publishing is off. Guests can still read public Posts.',
            'Admins can use /settings on global or /settings on PLACE_ID. This enables publishing and follows shared discussions. /settings follow off stops new automatic subscriptions. /settings merge off keeps short posts separate. /settings off removes this group’s settings, subscriptions and queue.',
            ...(this.bot.relayChat === chat
              ? [
                  group?.relay
                    ? 'Group relay is on. /relay Title | Text starts a public Thread as this group’s bot. Reply to a REZICS card with /relay Text to publish as the bot. /settings relay off stops it.'
                    : 'Group relay is off. An admin can use /settings relay on to let any group member explicitly publish publicly as the bot.',
                ]
              : []),
            'Use /topic LINK inside a public forum topic to enable opt-in sync. /topic off clears the topic. Each member chooses /join or /leave.',
          ].join('\n\n'),
        );
      if (!(await admin())) return notice(groupOnly);
      if (args === 'off')
        return () => {
          state.reset(chat);
          this.notice(input, 'Publishing, subscriptions and automatic sync are off for this group.', now);
        };
      if (args === 'id') return notice(`Telegram group ID ${chat}. Share it only with your deployment operator.`);
      if (args === 'relay on' || args === 'relay off') {
        if (!group || this.bot.relayChat !== chat)
          return notice(
            'Relay requires group publishing and a dedicated bot configured for this group by its operator.',
          );
        const enable = args === 'relay on';
        return () => {
          state.run('UPDATE groups SET relay=? WHERE chat=?', enable ? 1 : 0, chat);
          if (!enable) state.run("DELETE FROM jobs WHERE chat=? AND mode='relay'", chat);
          this.notice(
            input,
            enable
              ? 'Group relay enabled. /relay Title | Text starts a public discussion as the bot. Reply with /relay Text to a REZICS card. Any member can use it. /thread and /reply still require personal grants.'
              : 'Group relay disabled. Its pending publications were canceled.',
            now,
          );
        };
      }
      const setting = args.match(/^(follow|merge) (on|off)$/);
      if (setting && group)
        return () => {
          state.run(`UPDATE groups SET ${setting[1]}=? WHERE chat=?`, setting[2] === 'on' ? 1 : 0, chat);
          this.notice(input, `Group setting saved · ${setting[1]} ${setting[2]}.`, now);
        };
      const place = args.match(/^on (\S+)$/)?.[1];
      const id = place === 'global' ? GLOBAL : place;
      if (!resourceId(id)) return notice('Choose /settings on global or /settings on PLACE_ID.');
      if (group && group.placeId !== id)
        return notice('Use /settings off to clear existing subscriptions and local consent before changing place.');
      await this.api.page({ kind: 'place', id });
      return () => {
        state.run('INSERT OR IGNORE INTO groups(chat,placeId) VALUES(?,?)', chat, id);
        this.notice(
          input,
          'Publishing enabled. Each member must pair privately. /settings shows the place and group controls.',
          now,
        );
      };
    }

    if (command === 'topic') {
      if (!group || !topic || topic === 1 || !(await admin()))
        return notice('An admin must enable /settings and choose a dedicated public forum topic.');
      if (args === 'off')
        return () => {
          state.reset(chat, topic);
          this.notice(input, 'Topic sync, subscriptions and pending posts cleared here.', now);
        };
      if (state.topic(input)) return notice('Use /topic off first to remove existing subscriptions and consent here.');
      const target = resolved();
      if (!target) return notice(missing);
      if (!(await this.tg.publicForum(chat))) return notice('Only an unprotected public forum can enable topic sync.');
      if (!this.bot.profile.can_read_all_group_messages && !(await this.tg.admin(chat, this.bot.profile.id))) {
        return notice(
          'This bot cannot receive ordinary group messages. Use explicit commands or ask the operator about Telegram privacy mode.',
        );
      }
      const card = await this.api.read(target);
      if (!card.discussion || card.placeId !== group.placeId)
        return notice('Choose a public discussion in this group’s publishing place.');
      return () => {
        if (!follow(state, input, { kind: 'thread', id: card.threadId }, now, 'live'))
          return this.notice(input, 'Remove a subscription first with /unwatch.', now);
        state.run('INSERT INTO topics VALUES(?,?,?,?)', chat, topic, card.threadId, card.postId);
        state.enqueue(
          input,
          input.message,
          {
            kind: 'card',
            target: { threadId: card.threadId, postId: card.postId },
            label:
              'Linked public topic · /post publishes here. Use /join to publish your plain messages and card replies. /leave stops both.',
          },
          now,
        );
      };
    }
    if (command === 'join' || command === 'replies') {
      if (!group || !binding || !binding.actions.includes('post:create') || binding.placeId !== group.placeId)
        return notice('Pair a reply grant in private and check /settings here first.');
      const target = state.topic(input);
      if (
        command === 'join' &&
        (!target || (binding.threadId && binding.threadId !== target.threadId) || !(await this.tg.publicForum(chat)))
      )
        return notice('Join a linked public topic covered by your grant.');
      if (command === 'join' && args !== 'public')
        return notice(
          `To publish your own plain text and marked card replies publicly under your REZICS account here, send /join@${this.bot.profile.username} public. Use /leave to stop.`,
        );
      if (command === 'replies' && args !== 'on')
        return notice(
          '/replies on publishes your plain replies to marked REZICS cards here. Use /replies off to stop.',
        );
      return () => {
        state.run("INSERT OR IGNORE INTO optins VALUES(?,?,?,'card')", chat, topic, user);
        if (command === 'join') state.run("INSERT OR IGNORE INTO optins VALUES(?,?,?,'topic')", chat, topic, user);
        this.notice(
          input,
          command === 'join'
            ? 'Your plain messages and replies to marked cards here now publish publicly under your REZICS account. /leave stops both.'
            : 'Your plain replies to marked cards here now publish publicly. /replies off stops them.',
          now,
        );
      };
    }

    if (command === 'relay') {
      if (!group?.relay || this.bot.relayChat !== chat)
        return notice('Public posting as the group bot is off. Use /settings to review available options.');
      if (input.replying) {
        if (anchor?.card !== 1 || !args)
          return notice('Reply to a marked REZICS card with /relay Text to publish as the bot.');
        return write({ threadId: anchor.threadId, postId: anchor.postId }, args, 'relay');
      }
    }
    if (command === 'thread' || command === 'relay') {
      const split = args.search(/[|\n]/);
      if (command === 'relay' && split < 0) return notice('Use /relay Title | Text to publish publicly as the bot.');
      const title = split < 0 ? args : args.slice(0, split).trim();
      const body = split < 0 ? args : args.slice(split + 1).trim();
      if (!title || title.length > 1024 || !body)
        return notice(`Use /${command} Title | Text. The title can have at most 1,024 characters.`);
      return write({ title }, body, command === 'relay' ? 'relay' : 'command');
    }
    if (command === 'post') {
      const topicTarget = state.topic(input);
      if (!topicTarget || !args || input.replying)
        return notice('Use /post Text in a linked topic. Use /reply Text for a specific Post.');
      return write(topicTarget, args);
    }
    if (command === 'reply') {
      if (input.replying) {
        if (!anchor || !args) return notice('Reply to a REZICS card with /reply followed by your text.');
        return write({ threadId: anchor.threadId, postId: anchor.postId }, args);
      }
      const parts = args.match(/^(\S+)\s+([\s\S]+)$/);
      const target = parts && address(this.bot.web, parts[1]!);
      if (!target || !parts?.[2]) return notice('Use /reply LINK Text, or reply to a REZICS card with /reply Text.');
      const { threadId, postId } = await this.api.read(target);
      return write({ threadId, postId }, parts[2]);
    }
    if (command === 'share' || command === 'read' || command === 'parent') {
      const target = resolved();
      if (!target) return notice(missing);
      const card = await this.api.read(target);
      if (command === 'parent' && !card.parentId) return notice('This Post has no direct parent.');
      const selected: Target = { threadId: card.threadId, postId: command === 'parent' ? card.parentId! : card.postId };
      return () => {
        if (command === 'share') state.remember(input, input.message, selected, 'source', now);
        const following =
          command === 'share' &&
          (chat > 0 || (group?.follow && card.placeId === group.placeId)) &&
          follow(state, input, { kind: 'thread', id: card.threadId }, now);
        const label = following ? 'REZICS · Following replies' : command === 'parent' ? 'Parent Post' : 'REZICS';
        state.enqueue(input, input.message, { kind: 'card', target: selected, label, full: command !== 'share' }, now);
      };
    }
    if (command === 'subscriptions') {
      const watches = state.all<Watch>('SELECT * FROM watches WHERE chat=? AND topic=? ORDER BY id', chat, topic);
      const lines = watches.map((w) => `${w.id} · ${w.schedule} · ${w.kind} ${w.source}`);
      return notice(
        [
          ...(lines.length ? lines : ['No subscriptions here.']),
          '/watch LINK daily · /watch place:global weekly · /watch subject:ID live · /unwatch NUMBER',
        ].join('\n'),
      );
    }
    if (command === 'watch' || command === 'unwatch' || command === 'digest') {
      if (chat < 0 && !(await admin())) return notice(groupOnly);
      if (command === 'unwatch') {
        if (!/^[1-9]\d{0,14}$/.test(args)) return notice('Choose a number from /subscriptions.');
        const watch = state.one<Watch>(
          'SELECT * FROM watches WHERE id=? AND chat=? AND topic=?',
          Number(args),
          chat,
          topic,
        );
        if (!watch) return notice('Choose a number from /subscriptions.');
        if (watch.kind === 'thread' && state.topic(input)?.threadId === watch.source)
          return notice('Use /topic off to end sync for this linked discussion.');
        return () => {
          state.run('DELETE FROM watches WHERE id=?', watch.id);
          this.notice(input, 'Subscription stopped.', now);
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
          this.notice(
            input,
            changed
              ? 'Checking for new public items. Only unseen updates will be sent.'
              : 'Use /watch LINK daily or /watch LINK weekly to start a digest.',
            now,
          );
        };
      const tokens = args.trim().split(/\s+/);
      const schedule: Schedule = tokens.at(-1) === 'weekly' ? 'weekly' : tokens.at(-1) === 'daily' ? 'daily' : 'live';
      if (tokens.at(-1) === schedule) tokens.pop();
      const raw = tokens.join(' ');
      const scoped = raw.match(/^(place|subject):(\S+)$/);
      let source: Source;
      if (scoped) {
        const id = scoped[1] === 'place' && scoped[2] === 'global' ? GLOBAL : scoped[2];
        if (!resourceId(id)) return notice('Use /watch place:global, place:ID or subject:ID.');
        source = { kind: scoped[1] === 'place' ? 'place' : 'subject', id };
      } else {
        const target = raw ? address(this.bot.web, raw) : anchor;
        if (!target) return notice(missing);
        source = { kind: 'thread', id: (await this.api.read(target)).threadId };
      }
      if (schedule !== 'live' && source.kind === 'thread' && state.topic(input)?.threadId === source.id)
        return notice('A linked public topic needs live delivery. Use /topic off first.');
      await this.api.page(source);
      return () => {
        const ok = follow(state, input, source, now, schedule);
        this.notice(
          input,
          ok
            ? `Following new ${source.kind === 'thread' ? 'replies' : 'discussions'} · ${schedule}. Manage with /subscriptions.`
            : 'Subscription limit reached. Remove a subscription using /unwatch.',
          now,
        );
      };
    }
    return input.addressed ? notice('Use /help to see the available REZICS commands.') : ignore;
  }

  private async connect(input: Input, now: number): Promise<Effect> {
    const { user, topic } = input;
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
      return () =>
        this.notice(
          input,
          'Start with /connect and use the code in this same private conversation within 15 minutes.',
          now,
        );
    }
    const as: PublishingAs = { accountId, grantId };
    const grant = await this.api.claim(as, pending.nonce, pending.key);
    if (!validGrant(grant, as, this.bot.account, Date.now()) || Date.now() >= pending.expires) {
      return () =>
        this.notice(input, 'This grant is unavailable, expired or assigned elsewhere. Start again with /connect.', now);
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
      this.notice(
        input,
        'Connected. /settings shows your grant. /thread and /reply publish publicly under your REZICS account. Ordinary chat stays private unless you explicitly opt in. /disconnect removes this pairing.',
        now,
      );
    };
  }
}
