import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { BookOpenIcon, MessageCircleQuestionIcon, MessageSquareIcon } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';

/** A question is a discussion. Its label does not imply a place offers answer acceptance. */
export function ConversationKind({ kind, question }: { kind: 'discussion' | 'review'; question?: boolean }) {
  const [Icon, label] = kind === 'review'
    ? [BookOpenIcon, m.conversation_review()] as const
    : question
      ? [MessageCircleQuestionIcon, m.subject_question()] as const
      : [MessageSquareIcon, m.conversation_discussion()] as const;
  return (
    <span
      data-slot="conversation-kind"
      data-kind={kind}
      className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]"
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

/** Native disclosure leaves local readers, drafts and uncertain operations mounted when closed. */
export function ConversationInspection({
  label,
  children,
  className,
  open,
  onOpenChange,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  open?: boolean;
  onOpenChange?: ((open: boolean) => void) | undefined;
}) {
  return (
    <details
      data-slot="conversation-inspection"
      open={open}
      className={cn('min-w-0 text-sm', className)}
      onToggle={onOpenChange ? (event) => onOpenChange(event.currentTarget.open) : undefined}
    >
      <NativeDisclosureSummary className="min-w-0 cursor-pointer whitespace-normal rounded-md text-muted-foreground [overflow-wrap:anywhere] underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {label}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-3 pb-3 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}
