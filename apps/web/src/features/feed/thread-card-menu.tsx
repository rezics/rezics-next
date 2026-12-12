import { useRef, useState, type ReactNode } from 'react';
import { BookmarkIcon, BellIcon } from 'lucide-react';
import type { MenuEntry } from '@rezics/ui/menu';
import { pillClass } from './action-bar';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { FavoriteButton, ThreadFavoriteProvider } from '../../favorites/entry';
import { m } from '../../paraglide/messages.js';
import { ResourceMoreActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';
import { websiteSignInHref } from '../../session/return-target';
import { ThreadWatch } from '../../threads/thread-watch';

type Props = {
  threadId: string;
  postId?: string;
  revisionId?: string;
  title: string;
  href: string;
  shareHref?: string;
  verification?: VerificationConfig;
  origin: { key: string; isCurrent(): boolean };
  sourceIsCurrent?: () => boolean;
  reader: string | null;
  watch?: ReactNode | false;
  extraEntries?: MenuEntry[];
};

export function FeedCardHeader({ children, menu }: { children?: ReactNode; menu: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-slot="feed-card-header">
      <div className="min-w-0 flex-1">{children}</div>
      <div
        className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2 self-start"
        data-slot="feed-card-menu"
      >
        {menu}
      </div>
    </div>
  );
}

/** Load the personal slot only when the reader asks to save this exact post or thread. */
export function ThreadCardSave({ threadId, postId, title, href, reader, origin }: Props) {
  // Mount on first use. Keep the closed root for exit transitions and focus restoration.
  const [open, setOpen] = useState<boolean>();
  const trigger = useRef<HTMLButtonElement>(null);
  const label = m.favorites_save();
  if (!reader)
    return (
      <a
        data-slot="feed-save"
        href={websiteSignInHref(href)}
        aria-label={label}
        title={label}
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), pillClass)}
      >
        <BookmarkIcon aria-hidden />
      </a>
    );
  return (
    <>
      <Button
        data-slot="feed-save"
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        className={pillClass}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => {
          if (origin.isCurrent()) setOpen(true);
        }}
      >
        <BookmarkIcon aria-hidden />
      </Button>
      {open !== undefined ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent showCloseButton={false} finalFocus={trigger}>
            <DialogTitle>{m.favorites_heading()}</DialogTitle>
            <DialogDescription>{title}</DialogDescription>
            {open && (
              <ThreadFavoriteProvider
                threadId={threadId}
                postIds={postId ? [postId] : []}
                pageReady
                pageOwner={origin.key}
                isCurrent={origin.isCurrent}
              >
                <FavoriteButton showStatus {...(postId ? { postId } : {})} />
              </ThreadFavoriteProvider>
            )}
            <DialogClose render={<Button type="button" variant="outline" />}>
              {m.report_copy_recovery_close()}
            </DialogClose>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

export function ThreadCardMenu({
  threadId,
  postId,
  revisionId,
  title,
  href,
  shareHref,
  verification,
  origin,
  sourceIsCurrent = origin.isCurrent,
  reader,
  watch,
  extraEntries = [],
}: Props) {
  const [dialogOpen, setDialogOpen] = useState<boolean>();
  const host = useRef<HTMLDivElement>(null);

  const watchLabel = m.thread_watch_watch();
  const signIn = websiteSignInHref(href);
  const watchEntry: MenuEntry = reader
    ? {
        type: 'item',
        label: watchLabel,
        icon: <BellIcon />,
        onSelect: () => {
          if (origin.isCurrent()) {
            setDialogOpen(true);
          }
        },
      }
    : { type: 'link', label: watchLabel, icon: <BellIcon />, href: signIn };
  const entries = watch === false ? extraEntries : [watchEntry, ...extraEntries];
  return (
    <div ref={host} data-slot="thread-card-menu" className="contents">
      <ResourceMoreActions
        favoriteThreadId={threadId}
        target={postId ? { kind: 'post', id: postId } : { kind: 'thread', id: threadId }}
        {...(revisionId ? { revisionId } : {})}
        verification={verification}
        extraEntries={entries}
        shareTitle={title}
        showCopyLink={shareHref !== undefined}
        {...(shareHref ? { canonicalHref: shareHref } : {})}
        sourceIsCurrent={sourceIsCurrent}
      />
      {reader && watch !== false && dialogOpen !== undefined ? (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent finalFocus={() => host.current?.querySelector('button') ?? undefined} showCloseButton={false}>
            <div className="min-w-0 space-y-2 break-words">
              <DialogTitle>{watchLabel}</DialogTitle>
              <DialogDescription>{title}</DialogDescription>
            </div>
            {watch || (
              <ThreadWatch
                threadId={threadId}
                session="signed-in"
                sessionKnown
                viewerId={reader}
                sessionStamp={origin.key}
                admitted
                returnTo={href}
                isCurrent={origin.isCurrent}
              />
            )}
            <DialogClose render={<Button type="button" variant="outline" />}>
              {m.report_copy_recovery_close()}
            </DialogClose>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
