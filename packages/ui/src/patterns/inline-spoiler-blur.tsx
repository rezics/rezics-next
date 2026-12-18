import { EyeOffIcon } from 'lucide-react';
import { useContext, useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { ReadingDisclosureScope, useIncarnationState } from '../components/cover.tsx';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

/** Only the visual mask is shared with the editable mark. The editor owns text selection. */
export const inlineSpoilerMaskClass = 'opacity-70 blur-[0.38em]';

export type InlineSpoilerBlurProps = {
  label: string;
  hideLabel: string;
  children: ReactNode;
  /** Admitted plain text only. Rich children and their resources stay unmounted while concealed. */
  preview?: string;
  initialRevealed?: boolean;
  /** Add a compact hide button after the revealed passage. By default it stays open for this reading. */
  allowRehide?: boolean;
  onRevealedChange?: (revealed: boolean) => void;
  /** Restore a reader's active passage if its renderer replaces the inline tree. */
  restoreFocus?: boolean;
  concealedClassName?: string;
  revealedClassName?: string;
};

/** An inline disclosure keeps links and other rich phrasing content out of the reveal button. */
export function InlineSpoilerBlur({
  children,
  label,
  hideLabel,
  preview,
  initialRevealed = false,
  allowRehide = false,
  onRevealedChange,
  restoreFocus = false,
  concealedClassName,
  revealedClassName,
}: InlineSpoilerBlurProps) {
  const scope = useContext(ReadingDisclosureScope);
  const { value: revealed, setValue } = useIncarnationState(scope, () => initialRevealed);
  const id = useId();
  const passage = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const moveFocus = useRef(restoreFocus);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const destination = revealed ? passage.current : trigger.current;
    if (!destination) return;
    const active = destination.ownerDocument.activeElement;
    if (!active?.isConnected || active === destination.ownerDocument.body) destination.focus({ preventScroll: true });
  }, [revealed]);

  const toggle = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.currentTarget.isConnected) return;
    event.currentTarget.focus({ preventScroll: true });
    moveFocus.current = true;
    setValue(!revealed);
    onRevealedChange?.(!revealed);
  };

  // A native button forms a single line box even when styled inline. A span can wrap with the sentence.
  if (!revealed) {
    return (
      <Button
        ref={trigger}
        data-slot="inline-spoiler-blur"
        data-state="concealed"
        nativeButton={false}
        render={<span />}
        variant={null}
        size={null}
        title={label}
        aria-label={label}
        aria-expanded={false}
        onClick={toggle}
        className={cn(
          'inline cursor-pointer rounded-sm border-0 bg-muted/50 p-0 align-baseline [font:inherit] tracking-[inherit] whitespace-normal wrap-anywhere text-inherit box-decoration-clone transition-none hover:bg-muted active:not-aria-[haspopup]:translate-y-0',
          concealedClassName,
        )}
      >
        <span aria-hidden="true" inert className={cn('pointer-events-none select-none', inlineSpoilerMaskClass)}>
          {preview || (typeof children === 'string' && children) || '••••'}
        </span>
      </Button>
    );
  }

  return (
    <>
      <span
        ref={passage}
        id={allowRehide ? id : undefined}
        data-slot="inline-spoiler-blur"
        data-state="revealed"
        tabIndex={-1}
        className={cn('rounded-sm focus-visible:outline-2 focus-visible:outline-ring', revealedClassName)}
      >
        {children}
      </span>
      {allowRehide && (
        <Button
          data-slot="inline-spoiler-blur-hide"
          type="button"
          variant="link"
          size="icon-xs"
          title={hideLabel}
          aria-label={hideLabel}
          aria-expanded={true}
          aria-controls={id}
          className="ms-0.5 cursor-pointer align-middle text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={toggle}
        >
          <EyeOffIcon aria-hidden className="pointer-events-none size-3.5" />
        </Button>
      )}
    </>
  );
}
