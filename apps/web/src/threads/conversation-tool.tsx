import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Keep page tools inline with the reply count until a reader opens one. */
export function ConversationTool({
  label,
  icon: Icon,
  group,
  position,
  onOpenChange,
  children,
}: {
  label: string;
  icon: LucideIcon;
  group?: string;
  position?: number;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      name={group}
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
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <NativeDisclosureSummary
        aria-label={label}
        aria-description={position === undefined ? undefined : `#${position}`}
        title={label}
        className="inline-flex min-h-9 min-w-9 gap-1 px-1 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground group-open/tool:bg-muted group-open/tool:text-foreground"
      >
        {position !== undefined ? <span className="text-xs tabular-nums">#{position}</span> : null}
        <Icon aria-hidden="true" className="size-4" />
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-2 py-2 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}
