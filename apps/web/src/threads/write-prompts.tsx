import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowUpRight, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { threadLocation } from './thread-href';

function focusReviewLink(link: HTMLAnchorElement | null) {
  if (link && link.ownerDocument.activeElement === link.ownerDocument.body) link.focus({ preventScroll: true });
}

export function ExistingReviewNotice({
  reviewId,
  returnTo,
  onClose,
}: {
  reviewId: string;
  returnTo?: string | undefined;
  onClose?: () => void;
}) {
  const locale = getLocale();
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <p className="flex min-w-0 flex-wrap items-center gap-x-3 [overflow-wrap:anywhere]">
        {onClose ? m.thread_review_conflict() : m.thread_review_duplicate()}{' '}
        <a
          href={threadLocation(
            locale,
            { id: reviewId },
            undefined,
            undefined,
            undefined,
            returnTo,
            undefined,
            returnTo,
          )}
          target="_blank"
          rel="noreferrer"
          aria-description={m.guide_new_tab()}
          ref={onClose ? focusReviewLink : undefined}
          className={cn(
            buttonVariants({ variant: 'link', size: 'sm' }),
            'ui-control-sm h-auto min-h-10 max-w-full gap-1 px-0 whitespace-normal',
          )}
        >
          {m.thread_review_existing()}
          <ArrowUpRight aria-hidden className="size-4 shrink-0" />
        </a>
      </p>
      {onClose && (
        <Button
          type="button"
          className="size-11 shrink-0"
          aria-label={m.thread_portable_close()}
          variant="ghost"
          onClick={onClose}
        >
          <X aria-hidden className="size-4" />
        </Button>
      )}
    </div>
  );
}

export function SignInPrompt({
  returnTo,
  label,
  compact = false,
}: {
  returnTo: string;
  label?: string;
  compact?: boolean;
}) {
  const href = websiteSignInHref(returnTo);
  const text = label ?? m.account_sign_in();
  if (compact)
    return (
      <a href={href} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ui-control-sm')}>
        {text}
      </a>
    );
  return (
    <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
      <a href={href} className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}>
        {text}
      </a>
    </p>
  );
}
