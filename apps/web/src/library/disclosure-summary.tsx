import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { cn } from '@rezics/ui/utils';
import type { ComponentProps } from 'react';

/** Compact Library presentation for text controls in forms, rows and nested panels. */
export function LibraryDisclosureSummary({ className, ...props }: ComponentProps<typeof NativeDisclosureSummary>) {
  return (
    <NativeDisclosureSummary {...props} className={cn('min-h-11 content-center [overflow-wrap:anywhere]', className)} />
  );
}
