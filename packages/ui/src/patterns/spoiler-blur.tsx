import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useContext, useId, type ReactNode } from 'react';
import { ReadingDisclosureScope, useIncarnationState } from '../components/cover.tsx';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

export type SpoilerBlurProps = {
  label: string;
  hideLabel: string;
  children: ReactNode;
};

/** Shadcn has no in-place spoiler treatment. Keep admitted content in flow and gate the whole interaction. */
export function SpoilerBlur({ label, hideLabel, children }: SpoilerBlurProps) {
  const scope = useContext(ReadingDisclosureScope);
  const { value: revealed, setValue: reveal, generation } = useIncarnationState(scope, () => false);
  const id = useId();
  const action = revealed ? hideLabel : label;
  const Icon = revealed ? EyeOffIcon : EyeIcon;
  return (
    <div
      data-slot="spoiler-blur"
      data-state={revealed ? 'revealed' : 'concealed'}
      className={cn('relative isolate min-h-8 min-w-0', !revealed && 'overflow-clip')}
    >
      <Button
        data-slot="spoiler-blur-toggle"
        type="button"
        size="icon-sm"
        variant="link"
        aria-label={action}
        title={action}
        aria-expanded={revealed}
        aria-controls={id}
        className={cn(
          'absolute z-10 cursor-pointer transition-none active:translate-y-0',
          revealed
            ? 'ui-touch-target end-0 top-0 text-muted-foreground hover:bg-muted hover:text-foreground'
            : 'inset-0 size-full rounded-md focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        )}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus({ preventScroll: true });
          reveal(!revealed);
        }}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none inline-flex size-8 items-center justify-center rounded-full',
            !revealed && 'bg-background/85 text-foreground group-hover/button:bg-background',
          )}
        >
          <Icon className="size-4" />
        </span>
      </Button>
      <div
        key={generation}
        id={id}
        data-slot="spoiler-blur-content"
        aria-hidden={revealed ? undefined : true}
        inert={!revealed}
        className={cn(
          'relative z-0 min-w-0 pe-10 max-md:pe-12 pointer-coarse:pe-12',
          !revealed && 'pointer-events-none opacity-70 blur-md select-none',
        )}
      >
        {children}
      </div>
    </div>
  );
}
