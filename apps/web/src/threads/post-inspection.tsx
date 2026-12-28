import { useThreadFavorite } from '../favorites/entry';
import { AccountActionDialog } from '../session/account-action-dialog';
import { FavoriteMenu } from '../favorites/menu';
import type { MenuEntry } from '@rezics/ui/menu';
import { ResourceDetailsDialog } from '../resource-details';
import { Bookmark, BookOpenIcon, InfoIcon, Settings2Icon } from 'lucide-react';
import { ConversationMenu } from './conversation-tool';
import { useContext, useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { parseHistoryReturnIntent } from './revision-return/history-return';

type Panel = 'details' | 'tools' | 'correction';

/** Keep visited panels mounted across menu closures, including pending history and watch operations. */
export function PostInspection({
  postId,
  search,
  triggerRef: externalTrigger,
  detailsLabel = m.conversation_post_details(),
  details,
  readerTools,
  correction,
  placement,
  guestSave,
  extraEntries,
  children,
}: {
  postId?: string;
  search?: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  detailsLabel?: string;
  details: ReactNode;
  readerTools?: ReactNode;
  correction?: ReactNode;
  placement?: { source: string; current: () => boolean; reply?: boolean } | undefined;
  guestSave?: { source: string; href: string } | undefined;
  extraEntries?: (MenuEntry | undefined)[] | undefined;
  children: (entries: MenuEntry[], triggerRef: RefObject<HTMLButtonElement | null>) => ReactNode;
}) {
  const favorite = useThreadFavorite(postId);
  const [pendingSave, setPendingSave] = useState<string>();
  const localTrigger = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTrigger ?? localTrigger;
  const intent = search ? parseHistoryReturnIntent(search) : undefined;
  const restore = intent && intent.postId === postId ? intent.token : undefined;
  const [visit, setVisit] = useState({
    restore,
    open: restore ? ('details' as Panel) : null,
    details: !!restore,
    tools: false,
    correction: false,
  });
  if (visit.restore !== restore) {
    setVisit({ restore, open: restore ? 'details' : null, details: !!restore, tools: false, correction: false });
  }

  const panels = [
    { id: 'details', label: detailsLabel, icon: <InfoIcon />, content: details },
    { id: 'correction', label: m.reply_evidence_action(), icon: <BookOpenIcon />, content: correction },
    { id: 'tools', label: m.conversation_reader_tools(), icon: <Settings2Icon />, content: readerTools },
  ] as const;

  const entries = panels.flatMap<MenuEntry>(({ id, label, icon, content }) =>
    content ? [{ type: 'item', label, icon, onSelect: () => setVisit({ ...visit, open: id, [id]: true }) }] : [],
  );
  if (guestSave)
    entries.unshift({
      type: 'item',
      label: m.favorites_save(),
      icon: <Bookmark />,
      onSelect: () => setPendingSave(guestSave.href),
    });
  const conversation = useContext(ConversationMenu)?.(triggerRef);
  if (conversation) entries.push(conversation);
  for (const entry of extraEntries ?? []) if (entry) entries.push(entry);
  return (
    <>
      {placement && postId ? (
        <FavoriteMenu
          target={{ kind: 'post', id: postId }}
          key={placement.reply ? favorite?.key : undefined}
          mode={placement.reply && favorite ? undefined : 'collection'}
          bookmarkState={placement.reply ? favorite?.batch : undefined}
          href={undefined}
          source={placement.source}
          session="signed-in"
          current={() => placement.current() && (!placement.reply || !favorite || favorite.current())}
          triggerRef={triggerRef}
        >
          {(add = []) => children([...add, ...entries], triggerRef)}
        </FavoriteMenu>
      ) : (
        children(entries, triggerRef)
      )}
      {guestSave && pendingSave === guestSave.href && (
        <AccountActionDialog
          open
          action={{ label: m.favorites_save(), target: guestSave.source }}
          returnTo={guestSave.href}
          onOpenChange={(open) => {
            if (!open) setPendingSave(undefined);
          }}
          finalFocus={() => triggerRef.current}
        />
      )}
      {panels.map(({ id, label, content }) =>
        content && visit[id] ? (
          <ResourceDetailsDialog
            key={id}
            open={visit.open === id}
            onOpenChange={(open) => {
              if (!open) setVisit((current) => (current.open === id ? { ...current, open: null } : current));
            }}
            label={label}
            triggerRef={triggerRef}
          >
            {id !== 'correction' || visit.open === id ? content : null}
          </ResourceDetailsDialog>
        ) : null,
      )}
    </>
  );
}
