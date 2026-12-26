import { useRef, useState, type ReactNode } from 'react';
import { BookmarkIcon, BellIcon } from 'lucide-react';
import type { MenuEntry } from '@rezics/ui/menu';
import { pillClass } from './pill-class';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { ThreadSaveButton } from '../../favorites/entry';
import { m } from '../../paraglide/messages.js';
import { ResourceMoreActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';
import { websiteSignInHref } from '../../session/return-target';
import { PostInspection } from '../../threads/post-inspection';
import { ThreadWatch } from '../../threads/thread-watch';

type Props = {
  threadId: string;
  postId?: string;
  revisionId?: string;
  title: string;
  contentTitle?: string;
  href: string;
  shareHref?: string;
  verification?: VerificationConfig;
  origin: { key: string; isCurrent(): boolean };
  sourceIsCurrent?: () => boolean;
  reader: string | null;
  watch?: ReactNode | false;
  extraEntries?: MenuEntry[];
  details?: ReactNode;
};

export function FeedCardHeader({ children, menu }: { children?: ReactNode; menu: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1" data-slot="feed-card-header">
      <div className="min-w-0 flex-1 self-center">{children}</div>
      <div className="contents" data-slot="feed-card-menu">
        {menu}
      </div>
    </div>
  );
}

/** The bookmark acts on the exact post or thread shown on the card. */
export function ThreadCardSave({ threadId, postId, href, title, reader, origin, sourceIsCurrent }: Props) {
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
    <ThreadSaveButton
      key={JSON.stringify([reader, origin.key, threadId, postId, href])}
      placement="card"
      source={title}
      className={pillClass}
      threadId={threadId}
      postId={postId}
      current={() => origin.isCurrent() && (sourceIsCurrent?.() ?? true)}
    />
  );
}

export function ThreadCardMenu({
  threadId,
  postId,
  revisionId,
  title,
  contentTitle = title,
  href,
  shareHref,
  verification,
  origin,
  sourceIsCurrent = origin.isCurrent,
  reader,
  watch,
  extraEntries = [],
  details,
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
      <PostInspection key={origin.key} details={details}>
        {(inspection, triggerRef) => (
          <ResourceMoreActions
            favoriteMode="collection"
            ruleSource={{ kind: 'thread', id: threadId }}
            target={postId ? { kind: 'post', id: postId } : { kind: 'thread', id: threadId }}
            {...(revisionId ? { revisionId } : {})}
            verification={verification}
            triggerRef={triggerRef}
            extraEntries={[...entries, ...inspection]}
            contentTitle={contentTitle}
            shareTitle={title}
            showCopyLink={shareHref !== undefined}
            {...(shareHref ? { canonicalHref: shareHref } : {})}
            sourceIsCurrent={sourceIsCurrent}
          />
        )}
      </PostInspection>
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
            <DialogClose render={<Button className="ui-control" type="button" variant="outline" />}>
              {m.report_copy_recovery_close()}
            </DialogClose>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
