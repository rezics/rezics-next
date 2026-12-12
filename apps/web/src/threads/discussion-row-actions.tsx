import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useSyncExternalStore, type MouseEvent } from 'react';
import { ThreadCardMenu, ThreadCardSave } from '../features/feed/thread-card-menu';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/session-source';
import type { VerificationConfig } from '../report/turnstile';
import { threadLocation } from './thread-href';

type Props = {
  thread: { id: string; title?: string | null; revisionId?: string | null };
  href: string;
  verification?: VerificationConfig | undefined;
  origin: { key: string; isCurrent(): boolean };
  reader: string | null;
  watch?: boolean;
};

/** The list owns source admission. Only an explicit Save or Watch opens a personal read. */
export function DiscussionRowActions({ thread, href, verification, origin, reader, watch = true }: Props) {
  const client = useContext(QueryClientContext);
  const session = readerSessionSource(client);
  const revision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const locale = getLocale();
  const matchesReader = () => {
    const current = session.read();
    return reader === null
      ? !client || current?.state === 'signed-out'
      : current?.state === 'signed-in' && current.subject === reader;
  };
  if (!matchesReader()) return null;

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
  // Sign-in links also occur inside the menu portal and bypass action callbacks.
  const guardLink = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('a') && !isCurrent()) event.preventDefault();
  };
  return (
    <div
      key={key}
      className="inline-flex shrink-0 items-center gap-1"
      data-slot="discussion-row-actions"
      onClickCapture={guardLink}
      onAuxClickCapture={guardLink}
      onContextMenuCapture={guardLink}
    >
      <ThreadCardSave {...card} />
      <ThreadCardMenu
        {...card}
        shareHref={shareHref}
        {...(watch ? {} : { watch: false })}
        {...(thread.revisionId ? { revisionId: thread.revisionId } : {})}
        {...(verification ? { verification } : {})}
      />
    </div>
  );
}
