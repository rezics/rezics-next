import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { LucideIcon } from 'lucide-react';
import { createContext, type ReactNode } from 'react';
import type { MenuEntry } from '@rezics/ui/menu';

export const ConversationMenu = createContext<MenuEntry | undefined>(undefined);

export function conversationTrigger(panel: HTMLDetailsElement) {
  if (!panel.hasAttribute('data-menu-tool')) return panel.querySelector('summary');
  const owner =
    panel.closest('[data-reply-id]') ??
    panel.closest('.conversation-tree')?.querySelector('[data-slot="conversation-opening"]');
  return owner?.querySelector<HTMLButtonElement>('[data-slot="content-action-trigger"]');
}

export function ConversationTool({
  label,
  icon: Icon,
  group,
  menuId,
  onOpenChange,
  children,
}: {
  label: string;
  icon: LucideIcon;
  group?: string;
  menuId?: string | undefined;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      name={group}
      id={menuId}
      data-menu-tool={menuId ? '' : undefined}
      className="group/tool min-w-0 max-w-full text-sm open:order-last open:basis-full"
      onToggle={onOpenChange ? (event) => onOpenChange(event.currentTarget.open) : undefined}
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.nativeEvent.isComposing ||
          event.defaultPrevented ||
          !event.currentTarget.open
        )
          return;
        event.preventDefault();
        event.currentTarget.open = false;
        conversationTrigger(event.currentTarget)?.focus();
      }}
    >
      <NativeDisclosureSummary
        onClick={(event) => {
          const panel = event.currentTarget.closest('details');
          if (menuId && panel?.open) {
            event.preventDefault();
            panel.open = false;
            conversationTrigger(panel)?.focus();
          }
        }}
        aria-label={label}
        title={label}
        className="inline-flex min-h-9 min-w-9 gap-1 px-1 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground group-open/tool:bg-muted group-open/tool:text-foreground"
      >
        <Icon aria-hidden="true" className="size-4" />
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-2 py-2 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}
