import type { MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import type { LucideIcon } from 'lucide-react';
import { createContext, type RefObject } from 'react';

export const ConversationMenu = createContext<
  ((trigger: RefObject<HTMLButtonElement | null>) => MenuEntry | undefined) | undefined
>(undefined);

/** Embedded and unavailable posts may have no More menu. Keep a direct entry at that post. */
export function ConversationTool({
  label,
  icon: Icon,
  onOpen,
}: {
  label: string;
  icon: LucideIcon;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-haspopup="dialog"
      title={label}
      className="ui-touch-target text-muted-foreground"
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <Icon aria-hidden className="size-4" />
    </Button>
  );
}
