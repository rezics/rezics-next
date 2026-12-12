import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';

export const workSelectClass =
  'min-h-11 w-full min-w-0 max-w-full whitespace-normal text-start wrap-anywhere data-[size=default]:h-auto md:pointer-fine:min-h-9 *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:whitespace-normal';

export const workSectionTarget =
  'min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

/** Move within the live reading without changing the route, visit fragment or draft owner. */
export function WorkSections({
  locale,
  title,
  sections,
}: {
  locale: string;
  title: string;
  sections: { id: string; label: string }[];
}) {
  if (sections.length < 2) return null;
  return (
    <nav
      className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 border-y border-border py-2"
      aria-label={m.thread_inspect_sections_for(
        { title },
        { locale: locales.find((value) => value === locale) ?? 'en' },
      )}
    >
      {sections.map(({ id, label }) => (
        <Button
          key={id}
          type="button"
          variant="link"
          aria-controls={id}
          className="h-auto min-h-11 min-w-11 md:pointer-fine:min-h-8 md:pointer-fine:min-w-0 max-w-full justify-start whitespace-normal px-0 text-start text-sm font-medium text-foreground underline decoration-border underline-offset-4 wrap-anywhere hover:decoration-current"
          onClick={({ currentTarget }) => {
            if (!currentTarget.isConnected) return;
            const target = currentTarget.ownerDocument.getElementById(id);
            const owner = currentTarget.closest('article');
            if (!target || (owner && !owner.contains(target)) || target.closest('[hidden], [inert]')) return;
            target.focus();
          }}
        >
          {label}
        </Button>
      ))}
    </nav>
  );
}
