import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { List } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';

export const workSelectClass =
  'w-full min-w-0 max-w-full whitespace-normal text-start wrap-anywhere data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:whitespace-normal';

export const workSectionTarget =
  'min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

/** Move within the live reading without changing the route, visit fragment or draft owner. */
export function WorkSections({
  locale,
  title,
  sections,
  compact = false,
}: {
  locale: string;
  title: string;
  compact?: boolean;
  sections: { id: string; label: string }[];
}) {
  if (sections.length < 2) return null;
  const o = { locale: locales.find((value) => value === locale) ?? 'en' };
  const links = (
    <nav
      className={
        compact
          ? 'grid min-w-0 pb-2'
          : 'grid min-w-0 grid-cols-2 gap-x-4 border-y border-border py-1 sm:flex sm:flex-wrap sm:gap-x-5'
      }
      aria-label={m.thread_inspect_sections_for({ title }, o)}
    >
      {sections.map(({ id, label }) => (
        <Button
          key={id}
          type="button"
          variant="link"
          aria-controls={id}
          className="ui-control shrink-0 max-w-full whitespace-normal wrap-anywhere md:pointer-fine:min-w-0 justify-start px-0 text-start text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-current"
          onClick={({ currentTarget }) => {
            if (!currentTarget.isConnected) return;
            const target = currentTarget.ownerDocument.getElementById(id);
            const owner = currentTarget.closest('article');
            if (!target || (owner && !owner.contains(target)) || target.closest('[hidden], [inert]')) return;
            const list = compact && currentTarget.closest('details');
            if (list) list.open = false;
            const family = target.closest<HTMLDetailsElement>('details[data-field-family]');
            if (family) family.open = true;
            target.focus();
            target.scrollIntoView?.({ block: 'start' });
          }}
        >
          {label}
        </Button>
      ))}
    </nav>
  );
  if (!compact) return links;
  return (
    <details className="min-w-0 open:w-full">
      <NativeDisclosureSummary className="flex min-h-8 w-fit items-center gap-2 text-sm font-medium">
        <List aria-hidden className="size-4" />
        {m.thread_inspect_sections({}, o)}
      </NativeDisclosureSummary>
      {links}
    </details>
  );
}
