import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../utils';

type NativeDisclosureProps = ComponentProps<'details'> & { label: ReactNode };

/** Inline disclosure that can be opened by the browser before the page hydrates. */
export function NativeDisclosure({ label, children, className, ...props }: NativeDisclosureProps) {
  return (
    <details
      {...props}
      data-slot="native-disclosure"
      className={cn('group/disclosure min-w-0 rounded-lg border bg-card text-sm', className)}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2 font-medium [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{label}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground group-open/disclosure:rotate-180 motion-safe:transition-transform"
        />
      </summary>
      <div className="min-w-0 border-t px-3 py-3 [overflow-wrap:anywhere] motion-safe:group-open/disclosure:animate-in motion-safe:group-open/disclosure:fade-in">
        {children}
      </div>
    </details>
  );
}
