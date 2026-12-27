import type { Conversation, PendingMessage } from './model';

type Composition = {
  membershipId: string;
  draft: string;
  pending: PendingMessage[];
};

export type ReplyStatus = {
  draft: boolean;
  delivery: 'sending' | 'unconfirmed' | undefined;
};

function deliveryStatus(pending: PendingMessage[]): ReplyStatus['delivery'] {
  if (!pending.length) return;
  return pending.some((message) => message.status === 'failed') ? 'unconfirmed' : 'sending';
}

function writable(conversation: Conversation) {
  return conversation.membership === 'active' && conversation.canReadHistory && conversation.canSend;
}

/** Owned by one mounted private visit. Opening a reader still requires a fresh history grant. */
export class MessagingCompositions {
  private entries = new Map<string, { value: Composition; status: ReplyStatus }>();

  constructor(private readonly statusChanged?: () => void) {}

  read(id: string, membershipId: string) {
    const entry = this.entries.get(id)?.value;
    return entry?.membershipId === membershipId ? entry : undefined;
  }

  status(conversation: Conversation) {
    if (!writable(conversation)) return;
    const entry = this.entries.get(conversation.id);
    if (entry?.value.membershipId !== conversation.membershipId) return;
    if (entry.status.draft || entry.status.delivery) return entry.status;
  }

  save(id: string, membershipId: string, draft: string, pending: PendingMessage[]) {
    if (!draft && !pending.length) return this.forget(id);
    const previous = this.entries.get(id);
    const status: ReplyStatus = {
      draft: !!draft.trim(),
      delivery: previous?.value.pending === pending ? previous.status.delivery : deliveryStatus(pending),
    };
    this.entries.set(id, { value: { membershipId, draft, pending }, status });
    // Keep ordinary keystrokes local to the composer.
    if (
      previous?.value.membershipId !== membershipId ||
      previous.status.draft !== status.draft ||
      previous.status.delivery !== status.delivery
    )
      this.statusChanged?.();
  }

  reconcile(conversation: Conversation) {
    const entry = this.entries.get(conversation.id);
    if (entry && (entry.value.membershipId !== conversation.membershipId || !writable(conversation))) {
      this.forget(conversation.id);
    }
  }

  forget(id: string) {
    if (this.entries.delete(id)) this.statusChanged?.();
  }
}
