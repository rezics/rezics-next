import type { InteractiveAttachment } from '@rezics/operations/interactive-post';
import type { PublishingAs } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';

export type ReplyDraft<Context = undefined, Presentation = InteractiveAttachment> = {
  title: string;
  body: DocumentSnapshot;
  mediaIds: string[];
  presentation?: Presentation;
  licence?: string;
  submissionContext?: Context;
  publishingAs?: PublishingAs;
};
export type ReplyCommand<Context = undefined, Presentation = InteractiveAttachment> = ReplyDraft<
  Context,
  Presentation
> & { idempotencyKey: string; parentId?: string };

/** One target and one draft form a command intent; an uncertain response can replay it unchanged. */
export class ReplyIntent<Context = undefined, Presentation = InteractiveAttachment> {
  private parentId: string | null = null;
  private attempt: ReplyCommand<Context, Presentation> | undefined;
  private fingerprint: string | undefined;
  private uncertain = false;
  private context = '';

  constructor(private key: string) {}

  get unresolved(): boolean {
    return this.uncertain;
  }

  /** Retrieval is independent of the working draft. The caller retains the original sender and authority. */
  original(): ReplyCommand<Context, Presentation> | undefined {
    return this.attempt;
  }

  selectParent(parentId: string | null): string {
    if (this.uncertain) return this.key;
    if (parentId !== this.parentId) {
      this.parentId = parentId;
      this.reset(crypto.randomUUID());
    }
    return this.key;
  }

  canPrepare(draft: ReplyDraft<Context, Presentation>, parentId: string | null, context = ''): boolean {
    return (
      !this.uncertain ||
      (parentId === this.parentId && context === this.context && JSON.stringify(draft) === this.fingerprint)
    );
  }

  /** A transport failure cannot establish that the original native command was not applied. */
  settle(knownNotApplied: boolean): void {
    this.uncertain = !knownNotApplied && Boolean(this.attempt);
  }

  prepare(
    draft: ReplyDraft<Context, Presentation>,
    parentId: string | null,
    context = '',
  ): ReplyCommand<Context, Presentation> {
    if (!this.canPrepare(draft, parentId, context)) throw new Error('The original command outcome is unknown');
    this.selectParent(parentId);
    const fingerprint = JSON.stringify(draft);
    if (this.attempt && fingerprint === this.fingerprint && context === this.context) return this.attempt;
    if (this.attempt) this.reset(crypto.randomUUID());
    this.context = context;
    this.fingerprint = fingerprint;
    this.attempt = {
      ...structuredClone(draft),
      idempotencyKey: this.key,
      ...(parentId === null ? {} : { parentId }),
    };
    return this.attempt;
  }

  reset(key: string): void {
    this.key = key;
    this.attempt = undefined;
    this.fingerprint = undefined;
    this.uncertain = false;
  }
}

/** Match ContentIdSchema; native permission and bounded ancestry validation remain authoritative. */
export function replyParentId(input: object): string | undefined {
  if (!('parentId' in input) || input.parentId === undefined || input.parentId === null) return undefined;
  if (
    typeof input.parentId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.parentId)
  )
    throw new Error('Invalid reply parent id');
  return input.parentId;
}
