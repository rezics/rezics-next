import { EyeOffIcon } from 'lucide-react';
import { useContext, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ReadingDisclosureScope, useIncarnationState } from '../components/cover.tsx';
import { SpoilerMediaConcealed } from '../components/media-image-sources.ts';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

export type SpoilerBlurProps = {
  label: string;
  hideLabel: string;
  children: ReactNode;
  /** Opt into a compact hide action for reversible disclosures. Ordinary reading is one-way. */
  allowRehide?: boolean | undefined;
  /** Keep an already visible child mounted when reader settings lift its restriction. */
  gated?: boolean | undefined;
  /** A change invalidates consent even when both thresholds conceal this occurrence. */
  resetKey?: string | number | undefined;
  /** Delay effects, protected references and media until the reader deliberately reveals them. */
  defer?: boolean | undefined;
  /** Safe, inert approximation of the admitted layout while deferred. */
  placeholder?: ReactNode;
  disabled?: boolean | undefined;
  /** Check a retained interaction against the current reading only at activation. */
  canReveal?: (() => boolean) | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
};

function DeferredPreview() {
  return (
    <div data-slot="spoiler-blur-placeholder" className="flex min-h-11 max-w-prose flex-col justify-center gap-2">
      <div className="h-3 w-3/4 max-w-80 rounded-full bg-foreground/60" />
      <div className="h-3 w-1/2 max-w-56 rounded-full bg-foreground/50" />
    </div>
  );
}

/** Shadcn has no in-place spoiler treatment. Keep admitted content in flow and gate the whole interaction. */
export function SpoilerBlur({
  label,
  hideLabel,
  children,
  allowRehide = false,
  gated = true,
  resetKey,
  defer = false,
  placeholder,
  disabled = false,
  canReveal,
  onOpenChange,
}: SpoilerBlurProps) {
  const scope = useContext(ReadingDisclosureScope);
  const parentConcealed = useContext(SpoilerMediaConcealed);
  const identity = JSON.stringify([scope, gated, resetKey, disabled]);
  const { value: revealed, setValue: reveal } = useIncarnationState(identity, () => false);
  const id = useId();
  const action = revealed ? hideLabel : label;
  const concealed = gated && !revealed;
  const deferred = concealed && defer;
  const reversible = gated && allowRehide;
  const content = useRef<HTMLDivElement>(null);
  const oneWayReveal = gated && revealed && !allowRehide;
  useLayoutEffect(() => {
    // The one-way trigger disappears. Continue reading here without taking focus from a child action.
    const node = content.current;
    if (!oneWayReveal || !node) return;
    const active = node.ownerDocument.activeElement;
    if (!active?.isConnected || active === node.ownerDocument.body) node.focus({ preventScroll: true });
  }, [oneWayReveal]);

  const toggle =
    concealed || reversible ? (
      <Button
        data-slot="spoiler-blur-toggle"
        type="button"
        size="icon-xs"
        variant="link"
        disabled={disabled}
        aria-label={action}
        title={action}
        aria-expanded={revealed}
        aria-controls={id}
        className={cn(
          'size-full cursor-pointer transition-none active:translate-y-0',
          revealed
            ? 'relative z-10 text-muted-foreground hover:bg-muted hover:text-foreground'
            : 'absolute inset-0 z-10 rounded-md focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        )}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!event.currentTarget.isConnected || parentConcealed || canReveal?.() === false) return;
          event.currentTarget.focus({ preventScroll: true });
          reveal(!revealed);
          onOpenChange?.(!revealed);
        }}
      >
        {revealed && <EyeOffIcon aria-hidden="true" className="pointer-events-none size-3.5" />}
      </Button>
    ) : null;
  return (
    <div
      data-slot={gated ? 'spoiler-blur' : undefined}
      data-state={gated ? (revealed ? 'revealed' : 'concealed') : undefined}
      className={cn(
        'min-w-0',
        (concealed || reversible) && 'relative isolate',
        reversible && 'flex max-w-full items-center gap-x-0.5',
        concealed && 'min-h-6 overflow-clip',
      )}
    >
      {/* Keep the same keyboard order and reserve the trailing target only for reversible rows. */}
      {reversible ? <div className="ui-touch-target order-last size-6 shrink-0">{toggle}</div> : toggle}
      <div
        key={JSON.stringify([scope, deferred])}
        ref={content}
        id={id}
        tabIndex={oneWayReveal ? -1 : undefined}
        data-slot={gated ? 'spoiler-blur-content' : undefined}
        aria-hidden={concealed || undefined}
        inert={concealed}
        className={cn(
          'min-w-0',
          (concealed || reversible) && 'relative z-0',
          // A deferred row has only percentage-width bars before reveal, with no intrinsic flex width.
          reversible && defer && 'flex-1',
          oneWayReveal && 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          concealed && 'pointer-events-none opacity-70 blur-md select-none',
        )}
      >
        <SpoilerMediaConcealed.Provider value={parentConcealed || concealed}>
          {deferred ? (placeholder ?? <DeferredPreview />) : children}
        </SpoilerMediaConcealed.Provider>
      </div>
    </div>
  );
}
