import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { ComponentProps } from 'react';

/** Keep the destination and post fragment inspectable before copying on a narrow screen. */
export function ShareLinkField({
  onDismiss,
  ...props
}: Pick<ComponentProps<typeof Textarea>, 'ref' | 'id' | 'aria-label' | 'aria-describedby'> & {
  value: string;
  onDismiss?: () => void;
}) {
  return (
    <Textarea
      {...props}
      readOnly
      dir="ltr"
      spellCheck={false}
      className="max-h-[calc(6lh+1.5rem+2px)] min-w-0 text-sm wrap-anywhere"
      onFocus={(event) => event.currentTarget.select()}
      onClick={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !onDismiss) return;
        event.preventDefault();
        onDismiss();
      }}
    />
  );
}
