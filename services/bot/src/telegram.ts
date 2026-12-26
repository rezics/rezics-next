import { RemoteError, type Chat, type Profile, type Room, type Telegram, type Update, type User } from './model.ts';

const commands = {
  start: 'See how this bot works',
  help: 'Show publishing, subscription and consent commands',
  settings: 'Check this group or change it as an admin',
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

  async installMenu(relay: boolean) {
    await this.call('setMyCommands', {
      commands: [
        ...Object.entries(commands).map(([command, description]) => ({ command, description })),
        ...(relay ? [{ command: 'relay', description: 'Publish publicly as this group’s bot where enabled' }] : []),
      ],
    });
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
