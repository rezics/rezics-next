export const MESSAGING_GATE = 'messaging';
export const MESSAGING_MEMBER_LIMIT = 32;
export const MESSAGING_INBOX_PAGE = 20;
export const MESSAGING_HISTORY_PAGE = 50;
export const MESSAGING_BODY_LIMIT = 4000;
export const MESSAGING_TITLE_LIMIT = 120;

export type Membership = 'active' | 'invited';

export type Message = Readonly<{
  id: string;
  senderAccountId: string | null;
  body: string | null;
  createdAt: string | null;
}>;

export type MessagingSignal = Readonly<{
  conversationId: string;
  messageId: string | null;
  readAccountId?: string;
  departedAccountIds?: readonly string[];
}>;

export type MessagingMember = Readonly<{
  accountId: string;
  membership: Membership;
  membershipId: string;
}>;

export type MessagingProblem = 'not_found' | 'invalid_cursor' | 'invalid_request' | 'conflict' | 'forbidden';

export class MessagingError extends Error {
  constructor(readonly code: MessagingProblem) {
    super(code);
  }
}

export function requireMessagingText(value: string, maximum: number): string {
  const text = value.trim();
  if (!text || text.length > maximum || /\u0000|[\uD800-\uDFFF]/u.test(text))
    throw new MessagingError('invalid_request');
  return text;
}
