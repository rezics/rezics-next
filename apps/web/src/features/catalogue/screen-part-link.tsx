import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';

const action =
  'ui-touch-target inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-destination hover:underline';

export function ScreenPartLink({ href, entry, children }: { href: string; entry?: boolean; children: ReactNode }) {
  return (
    <a className={action} href={href} data-slot={entry ? 'screen-part-entry' : undefined}>
      <Plus aria-hidden className="size-4 shrink-0" />
      {children}
    </a>
  );
}
