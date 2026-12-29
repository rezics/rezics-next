import { RemoteError, type Chat, type Profile, type Room, type Telegram, type Update, type User } from './model.ts';

const commands = {
  start: 'See how this bot works',
  help: 'Show publishing, subscription and consent commands',
  settings: 'Check this group or change it as an admin',
  claim: 'Review earlier contributions in private',
  connect: 'Pair a publishing grant in private',
  disconnect: 'Remove your pairing and stop queued posts',
  share: 'Share a REZICS link and follow replies where enabled',
  read: 'Read a public Post or Thread',
  parent: 'Read the parent of this REZICS Post',
  thread: 'Publish a title and text under your REZICS account',
  reply: 'Publish to the selected Post under your account',
  post: 'Publish to the linked Telegram topic',
  merge: 'Choose how to combine your own short replies here',
  cancel: 'Cancel your pending messages here',
  watch: 'Follow a Thread, place or Subject',
  subscriptions: 'List subscriptions here',
  digest: 'Request the pending digest now',
  unwatch: 'Stop a subscription by number',
  topic: 'Link this public forum topic as an admin',
  join: 'Publish your plain messages in the linked public topic',
  leave: 'Stop publishing plain messages here',
  replies: 'Opt in or out of publishing plain replies to marked cards',
};

const chinese: typeof commands = {
  start: '了解如何在 Telegram 使用 REZICS',
  help: '查看发帖、订阅和消息同步命令',
  settings: '查看设置，管理员可设置群发布和订阅',
  claim: '私聊认领以前发布的帖子',
  connect: '私聊绑定 REZICS 发布授权',
  disconnect: '解除本地绑定并清除待发帖',
  share: '分享 REZICS 讨论或帖子链接',
  read: '阅读公开帖子或讨论',
  parent: '查看回复对应的上层帖子',
  thread: '以你的 REZICS 账号公开发起讨论',
  reply: '以你的账号公开回复选中的帖子',
  post: '公开回复当前话题关联的帖子',
  merge: '选择是否合并你的连续短回复',
  cancel: '取消在此处尚未发送的内容',
  watch: '订阅讨论、发布位置或条目',
  subscriptions: '查看订阅列表',
  digest: '获取待推送的日报或周报',
  unwatch: '按编号退订',
  topic: '管理员可将此公开话题关联到一个帖子',
  join: '查看自动公开发布话题消息的规则',
  leave: '停止在此处自动公开发布消息',
  replies: '设置是否自动公开发布对指定卡片的回复',
};

type Result<T> = { ok: true; result: T } | { ok: false; error_code: number; parameters?: { retry_after?: number } };
type Member = { user: User; status: string };

export class TelegramApi implements Telegram {
  constructor(
    private readonly token: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  private async call<T>(method: string, input: object = {}, timeout = 15_000): Promise<T> {
    try {
      const response = await this.request(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
      });
      const data = (await response.json()) as Result<T>;
      if (!data.ok)
        throw new RemoteError(
          'Telegram',
          data.error_code || response.status,
          (data.parameters?.retry_after ?? 0) * 1000,
        );
      if (!response.ok) throw new RemoteError('Telegram', response.status);
      return data.result;
    } catch (error) {
      throw error instanceof RemoteError ? error : new RemoteError('Telegram', 0);
    }
  }

  async identify() {
    const profile = await this.call<Profile>('getMe');
    if (!Number.isSafeInteger(profile.id) || !profile.username) throw new RemoteError('Telegram', 502);
    return profile;
  }

  async installMenu(relay: boolean, contributions = false) {
    for (const [language, entries] of [
      ['', commands],
      ['zh', chinese],
    ] as const) {
      const description = language
        ? '启用后可用本群机器人署名公开发帖'
        : 'Publish publicly as this group’s bot where enabled';
      await this.call('setMyCommands', {
        ...(language ? { language_code: language } : {}),
        commands: [
          ...Object.entries(entries).map(([command, description]) => ({ command, description })),
          ...(contributions
            ? [
                {
                  command: 'contribute',
                  description: language
                    ? '查看如何公开发布以后可认领的帖子'
                    : 'Review how to publish publicly and claim your post later',
                },
              ]
            : []),
          ...(relay ? [{ command: 'relay', description }] : []),
        ],
      });
    }
  }

  poll(offset: number, seconds: number) {
    return this.call<Update[]>(
      'getUpdates',
      {
        offset,
        timeout: seconds,
        limit: 25,
        allowed_updates: ['message', 'my_chat_member'],
      },
      seconds * 1000 + 15_000,
    );
  }

  async admin(chat: number, user: number) {
    const members = await this.call<Member[]>('getChatAdministrators', { chat_id: chat });
    return members.some(
      (member) => member.user.id === user && (member.status === 'creator' || member.status === 'administrator'),
    );
  }

  async publicForum(chat: number) {
    const current = await this.call<Chat>('getChat', { chat_id: chat });
    return (
      current.id === chat &&
      current.type === 'supergroup' &&
      !!current.username &&
      !!current.is_forum &&
      !current.has_protected_content
    );
  }

  async send(room: Room, text: string, reply: number | null) {
    const result = await this.call<{ message_id: number }>('sendMessage', {
      chat_id: room.chat,
      ...(room.topic ? { message_thread_id: room.topic } : {}),
      ...(reply ? { reply_parameters: { message_id: reply, allow_sending_without_reply: true } } : {}),
      link_preview_options: { is_disabled: true },
      ...(room.chat > 0 ? { protect_content: true } : {}),
      text,
    });
    if (!Number.isSafeInteger(result.message_id) || result.message_id <= 0) throw new RemoteError('Telegram', 502);
    return result.message_id;
  }
}
