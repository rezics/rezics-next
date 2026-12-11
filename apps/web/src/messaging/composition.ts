import type { Conversation, PendingMessage } from './model';

type Composition = {
  membershipId: string;
  draft: string;
  pending: PendingMessage[];
};

/** Owned by one mounted private visit. Opening a reader still requires a fresh history grant. */
export class MessagingCompositions {
  private entries = new Map<string, Composition>();

  read(id: string, membershipId: string) {
    const entry = this.entries.get(id);
    return entry?.membershipId === membershipId ? entry : undefined;
  }

  save(id: string, membershipId: string, draft: string, pending: PendingMessage[]) {
    if (draft || pending.length) this.entries.set(id, { membershipId, draft, pending });
    else this.entries.delete(id);
  }

  reconcile(conversation: Conversation) {
    const entry = this.entries.get(conversation.id);
    if (
      entry &&
      (entry.membershipId !== conversation.membershipId ||
        conversation.membership !== 'active' ||
        !conversation.canReadHistory ||
        !conversation.canSend)
    )
      this.entries.delete(conversation.id);
  }

  forget(id: string) {
    this.entries.delete(id);
  }
}
