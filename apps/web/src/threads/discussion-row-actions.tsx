import type { MenuEntry } from '@rezics/ui/menu';
import { ReplyIcon } from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { ThreadCardMenu, ThreadCardSave } from '../features/feed/thread-card-menu';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import type { VerificationConfig } from '../report/contract/contribution-actions';
import { websiteSignInHref } from '../session/return-target';
import { threadLocation } from './thread-href';

type Props = {
  thread: { id: string; title?: string | null; revisionId?: string | null };
  href: string;
  verification?: VerificationConfig | undefined;
  watch?: boolean;
  questionReply?: 'available' | 'sign_in_required' | null | undefined;
};

/** The list owns source admission. Only an explicit Save or Watch opens a personal read. */
export function useDiscussionRowActions(
  source?: {
    reader: string | null;
    origin: { key: string; isCurrent(): boolean };
  } | null,
) {
  const client = useContext(QueryClientContext);
  const session = readerSessionSource(client);
  const revision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const locale = getLocale();
  if (!source) return;
  const { reader, origin } = source;
  const matchesReader = () => {
    const current = session.read();
    return reader === null
      ? !client || current?.state === 'signed-out'
      : current?.state === 'signed-in' && current.subject === reader;
  };
  if (!matchesReader()) return;
  return ({ thread, href, verification, watch = true, questionReply }: Props) => {
    const shareHref = threadLocation(locale, thread);
    const key = JSON.stringify([origin.key, thread.id, thread.revisionId, locale, reader, revision]);
    const isCurrent = () =>
      session.snapshot() === revision && matchesReader() && getLocale() === locale && origin.isCurrent();
    const card = {
      threadId: thread.id,
      title: thread.title || m.threads_untitled(),
      href: reader === null ? href : shareHref,
      origin: { key, isCurrent },
      reader,
    };
    const extraEntries: MenuEntry[] = [];
    if (questionReply && client && isCurrent()) {
      // Keep the encoded Subject window and row anchor. Only the outer fragment selects the composer.
      const replyHref = `${href.split('#', 1)[0]}#reply`;
      if (questionReply === 'available' && reader !== null) {
        extraEntries.push({ type: 'link', label: m.thread_reply_label(), icon: <ReplyIcon />, href: replyHref });
      } else if (questionReply === 'sign_in_required' && reader === null) {
        extraEntries.push({
          type: 'link',
          label: m.thread_reply_label(),
          icon: <ReplyIcon />,
          href: websiteSignInHref(replyHref),
        });
      }
    }
    // Navigation links also occur inside the menu portal and bypass action callbacks.
    const guardLink = (event: MouseEvent<HTMLDivElement>) => {
      if (event.target instanceof Element && event.target.closest('a') && !isCurrent()) event.preventDefault();
    };
    const guard = (control: ReactNode) => (
      <div
        key={key}
        className="contents"
        data-slot="discussion-row-actions"
        onClickCapture={guardLink}
        onAuxClickCapture={guardLink}
        onContextMenuCapture={guardLink}
      >
        {control}
      </div>
    );
    return {
      save: guard(<ThreadCardSave {...card} />),
      menu: guard(
        <ThreadCardMenu
          {...card}
          shareHref={shareHref}
          extraEntries={extraEntries}
          {...(watch ? {} : { watch: false })}
          {...(thread.revisionId ? { revisionId: thread.revisionId } : {})}
          {...(verification ? { verification } : {})}
        />,
      ),
    };
  };
}
