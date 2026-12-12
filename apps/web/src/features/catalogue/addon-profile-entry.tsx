import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import type { AddonPublicOrigin } from './addon-public-visit';
import { catalogueEntries } from './catalogue-entry';

export type AddonProfileEntryProps = {
  id?: string | undefined;
  label?: string | undefined;
  work?: string | undefined;
  locale: string;
  origin?: AddonPublicOrigin | undefined;
};
export function AddonProfileEntry(props: AddonProfileEntryProps) {
  const entry = catalogueEntries.addon(props);
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm shrink text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
      href={entry.href}
    >
      {entry.label}
    </a>
  );
}
