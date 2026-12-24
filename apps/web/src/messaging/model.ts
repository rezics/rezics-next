export type Recipient = { accountId: string; name: string; handle?: string };
export type Member = Recipient & { membership: 'active' | 'invited' };
export type Conversation = {
  id: string;
  kind: 'direct' | 'group';
  title: string;
  peerHandle?: string;
  membership: 'active' | 'invited' | 'requested';
  ownerAccountId: string | null;
  updatedAt: string;
  unreadCount: number;
  readThroughMessageId: string | null;
  membershipId: string;
  canSend: boolean;
  canReadHistory: boolean;
  members?: readonly Member[];
  requestBody?: string | null;
  preview?: string | null;
};

export type Message = { id: string; senderAccountId: string | null; body: string | null; createdAt: string | null };
export type PendingMessage = { clientMessageId: string; body: string; status: 'sending' | 'failed' };
export type Page<T> = { items: T[]; next: string | null };
export type ThreadList = Page<Conversation> & { viewerAccountId: string };

export type FailureKind = 'closed' | 'denied' | 'unavailable' | 'invalid';
export type Result<T> = { kind: 'ready'; data: T } | { kind: FailureKind };
export type MessagingCommand =
  | { kind: 'start-direct'; accountId: string; clientMessageId: string; body: string }
  | { kind: 'create-group'; title: string; accountIds: string[]; clientMessageId: string }
  | { kind: 'accept' | 'reject' | 'leave'; conversationId: string; membershipId: string }
  | { kind: 'invite' | 'remove' | 'transfer'; conversationId: string; accountId: string }
  | { kind: 'send'; conversationId: string; membershipId: string; clientMessageId: string; body: string }
  | { kind: 'read'; conversationId: string; messageId: string };

export type DirectDestination = Pick<Conversation, 'id' | 'membership' | 'canSend'>;
export type CommandResult = { conversationId?: string; firstMessageRecorded?: boolean };
export type MessagingPort = {
  list(cursor: string | null, signal: AbortSignal): Promise<Result<ThreadList>>;
  conversation(id: string, signal: AbortSignal): Promise<Result<Conversation>>;
  direct(accountId: string, signal: AbortSignal): Promise<Result<DirectDestination | null>>;
  history(id: string, before: string | null, signal: AbortSignal): Promise<Result<Page<Message>>>;
  recipient(target: { accountId: string } | { handle: string }, signal: AbortSignal): Promise<Result<Recipient>>;
  command(input: MessagingCommand, signal: AbortSignal): Promise<Result<CommandResult>>;
};

export const messagingBodyLimit = 4_000;

export type MessagingSearch = { to?: string; invite?: string; new?: 'direct' | 'group' };

export function messagingId(value: unknown): string | undefined {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : undefined;
}

export function messagingSearch(value: Record<string, unknown>): MessagingSearch {
  const to = messagingId(value.to);
  const invite = messagingId(value.invite);
  if (to) return { to };
  if (invite) return { invite };
  return value.new === 'direct' || value.new === 'group' ? { new: value.new } : {};
}
