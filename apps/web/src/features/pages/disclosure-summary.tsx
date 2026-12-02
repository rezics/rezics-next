import type { ComponentProps } from 'react';
import { cn } from '@rezics/ui/utils';

/** Summary for native in-place disclosures with a named text control. */
export function DisclosureSummary({ className, ...props }: ComponentProps<'summary'>) {
  return (
    <summary
      {...props}
      data-slot="native-disclosure-summary"
      className={cn(
        'w-fit max-w-full cursor-pointer list-none underline decoration-muted-foreground underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden',
        className,
      )}
    />
  );
}
