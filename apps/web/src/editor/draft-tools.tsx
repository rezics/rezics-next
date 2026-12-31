import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { PanelRight, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import './draft-tools.css';

/** Closing the inspector must not retire an unsaved form, a pending review or device autosave. */
export function useDraftTools(label: string, visit: string, restore: () => void) {
  const id = useId();
  const [active, setActive] = useState<string | null>(null);
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null);
  const open = active === visit;
  const close = () => {
    setActive(null);
    restore();
  };
  useLayoutEffect(() => {
    if (!open) setActive(null);
  }, [open]);
  return {
    toolbarHost,
    ribbon: <div className="editor-draft-strip rezics-editor" ref={setToolbarHost} />,
    show: () => setActive(visit),
    panel: { id, label, open, close },
    trigger: (
      <ToolbarButton
        icon={<PanelRight />}
        compact
        label={label}
        className="max-sm:min-h-11 max-sm:min-w-11 @max-[56rem]/utilities:[&>span:not([aria-hidden])]:hidden"
        aria-controls={id}
        aria-expanded={open}
        onClick={open ? close : () => setActive(visit)}
      />
    ),
  };
}

export function DraftPanel({
  id,
  label,
  open,
  close,
  children,
}: ReturnType<typeof useDraftTools>['panel'] & { children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    const target = panel.current.querySelector<HTMLElement>('[aria-invalid="true"]') ?? panel.current;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  return (
    <section
      id={id}
      ref={panel}
      tabIndex={-1}
      hidden={!open}
      aria-label={label}
      className="editor-draft-panel flex flex-col gap-4"
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <div className="flex min-w-0 items-center justify-between gap-2 font-semibold">
        <h3>{label}</h3>
        <Button type="button" variant="ghost" size="icon" aria-label={m.editor_workbench_close()} onClick={close}>
          <X />
        </Button>
      </div>
      {children}
    </section>
  );
}
