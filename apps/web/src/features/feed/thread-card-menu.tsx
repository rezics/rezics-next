import { useRef, useState, type ReactNode } from 'react';
import { BookmarkIcon, BellIcon } from 'lucide-react';
import type { MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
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

/** Private point controls mount only for the card action the reader activates. */
export function ThreadCardMenu({
  threadId,
  postId,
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
  const [selected, setSelected] = useState<'favorite' | 'watch' | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const favoriteLabel = m.favorites_heading();
  const watchLabel = m.thread_watch_watch();
  const signIn = websiteSignInHref(href);
  const personalEntry = (action: 'favorite' | 'watch', label: string, icon: ReactNode): MenuEntry =>
    reader
      ? {
          type: 'item',
          label,
          icon,
          onSelect: () => {
            if (origin.isCurrent()) {
              setSelected(action);
              setDialogOpen(true);
            }
          },
        }
      : { type: 'link', label, icon, href: signIn };
  const entries = [
    personalEntry('favorite', favoriteLabel, <BookmarkIcon />),
    ...(watch === false ? [] : [personalEntry('watch', watchLabel, <BellIcon />)]),
    ...extraEntries,
  ];

  return (
    <div ref={host} data-slot="thread-card-menu" className="min-w-0 max-w-full">
      <ResourceMoreActions
        target={postId ? { kind: 'post', id: postId } : { kind: 'thread', id: threadId }}
        verification={verification}
        extraEntries={entries}
        showCopyLink={shareHref !== undefined}
        {...(shareHref ? { canonicalHref: shareHref } : {})}
        sourceIsCurrent={sourceIsCurrent}
      />
      {selected && reader ? (
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onOpenChangeComplete={(open) => {
            if (!open) setSelected(null);
          }}
        >
          <DialogContent finalFocus={() => host.current?.querySelector('button') ?? undefined} showCloseButton={false}>
            <div className="min-w-0 space-y-2 break-words">
              <DialogTitle>{selected === 'favorite' ? favoriteLabel : watchLabel}</DialogTitle>
              <DialogDescription>{title}</DialogDescription>
            </div>
            {selected === 'favorite' ? (
              <ThreadFavoriteProvider
                threadId={threadId}
                postIds={postId ? [postId] : []}
                pageReady
                pageOwner={origin.key}
                isCurrent={origin.isCurrent}
              >
                <FavoriteButton showStatus {...(postId ? { postId } : {})} />
              </ThreadFavoriteProvider>
            ) : (
              watch || (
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
              )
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
