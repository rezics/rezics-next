import { Dialog } from '@base-ui/react/dialog';
import { usePlayer } from '@videojs/react/video';
import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import styles from './player.module.css';

type Props = {
  host: HTMLElement;
  trigger: ReactElement;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  title: string;
  children: ReactNode;
  onBack?: (() => void) | undefined;
};

function phoneLayout() {
  return matchMedia('(max-width: 767px) and ((orientation: portrait) or (height > 560px))');
}

function subscribeLayout(update: () => void) {
  const layout = phoneLayout();
  layout.addEventListener('change', update);
  return () => layout.removeEventListener('change', update);
}

/** Leave the controls usable while the menu is open. The same trigger opens and closes it. */
export function PlayerPanel({ host, trigger, open, onOpen, onClose, title, children, onBack }: Props) {
  const lock = usePlayer((state) => state.requestControlsLock);
  const fullscreen = usePlayer((state) => state.isFullscreen);
  const sheet =
    useSyncExternalStore(
      subscribeLayout,
      () => phoneLayout().matches,
      () => false,
    ) &&
    !fullscreen &&
    !host.ownerDocument.fullscreenElement &&
    !host.hasAttribute('data-browser-fullscreen');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => (open ? lock() : undefined), [open, lock]);
  useEffect(() => {
    if (!open) return;
    const selected = panel.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    selected?.scrollIntoView({ block: 'nearest' });
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
  }, [open, title]);
  return (
    <Dialog.Root
      modal={false}
      open={open}
      onOpenChange={(next, details) => {
        if (next) onOpen();
        else if (onBack && details.reason === 'escape-key') {
          details.cancel();
          onBack();
        } else onClose();
      }}
    >
      <Dialog.Trigger render={trigger} />
      <Dialog.Portal
        container={sheet ? host.ownerDocument.body : (host.querySelector<HTMLElement>('[data-video-stage]') ?? host)}
      >
        {sheet && <div className={styles.shade} aria-hidden />}
        <Dialog.Popup
          ref={panel}
          className={`dark ${styles.panel}`}
          data-sheet={sheet || undefined}
          data-video-panel=""
          data-interactive=""
          aria-describedby={undefined}
          onPointerUp={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <div className={styles.header}>
            {onBack && (
              <button className={styles.button} type="button" onClick={onBack} aria-label={m.video_player_back()}>
                <ChevronLeft />
              </button>
            )}
            <Dialog.Title className={styles.heading}>{title}</Dialog.Title>
            <Dialog.Close className={styles.button} aria-label={m.video_player_close()}>
              <X />
            </Dialog.Close>
          </div>
          <div className={styles.items} key={title}>
            {children}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
