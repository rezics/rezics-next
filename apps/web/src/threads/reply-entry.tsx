import { Button } from '@rezics/ui/shadcn/button';
import type { ComponentProps } from 'react';

/** A single writing entry serves the inline slot, the phone bar and the guest sign-in dialog. */
export function ReplyEntry(props: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="outline"
      data-slot="thread-reply-entry"
      className="ui-control col-start-1 row-start-1 my-2 min-h-11 w-full justify-start rounded-full px-4 text-start font-normal text-muted-foreground shadow-none"
      {...props}
    />
  );
}
