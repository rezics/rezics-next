import { cn } from '@rezics/ui/utils';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

export function CommunityFeedLayout({ children }: { children: ReactNode }) {
  return (
    <div className="@container/community-feed min-w-0">
      <div
        data-slot="community-feed-layout"
        className="grid min-w-0 items-start gap-6 @min-[40rem]/community-feed:grid-cols-[minmax(0,1fr)_clamp(12rem,30%,17rem)]"
      >
        {children}
      </div>
    </div>
  );
}

export function FeedInformationSidebar({
  label,
  children,
  className,
}: {
  label?: string;
  children?: ReactNode;
  className?: string;
}) {
  // The standalone Auth preview opens outside the embedded Storybook canvas.
  const preview = Boolean(import.meta.env.REZICS_STORYBOOK_KERNEL_ORIGIN);
  return (
    <aside
      aria-label={label}
      data-slot="feed-information-sidebar"
      className={cn(
        'min-w-0 space-y-3 @min-[40rem]/community-feed:sticky @min-[40rem]/community-feed:top-[calc(var(--shell-header-height)+1rem)]',
        className,
      )}
    >
      {children}
      <footer className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">
        <a
          href="/auth/privacy-contact"
          target={preview ? '_blank' : undefined}
          rel={preview ? 'noopener' : undefined}
          referrerPolicy="no-referrer"
          className="ui-control-sm inline-flex items-center rounded-sm underline-offset-4 hover:underline focus-visible:underline"
        >
          {m.shell_privacy_contact()}
        </a>
      </footer>
    </aside>
  );
}
