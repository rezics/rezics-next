import { ArrowLeftIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export const personalToolLink =
  'inline-flex min-h-11 min-w-11 max-w-full items-center gap-2 rounded-sm text-sm font-medium whitespace-normal wrap-anywhere hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The Library root is always a valid way out, even on a direct visit with no history. */
export function PersonalToolReturn({ locale = getLocale() }: { locale?: string }) {
  return (
    <a href={`/${locale}/library`} className={`${personalToolLink} text-muted-foreground hover:text-foreground`}>
      <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
      {m.nav_library()}
    </a>
  );
}
