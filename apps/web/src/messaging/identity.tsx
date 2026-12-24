import { m } from '../paraglide/messages.js';
import type { Conversation } from './model';

type Contact = { name: string; handle?: string | undefined };

export function accountLabel({ name, handle }: Contact) {
  if (!handle) return name || m.messaging_page_unavailable_account();
  return !name || name === handle || name === '@' + handle ? '@' + handle : name + ' @' + handle;
}

export function conversationLabel({ title, peerHandle }: Conversation) {
  return accountLabel({ name: title, handle: peerHandle });
}

export function AccountName({ recipient }: { recipient: Contact }) {
  const { name, handle } = recipient;
  const label = accountLabel(recipient);
  if (!handle || label === '@' + handle) return <bdi>{label}</bdi>;
  return (
    <>
      <bdi>{name}</bdi>{' '}
      <bdi dir="ltr" className="text-sm font-normal text-muted-foreground wrap-anywhere">
        @{handle}
      </bdi>
    </>
  );
}

export function ConversationName({ conversation }: { conversation: Conversation }) {
  return <AccountName recipient={{ name: conversation.title, handle: conversation.peerHandle }} />;
}
