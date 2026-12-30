import { X } from 'lucide-react';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { m } from '../paraglide/messages.js';
import css from './sequence-panel.module.css';

type Stage = {
  id: string;
  active: boolean;
  show: (trigger: HTMLButtonElement) => void;
};
type Host = {
  stage: Stage | undefined;
  setStage: (stage: Stage | undefined) => void;
  label: string | undefined;
  setLabel: (label: string | undefined) => void;
  slot: HTMLDivElement | null;
  setSlot: (element: HTMLDivElement | null) => void;
};

export const SequenceContext = createContext<Host | null>(null);

/** The watch layout connects sibling readers without moving their data or playback into a shared store. */
export function SequenceProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>();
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
      if (stage.id !== previous.current && open && trigger.current) stage.show(trigger.current);
      else setOpen(stage.active);
    }
    previous.current = stage?.id;
  }, [stage, label, open]);
  useLayoutEffect(() => {
    if (!open || stage) return;
    const list = panel.current;
    if (!list) return;
    (list.querySelector<HTMLElement>('[aria-current]') ?? list).focus({ preventScroll: true });
    list.scrollIntoView({ block: 'nearest' });
  }, [open, stage]);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => {
      trigger.current?.focus({ preventScroll: true });
      trigger.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  return {
    open,
    inline: open && !stage,
    trigger: label && (
      <button
        type="button"
        ref={trigger}
        className="ui-touch-target min-h-9 shrink-0 rounded-full border px-4 text-sm font-medium hover:bg-muted"
        aria-expanded={open}
        aria-controls={open ? (stage?.id ?? id) : undefined}
        hidden={open && !stage}
        onClick={(event) => (stage ? stage.show(event.currentTarget) : setOpen(true))}
      >
        {m.home_see_all({}, o)}
      </button>
    ),
    render(body: ReactNode) {
      if (!label || !open) return null;
      if (stage) return host?.slot ? createPortal(body, host.slot) : null;
      return (
        <aside
          id={id}
          ref={panel}
          className={css.panel}
          data-slot="watch-reader"
          data-watch-panel=""
          tabIndex={-1}
          aria-label={label}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
            event.stopPropagation();
            close();
          }}
        >
          <div className={css.head}>
            <h2>{label}</h2>
            <button type="button" className="ui-control" aria-label={m.video_player_close({}, o)} onClick={close}>
              <X aria-hidden />
            </button>
          </div>
          {body}
        </aside>
      );
    },
  };
}
