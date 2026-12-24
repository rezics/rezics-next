import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useContext, useId, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { ReadingDisclosureScope, useIncarnationState } from '../components/cover.tsx';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

export type InlineSpoilerBlurProps = {
  label: string;
  hideLabel: string;
  children: ReactNode;
  initialRevealed?: boolean;
  /** Add a hide button and support Escape inside the revealed passage. */
  allowRehide?: boolean;
  onRevealedChange?: (revealed: boolean) => void;
  /** Restore a reader's active passage if its renderer replaces the inline tree. */
  restoreFocus?: boolean;
  concealedClassName?: string;
  revealedClassName?: string;
};

const action =
  'ui-action-pill ui-control-sm mx-0.5 scroll-mt-24 scroll-mb-28 cursor-pointer gap-1.5 px-2.5 align-middle text-sm leading-tight text-foreground hover:underline underline-offset-4';

/** Mount the passage only on disclosure. Never put the answer, links or a text preview inside the button. */
export function InlineSpoilerBlur({
  children,
  label,
  hideLabel,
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
  const trigger = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(restoreFocus);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const destination = revealed ? passage.current : trigger.current;
    if (!destination) return;
    const active = destination.ownerDocument.activeElement;
    if (active?.isConnected && active !== destination.ownerDocument.body) return;
    destination.focus({ preventScroll: true });
    // Collapsing a long passage can leave the replacement button above the viewport.
    if (!revealed) destination.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [revealed]);

  const toggle = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.currentTarget.isConnected) return;
    // A pointer activation need not focus a button. Retire the old focus with this control.
    event.currentTarget.focus({ preventScroll: true });
    moveFocus.current = true;
    setValue(!revealed);
    onRevealedChange?.(!revealed);
  };
  const escape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing && !event.repeat)
      toggle(event);
  };

  if (!revealed) {
    return (
      <Button
        ref={trigger}
        type="button"
        data-slot="inline-spoiler-blur"
        data-state="concealed"
        variant={null}
        size={null}
        aria-label={label}
        aria-expanded={false}
        onClick={toggle}
        className={cn(action, concealedClassName)}
      >
        <EyeIcon aria-hidden />
        <span>{label}</span>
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
        onKeyDown={allowRehide ? escape : undefined}
        className={cn('rounded-sm focus-visible:outline-2 focus-visible:outline-ring', revealedClassName)}
      >
        {children}
      </span>
      {allowRehide && (
        <Button
          data-slot="inline-spoiler-blur-hide"
          type="button"
          variant={null}
          size={null}
          aria-expanded={true}
          aria-controls={id}
          aria-keyshortcuts="Escape"
          className={action}
          onClick={toggle}
          onKeyDown={escape}
        >
          <EyeOffIcon aria-hidden />
          <span>{hideLabel}</span>
        </Button>
      )}
    </>
  );
}
