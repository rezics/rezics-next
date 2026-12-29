import type { PublishingAs, PublishingGrant } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';

export const GLOBAL = '00000000-0000-8000-8000-000000000000';
export const DAY = 86_400_000;

export function resourceId(value: unknown): value is `${string}-${string}-${string}-${string}-${string}` {
  return (
    typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[78][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
  );
}

export type Room = { chat: number; topic: number; language?: string };
export type Target = { threadId: string; postId: string };
export type Address = { threadId: string; postId?: string } | { threadId?: string; postId: string };
export type Card = Target & {
  placeId: string;
  parentId: string | null;
  title: string;
  author: string | null;
  text: string;
  discussion: boolean;
  publishedByDelegate: boolean;
};
export type Source = { kind: 'thread' | 'place' | 'subject'; id: string };
export type Schedule = 'live' | 'daily' | 'weekly';
export type Candidate = Target & { time: number; parentId: string | null; pinned?: boolean };
export type Page = { items: Candidate[]; next: string | null };
export type Destination = { title: string } | Target;
export type Publication = {
  key: string;
  placeId: string;
  destination: Destination;
  body: DocumentSnapshot;
} & (
  | { publishingAs: PublishingAs; relayAccountId?: never; externalContribution?: never }
  | { relayAccountId: string; publishingAs?: never; externalContribution?: { provider: 'telegram'; userId: string } }
);

export type Kernel = {
  claim(as: PublishingAs, pairing: string, key: string): Promise<PublishingGrant>;
  grant(as: PublishingAs): Promise<PublishingGrant>;
  publish(command: Publication): Promise<Target>;
  read(address: Address): Promise<Card>;
  page(source: Source, cursor?: string): Promise<Page>;
};

export type User = { id: number; is_bot: boolean; language_code?: string };
export type Chat = {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  username?: string;
  is_forum?: boolean;
  has_protected_content?: boolean;
};
export type Message = {
  message_id: number;
  date: number;
  chat: Chat;
  from?: User;
  text?: string;
  migrate_to_chat_id?: number;
  migrate_from_chat_id?: number;
  is_topic_message?: boolean;
  message_thread_id?: number;
  reply_to_message?: { message_id: number; from?: User; chat: Chat; forum_topic_created?: unknown };
  entities?: { type: string }[];
  has_protected_content?: boolean;
  sender_chat?: unknown;
  sender_business_bot?: unknown;
  business_connection_id?: string;
  forward_origin?: unknown;
  via_bot?: unknown;
  is_automatic_forward?: boolean;
  external_reply?: unknown;
};
export type Update = {
  update_id: number;
  message?: Message;
  my_chat_member?: { chat: Chat; new_chat_member: { status: string } };
};
export type Telegram = {
  admin(chat: number, user: number): Promise<boolean>;
  publicForum(chat: number): Promise<boolean>;
  send(room: Room, text: string, reply: number | null): Promise<number>;
};
export type Profile = { id: number; username: string; can_read_all_group_messages?: boolean };
export type MergeModel = { name: string; join(previous: string, next: string): Promise<boolean> };
export type Deployment = {
  account: string;
  web: string;
  profile: Profile;
  relayChat?: number;
  contributionChats?: ReadonlySet<number>;
  mergeModel?: MergeModel;
};

export class ConfigurationError extends Error {}

// Never copy arbitrary provider text, identifiers or request URLs into a log or chat.
export class RemoteError extends Error {
  constructor(
    readonly service: 'Telegram' | 'REZICS',
    readonly status: number,
    readonly wait = 0,
  ) {
    super(`${service} request failed (${status})`);
  }

  get transient() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export function retryTime(now: number, failures: number, error: RemoteError) {
  return now + Math.max(error.wait, Math.min(300_000, 2_000 * 2 ** Math.min(8, failures)));
}

export function locale(code = 'en') {
  const language = code.toLowerCase().split('-')[0]!;
  if (language === 'zh') return /hant|tw|hk|mo/i.test(code) ? 'zh-Hant' : 'zh-Hans';
  return ['de', 'en', 'es', 'fr', 'ja', 'ko'].includes(language) ? language : 'en';
}

export function link(web: string, target: Target, language = 'en') {
  return `${web}/${locale(language)}/threads/${target.threadId}?post=${target.postId}#post-${target.postId}`;
}

// Parse an address, never fetch it. Resolve both halves of a Post link against the configured Kernel.
export function address(web: string, input: string): Address | null {
  if (resourceId(input)) return { threadId: input };
  if (input.startsWith('post:') && resourceId(input.slice(5))) return { postId: input.slice(5) };
  if (input.startsWith('thread:') && resourceId(input.slice(7))) return { threadId: input.slice(7) };
  if (!URL.canParse(input) || /\s/.test(input)) return null;
  const url = new URL(input);
  if (url.origin !== web || url.username || url.password) return null;
  const path = url.pathname.match(/^\/(?:[a-z]{2}(?:-[a-zA-Z]+)?\/)?(threads|posts)\/([^/]+)(?:\/[^/]+)?\/?$/);
  if (!path || !resourceId(path[2])) return null;
  const posts = url.searchParams.getAll('post');
  if (posts.length > 1) return null;
  const fragment = url.hash.startsWith('#post-') ? url.hash.slice(6) : undefined;
  if (fragment !== undefined && posts.length && posts[0] !== fragment) return null;
  const post = posts[0] ?? fragment;
  if (post !== undefined && !resourceId(post)) return null;
  if (path[1] === 'posts') return post === undefined || post === path[2] ? { postId: path[2] } : null;
  return post === undefined ? { threadId: path[2] } : { threadId: path[2], postId: post };
}

/** A missing assignment is terminal for this binding. A provider error must
 * never clear the author's saved preferences or pending replacement. */
export async function activeGrant(api: Kernel, as: PublishingAs, account: string) {
  try {
    const grant = await api.grant(as);
    return validGrant(grant, as, account, Date.now()) ? grant : null;
  } catch (error) {
    if (error instanceof RemoteError && error.status === 404) return null;
    throw error;
  }
}

export function validGrant(grant: PublishingGrant, as: PublishingAs, account: string, now: number) {
  return (
    grant?.accountId === as.accountId &&
    grant.grantId === as.grantId &&
    grant.status === 'active' &&
    grant.recipient?.kind === 'account' &&
    grant.recipient.id === account &&
    grant.accountId !== account &&
    resourceId(grant.placeId) &&
    (grant.threadId === undefined || resourceId(grant.threadId)) &&
    Array.isArray(grant.actions) &&
    grant.actions.length > 0 &&
    grant.actions.every((action) => action === 'post:create' || action === 'thread:create') &&
    Date.parse(grant.expiresAt) > now
  );
}
