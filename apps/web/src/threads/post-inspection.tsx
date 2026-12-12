import type { MenuEntry } from '@rezics/ui/menu';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { InfoIcon, Settings2Icon } from 'lucide-react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { parseHistoryReturnIntent } from './revision-return/history-return';

type Panel = 'details' | 'tools';

/** Keep visited panels mounted across menu closures, including pending history and watch operations. */
export function PostInspection({
  postId,
  search,
  triggerRef: externalTrigger,
  detailsLabel = m.conversation_post_details(),
  details,
  readerTools,
  children,
}: {
  postId?: string;
  search?: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  detailsLabel?: string;
  details: ReactNode;
  readerTools?: ReactNode;
  children: (entries: MenuEntry[], triggerRef: RefObject<HTMLButtonElement | null>) => ReactNode;
}) {
  const localTrigger = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTrigger ?? localTrigger;
  const intent = search ? parseHistoryReturnIntent(search) : undefined;
  const restore = intent && intent.postId === postId ? intent.token : undefined;
  const [visit, setVisit] = useState({
    restore,
    open: restore ? ('details' as Panel) : null,
    details: !!restore,
    tools: false,
  });
  if (visit.restore !== restore) {
    setVisit({ restore, open: restore ? 'details' : null, details: !!restore, tools: false });
  }

  const panels = [
    { id: 'details', label: detailsLabel, icon: <InfoIcon />, content: details },
    { id: 'tools', label: m.conversation_reader_tools(), icon: <Settings2Icon />, content: readerTools },
  ] as const;

  return (
    <>
      {children(
        panels.flatMap<MenuEntry>(({ id, label, icon, content }) =>
          content
            ? [{ type: 'item', label, icon, onSelect: () => setVisit({ ...visit, open: id, [id]: true }) }]
            : [],
        ),
        triggerRef,
      )}
      {panels.map(({ id, label, content }) =>
        content && visit[id] ? (
          <ResponsiveDialog
            key={id}
            open={visit.open === id}
            onOpenChange={(open) => {
              if (!open) setVisit((current) => (current.open === id ? { ...current, open: null } : current));
            }}
            title={label}
            description={null}
            closeLabel={m.post_sections_close()}
            className="sm:max-w-3xl"
            finalFocus={() => triggerRef.current ?? false}
          >
            <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">{content}</div>
          </ResponsiveDialog>
        ) : null,
      )}
    </>
  );
}
