import { WatchReader } from './watch-reader';
import type { WatchPanel } from './watch-surface';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { m } from '../paraglide/messages.js';

type Host = {
  stage: WatchPanel | undefined;
  setStage: (stage: WatchPanel | undefined) => void;
  label: string | undefined;
  setLabel: (label: string | undefined) => void;
  slot: HTMLDivElement | null;
  setSlot: (element: HTMLDivElement | null) => void;
};

export const SequenceContext = createContext<Host | null>(null);

/** The watch layout connects sibling readers without moving their data or playback into a shared store. */
export function SequenceProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<WatchPanel>();
  const [label, setLabel] = useState<string>();
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  return <SequenceContext value={{ stage, setStage, label, setLabel, slot, setSlot }}>{children}</SequenceContext>;
}

export function useSequencePanel(label: string | undefined, locale: string) {
  const id = useId();
  const host = useContext(SequenceContext);
  const stage = host?.stage;
  const register = host?.setLabel;
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const previous = useRef(stage?.id);
  const o = { locale: locale as never };
  useLayoutEffect(() => {
    register?.(label);
    return () => register?.(undefined);
  }, [register, label]);
  useLayoutEffect(() => {
    if (!label) setOpen(false);
    else if (stage) {
      if (stage.id !== previous.current && open && trigger.current) stage.show('sequence', trigger.current);
      else setOpen(stage.tab === 'sequence');
    }
    previous.current = stage?.id;
  }, [stage, label, open]);
  useLayoutEffect(() => {
    if (!open || stage) return;
    const list = panel.current;
    if (!list) return;
    (list.querySelector<HTMLElement>('[aria-current]') ?? list).focus({ preventScroll: true });
    const bounds = list.getBoundingClientRect();
    if (bounds.top < 0 || bounds.top > window.innerHeight / 2) list.scrollIntoView({ block: 'nearest' });
  }, [open, stage]);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => {
      trigger.current?.focus({ preventScroll: true });
      trigger.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  return {
    open: open || !!stage?.tab,
    visible: !stage?.tab || stage.tab === 'sequence',
    inline: open && !stage,
    trigger: label && (
      <button
        type="button"
        ref={trigger}
        className="ui-touch-target min-h-9 shrink-0 rounded-full border px-4 text-sm font-medium hover:bg-muted"
        aria-expanded={open}
        aria-controls={open ? (stage?.id ?? id) : undefined}
        hidden={open || !!stage?.tab}
        onClick={(event) => (stage ? stage.show('sequence', event.currentTarget) : setOpen(true))}
      >
        {m.home_see_all({}, o)}
      </button>
    ),
    render(body: ReactNode) {
      if (!label) return null;
      // React events from a portal bubble through the source tree, outside the stage reader.
      if (stage)
        return host?.slot
          ? createPortal(
              <div
                className="contents"
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
                  event.stopPropagation();
                  stage.close();
                }}
              >
                {body}
              </div>,
              host.slot,
            )
          : null;
      if (!open) return null;
      return (
        <WatchReader
          inline
          id={id}
          pane={panel}
          locale={locale}
          close={close}
          active="sequence"
          sections={[{ tab: 'sequence', label, body }]}
        />
      );
    },
  };
}
