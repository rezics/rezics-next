import { Dialog } from '@base-ui/react/dialog';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { usePlayer } from '@videojs/react/video';
import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import styles from './player.module.css';

type Props = {
  host: HTMLElement;
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
  onBack?: (() => void) | undefined;
  align?: 'start' | 'end';
};

/** Keep focus, the idle timer and fullscreen in the same player, including nested gallery views. */
export function PlayerPanel({ host, open, onClose, title, children, className, onBack, align = 'end' }: Props) {
  const lock = usePlayer((state) => state.requestControlsLock);
  const fullscreen = usePlayer((state) => state.isFullscreen);
  const sheet = useIsMobile() && !fullscreen && !host.ownerDocument.fullscreenElement;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => (open ? lock() : undefined), [open, lock]);
  useEffect(() => {
    if (!open) return;
    const active = panel.current?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-current="true"]');
    if (active) active.scrollIntoView({ block: 'nearest' });
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
  }, [open, title]);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        if (onBack && details.reason === 'escape-key') {
          details.cancel();
          onBack();
        } else onClose();
      }}
    >
      <Dialog.Portal container={sheet ? host.ownerDocument.body : host}>
        <Dialog.Backdrop data-sheet={sheet || undefined} className={styles.scrim} />
        <Dialog.Popup
          ref={panel}
          className={['dark', styles.panel, className].filter(Boolean).join(' ')}
          data-sheet={sheet || undefined}
          data-align={align}
          data-video-panel=""
          data-interactive=""
          aria-describedby={undefined}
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
